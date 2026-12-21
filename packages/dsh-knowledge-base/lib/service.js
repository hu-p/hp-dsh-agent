import { randomUUID } from 'node:crypto'
import {
  API_HEADER,
  CATEGORIES,
  KbError,
  candidateFingerprint,
  candidateIdForFingerprint,
  clone,
  dayInTimeZone,
  errorPayload,
  invalid,
  isKbError,
  isValidDay,
  newId,
  normalizeRootDir,
  nowIso,
  validateTimeZone,
} from './common.js'
import { GitHubClient, testGitHubConnection } from './github.js'
import { LocalClient, testLocalConnection } from './local.js'
import {
  applyDeveloperProfileDocument,
  buildDeveloperProfileDocument,
  createDeveloperProfileItem,
  emptyDeveloperProfileDraft as createDeveloperProfileDraft,
  normalizeDeveloperProfile,
  summarizeDeveloperProfile,
  updateDeveloperProfileItem,
  updateDeveloperProfileDraft,
} from './developer-profile.js'
import {
  buildKnowledgeHealth,
  buildKnowledgeMarkdown,
  buildMergeProposalPrompt,
  buildSimilarityPrompt,
  chooseNewPath,
  diffLines,
  findRelatedKnowledgeItems,
  isOnlyAdd,
  normalizeTags,
  parseFrontmatter,
  parseKnowledgeEntryContent,
  parseMergeProposal,
  parseSimilarityJudgement,
  searchKnowledgeItems,
  selectRecallCandidates,
} from './knowledge.js'
import { appendAudit, saveRevisionSnapshot } from './store.js'
import {
  buildSummaryPrompts,
  collectConversationForDay,
  collectMessagesForDay,
  emptySummaryText,
  parseLlmJson,
  validateSummaryOutput,
} from './summary.js'

export const CREDENTIAL_KEY = 'dsh-knowledge-base/github-token'
export const SCHEMA_VERSION = 1
const ACTIVE_STATUSES = ['pending_review', 'merge_pending', 'write_pending', 'write_failed', 'conflict']

function needText(field, value, min = 1, max = 200) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length < min || text.length > max) {
    invalid(field, value, `必须为 ${min}-${max} 个字符`, '请修正后重试。')
  }
  return text
}

function titleOf(item) {
  return String(item?.title || item?.name || item?.path || '未命名')
}

function makeBatchId(day, revision) {
  return `bat_${day.replaceAll('-', '')}_${String(revision).padStart(3, '0')}`
}

function buildFeedbackMetrics(candidates) {
  const byCategory = {}
  let approved = 0
  let rejected = 0
  let ignored = 0
  let edited = 0
  let mergeSuggested = 0
  let mergeConfirmed = 0
  for (const candidate of candidates) {
    const bucket = byCategory[candidate.category || 'unclassified'] || { total: 0, approved: 0, rejected: 0 }
    bucket.total += 1
    if (['written', 'merged'].includes(candidate.status)) {
      approved += 1
      bucket.approved += 1
      if (candidate.status === 'merged') mergeConfirmed += 1
    } else if (candidate.status === 'rejected') {
      rejected += 1
      bucket.rejected += 1
    } else if (candidate.status === 'ignored') ignored += 1
    if ((candidate.revision || 1) > 1) edited += 1
    if ((candidate.similarity?.hits || []).some((hit) => hit?.verdict === 'same_abstraction')) mergeSuggested += 1
    byCategory[candidate.category || 'unclassified'] = bucket
  }
  const reviewed = approved + rejected + ignored
  return {
    total: candidates.length,
    approved,
    rejected,
    ignored,
    edited,
    mergeSuggested,
    mergeConfirmed,
    approvalRate: reviewed ? Number((approved / reviewed).toFixed(3)) : null,
    mergeAcceptanceRate: mergeSuggested ? Number((mergeConfirmed / mergeSuggested).toFixed(3)) : null,
    byCategory,
  }
}

function summarizeError(error) {
  const result = { code: isKbError(error) ? error.code : 'INTERNAL_ERROR', message: error?.message || String(error) }
  if (isKbError(error) && error.details) result.details = error.details
  return result
}

export class KnowledgeService {
  constructor({ store, ctx, config = {} }) {
    this.store = store
    this.ctx = ctx
    this.config = config
    this.opTail = Promise.resolve()
    this.generating = false
  }

  _get(name) {
    try {
      if (this.ctx && typeof this.ctx.get === 'function') return this.ctx.get(name)
      return this.ctx?.[name]
    } catch {
      return undefined
    }
  }

  async _withOpLock(fn) {
    const previous = this.opTail
    let release
    this.opTail = new Promise((resolve) => {
      release = resolve
    })
    await previous
    try {
      return await fn()
    } finally {
      release()
    }
  }

  _resolveDay(value) {
    if (value !== undefined && value !== null && value !== '') {
      if (!isValidDay(String(value))) {
        invalid('day', value, '日期必须为 YYYY-MM-DD 格式的有效自然日', '例如 2026-12-15。')
      }
      return String(value)
    }
    return dayInTimeZone(Date.now(), this.store.state.settings.timezone)
  }

  _latestBatch(day) {
    const batches = Object.values(this.store.state.batches).filter((batch) => batch.day === day)
    if (!batches.length) return null
    batches.sort((a, b) => (b.revision || 0) - (a.revision || 0))
    return batches[0]
  }

  async _credentialInfo() {
    const token = await this._readToken()
    return { configured: Boolean(token), tail: token ? token.slice(-4) : '' }
  }

  async _readToken() {
    try {
      const credentials = this._get('credentials')
      if (!credentials || typeof credentials.readRecord !== 'function') return ''
      const record = await credentials.readRecord(CREDENTIAL_KEY)
      if (!record || record.kind !== 'api-key') return ''
      if (record.env && typeof record.env.GITHUB_TOKEN === 'string' && record.env.GITHUB_TOKEN) {
        return record.env.GITHUB_TOKEN
      }
      if (typeof record.key === 'string' && record.key) {
        try {
          const parsed = JSON.parse(record.key)
          if (typeof parsed?.token === 'string') return parsed.token
          if (typeof parsed?.GITHUB_TOKEN === 'string') return parsed.GITHUB_TOKEN
        } catch {
          return record.key
        }
      }
    } catch {
      return ''
    }
    return ''
  }

  async _saveToken(token) {
    const credentials = this._get('credentials')
    if (!credentials || typeof credentials.modifyRecord !== 'function') {
      throw new KbError('CREDENTIALS_UNAVAILABLE', 'DSH 的 credentials 服务不可用，无法安全保存 GitHub Token。')
    }
    try {
      await credentials.modifyRecord(CREDENTIAL_KEY, async (current) => ({
        kind: 'api-key',
        env: { ...(current?.kind === 'api-key' ? current.env || {} : {}), GITHUB_TOKEN: token },
      }))
    } catch (error) {
      throw new KbError('CREDENTIAL_SAVE_FAILED', `GitHub Token 保存失败：${error?.message || error}`)
    }
  }

  async _deleteToken() {
    const credentials = this._get('credentials')
    if (!credentials || typeof credentials.deleteRecord !== 'function') {
      throw new KbError('CREDENTIALS_UNAVAILABLE', 'DSH 的 credentials 服务不可用，无法清除 GitHub Token。')
    }
    try {
      await credentials.deleteRecord(CREDENTIAL_KEY)
    } catch (error) {
      throw new KbError('CREDENTIAL_DELETE_FAILED', `GitHub Token 清除失败：${error?.message || error}`)
    }
  }

  _clientFromConnection() {
    const connection = this.store.state.connection
    if (!connection) throw new KbError('NOT_CONNECTED', '尚未绑定知识库存储（GitHub 仓库或本地目录），请先在「设置」中测试并保存连接。')
    if (!connection.canWrite) {
      throw new KbError('REPO_READ_ONLY', '当前连接是只读的，不能执行写入。请重新连接有写权限的 GitHub 仓库或本地目录。')
    }
    if (connection.provider === 'local') {
      if (!connection.rootDir) throw new KbError('LOCAL_DIR_MISSING', '本地知识库目录缺失，请在「设置」中重新测试并保存本地目录连接。')
      return Promise.resolve(new LocalClient({ rootDir: connection.rootDir }))
    }
    return (async () => {
      const token = await this._readToken()
      if (!token) throw new KbError('TOKEN_MISSING', 'GitHub Token 不存在，请在「设置」重新填写并测试连接。')
      return new GitHubClient({
        token,
        owner: connection.owner,
        repo: connection.repo,
        branch: connection.branch,
        rootDir: connection.rootDir,
        repoHtmlUrl: connection.repoHtmlUrl,
        timeoutMs: this.config.timeoutMs || 20000,
      })
    })()
  }

  // chooseNewPath 生成的是仓库内相对路径：GitHub 模式带仓库内根目录前缀，本地目录模式直接用相对路径。
  _connectionRootDir() {
    const connection = this.store.state.connection
    if (!connection) return ''
    return connection.provider === 'local' ? '' : connection.rootDir || ''
  }

  async _getLlmChoices() {
    const llm = this._get('llm')
    if (!llm) return { available: false, providers: [], selected: null, error: 'DSH llm 服务不可用' }
    let raw
    try {
      raw = await llm.listProviders()
    } catch (error) {
      return { available: false, providers: [], selected: null, error: `读取模型提供方失败：${error?.message || error}` }
    }
    const providers = []
    for (const entry of Array.isArray(raw) ? raw : []) {
      const id = typeof entry === 'string' ? entry : String(entry?.id ?? entry?.provider ?? entry?.name ?? '')
      if (!id) continue
      let modelsRaw = []
      try {
        if (typeof llm.listModels === 'function') modelsRaw = await llm.listModels(id)
        else modelsRaw = entry.models || []
      } catch (error) {
        providers.push({ id, label: String(entry?.displayName ?? entry?.name ?? id), models: [], error: String(error?.message || error) })
        continue
      }
      const models = (Array.isArray(modelsRaw) ? modelsRaw : []).map((model) => {
        if (typeof model === 'string') return { id: model, label: model }
        return {
          id: String(model?.id ?? model?.model ?? model?.name ?? ''),
          label: String(model?.displayName ?? model?.label ?? model?.name ?? model?.id ?? ''),
        }
      }).filter((model) => model.id)
      providers.push({ id, label: String(entry?.displayName ?? entry?.label ?? entry?.name ?? id), models })
    }
    const settings = this.store.state.settings
    const chosenProvider =
      providers.find((provider) => provider.id === settings.llmProvider) ||
      providers.find((provider) => provider.models.length > 0) ||
      providers[0] ||
      null
    const chosenModel =
      chosenProvider?.models.find((model) => model.id === settings.llmModel) || chosenProvider?.models[0] || null
    return {
      available: Boolean(chosenProvider && chosenModel),
      providers,
      selected: chosenProvider && chosenModel ? { provider: chosenProvider.id, model: chosenModel.id } : null,
    }
  }

  async _resolveLlm() {
    const llm = this._get('llm')
    const choices = await this._getLlmChoices()
    if (!llm) throw new KbError('LLM_UNAVAILABLE', 'DSH 的 llm 服务不可用，无法调用模型生成汇总。')
    if (!choices.available || !choices.selected) {
      throw new KbError('LLM_UNAVAILABLE', '没有可用的模型提供方或模型。请先在 DSH 中配置可用的 llm provider/model。')
    }
    return { llm, provider: choices.selected.provider, model: choices.selected.model }
  }

  async _llmText({ system, user }) {
    const { llm, provider, model } = await this._resolveLlm()
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.config.llmTimeoutMs || 120000)
    let text = ''
    let finishReason = null
    try {
      const stream = llm.stream({
        provider,
        model,
        system,
        messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
        temperature: 0.2,
        maxTokens: 5000,
        signal: controller.signal,
      })
      for await (const chunk of stream) {
        if (!chunk) continue
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
        if (chunk.type === 'error') {
          throw new KbError('LLM_CALL_FAILED', `模型调用失败：${chunk.error?.message || chunk.message || '未知错误'}`)
        }
        if (chunk.type === 'finish') finishReason = chunk.reason || null
      }
    } catch (error) {
      if (isKbError(error)) throw error
      if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') {
        throw new KbError('LLM_TIMEOUT', '模型调用超时，请稍后重试。')
      }
      throw new KbError('LLM_CALL_FAILED', `模型调用失败：${error?.message || error}`)
    } finally {
      clearTimeout(timer)
    }
    if (finishReason && (finishReason.kind === 'error' || finishReason.kind === 'aborted')) {
      const failure = finishReason.failure || {}
      throw new KbError('LLM_CALL_FAILED', `模型调用失败：${failure.message || '未知错误'}`, {
        kind: finishReason.kind,
        code: failure.code,
        status: failure.status,
        providerRetryAfterMs: failure.providerRetryAfterMs,
        requestId: failure.requestId,
      })
    }
    if (!text.trim()) {
      throw new KbError('LLM_OUTPUT_INVALID', `模型没有返回任何文本内容（finish=${finishReason?.kind || 'unknown'}）。`, {
        finishKind: finishReason?.kind || null,
      })
    }
    return text
  }

  async buildSnapshot(dayInput) {
    const day = this._resolveDay(dayInput)
    const state = this.store.state
    const candidates = Object.values(state.candidates)
      .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
      .map((candidate) => clone(candidate))
    const counts = {}
    for (const candidate of candidates) counts[candidate.status] = (counts[candidate.status] || 0) + 1
    counts.total = candidates.length
    counts.pending = candidates.filter((candidate) => ['pending_review', 'merge_pending', 'write_pending', 'write_failed', 'conflict'].includes(candidate.status)).length
    const archivedEntries = state.archivedEntries || {}
    counts.archived = Object.keys(archivedEntries).length
    const visibleKnowledgeItems = ((state.knowledgeIndex && state.knowledgeIndex.items) || [])
      .filter((item) => !archivedEntries[item.path])
    const knowledgeHealth = buildKnowledgeHealth(visibleKnowledgeItems)
    const batches = Object.values(state.batches)
      .filter((batch) => batch.day === day)
      .sort((a, b) => (b.revision || 0) - (a.revision || 0))
      .map((batch) => clone(batch))
    const audits = Object.values(state.audits)
      .sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
      .slice(0, 300)
      .map((audit) => clone(audit))
    const writeOps = Object.values(state.writeOps)
      .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
      .slice(0, 100)
      .map((op) => clone(op))
    const llm = await this._getLlmChoices()
    return {
      day,
      settings: clone(state.settings),
      connection: state.connection ? clone(state.connection) : null,
      credential: await this._credentialInfo(),
      counts,
      latestBatch: batches[0] || null,
      contextCounts: batches[0]?.context_counts || null,
      batches,
      candidates,
      audits,
      writeOps,
      knowledgeIndex: clone(state.knowledgeIndex),
      entryChanges: clone(state.entryChanges || {}),
      archivedEntries: clone(archivedEntries),
      metrics: buildFeedbackMetrics(candidates),
      knowledgeHealth,
      developerProfile: summarizeDeveloperProfile(state.developerProfile),
      llm,
      scheduler: clone(state.scheduler),
    }
  }

  listDeveloperProfile() {
    return summarizeDeveloperProfile(this.store.state.developerProfile)
  }

  async saveDeveloperProfileDocument(payload = {}) {
    const document = typeof payload.document === 'string' ? payload.document : ''
    if (!document.trim()) invalid('document', '', '画像文档不能为空', '请写下你已确认的长期偏好、业务逻辑或不总结边界。')
    return this.store.transact((state) => {
      const current = normalizeDeveloperProfile(state.developerProfile)
      if (current.document && current.document.trim() === document.trim()) {
        throw new KbError('DEVELOPER_PROFILE_NO_CHANGE', '画像文档没有变化。')
      }
      state.developerProfile = applyDeveloperProfileDocument(current, document)
      appendAudit(state, 'developer_profile_document_updated', { chars: document.length })
      return { developerProfile: summarizeDeveloperProfile(state.developerProfile), changed: true }
    })
  }

  async restoreDeveloperProfileDocument(payload = {}) {
    const historyId = needText('history_id', payload.history_id)
    return this.store.transact((state) => {
      const current = normalizeDeveloperProfile(state.developerProfile)
      const entry = current.history.find((item) => item.history_id === historyId)
      if (!entry) throw new KbError('DEVELOPER_PROFILE_HISTORY_NOT_FOUND', `找不到画像文档历史：${historyId}`)
      state.developerProfile = applyDeveloperProfileDocument(current, entry.document, { allowEmpty: true, reason: 'document_restore' })
      appendAudit(state, 'developer_profile_document_restored', { history_id: historyId })
      return { developerProfile: summarizeDeveloperProfile(state.developerProfile), changed: true }
    })
  }

  async createDeveloperProfileDraft(payload = {}) {
    return this.store.transact((state) => {
      state.developerProfile = normalizeDeveloperProfile(state.developerProfile)
      let input = { ...payload }
      let source = payload.source && typeof payload.source === 'object' && !Array.isArray(payload.source) ? { ...payload.source } : null
      const candidateId = typeof payload.candidate_id === 'string' ? payload.candidate_id.trim() : ''
      if (candidateId) {
        const candidate = state.candidates[candidateId]
        if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选：${candidateId}`)
        if (!input.kind) input.kind = candidate.category === 'procedure' ? 'business_logic' : 'component_preference'
        if (!input.title) input.title = candidate.title
        if (!input.content) input.content = candidate.summary || String(candidate.body || '').slice(0, 2000)
        source = { type: 'candidate', candidate_id: candidateId, candidate_title: candidate.title, day: candidate.day }
      }
      if (!source) source = { type: 'conversation' }
      const draft = createDeveloperProfileDraft({ ...input, source })
      state.developerProfile.drafts[draft.draft_id] = draft
      state.developerProfile.updated_at = nowIso()
      appendAudit(state, 'developer_profile_draft_created', { draft_id: draft.draft_id, kind: draft.kind, source_type: source.type })
      return { draft, developerProfile: summarizeDeveloperProfile(state.developerProfile) }
    })
  }

  async confirmDeveloperProfileDraft(payload = {}) {
    const draftId = needText('draft_id', payload.draft_id)
    return this.store.transact((state) => {
      state.developerProfile = normalizeDeveloperProfile(state.developerProfile)
      const draft = state.developerProfile.drafts[draftId]
      if (!draft) throw new KbError('DEVELOPER_PROFILE_DRAFT_NOT_FOUND', `找不到画像草稿：${draftId}`)
      if (draft.status !== 'pending') throw new KbError('DEVELOPER_PROFILE_DRAFT_DECIDED', '这条画像草稿已经处理过了。')
      const next = updateDeveloperProfileDraft(draft, payload)
      const item = createDeveloperProfileItem(next)
      state.developerProfile.items[item.item_id] = item
      const decidedAt = nowIso()
      state.developerProfile.drafts[draftId] = {
        ...next,
        status: 'confirmed',
        confirmed_item_id: item.item_id,
        decided_at: decidedAt,
        updated_at: decidedAt,
      }
      state.developerProfile.document = state.developerProfile.document
        ? `${state.developerProfile.document.trimEnd()}\n\n- **${item.title}**：${String(item.content || '').replace(/\s+/g, ' ').trim()}`
        : buildDeveloperProfileDocument(state.developerProfile)
      state.developerProfile.updated_at = decidedAt
      appendAudit(state, 'developer_profile_draft_confirmed', { draft_id: draftId, item_id: item.item_id, kind: item.kind })
      return { item, draft: state.developerProfile.drafts[draftId], developerProfile: summarizeDeveloperProfile(state.developerProfile) }
    })
  }

  async rejectDeveloperProfileDraft(payload = {}) {
    const draftId = needText('draft_id', payload.draft_id)
    return this.store.transact((state) => {
      state.developerProfile = normalizeDeveloperProfile(state.developerProfile)
      const draft = state.developerProfile.drafts[draftId]
      if (!draft) throw new KbError('DEVELOPER_PROFILE_DRAFT_NOT_FOUND', `找不到画像草稿：${draftId}`)
      if (draft.status !== 'pending') throw new KbError('DEVELOPER_PROFILE_DRAFT_DECIDED', '这条画像草稿已经处理过了。')
      state.developerProfile.drafts[draftId] = { ...draft, status: 'rejected', decided_at: nowIso(), updated_at: nowIso() }
      state.developerProfile.updated_at = nowIso()
      appendAudit(state, 'developer_profile_draft_rejected', { draft_id: draftId })
      return { draft: state.developerProfile.drafts[draftId], developerProfile: summarizeDeveloperProfile(state.developerProfile) }
    })
  }

  async saveDeveloperProfileItem(payload = {}) {
    return this.store.transact((state) => {
      state.developerProfile = normalizeDeveloperProfile(state.developerProfile)
      const itemId = typeof payload.item_id === 'string' ? payload.item_id.trim() : ''
      if (itemId) {
        const existing = state.developerProfile.items[itemId]
        if (!existing) throw new KbError('DEVELOPER_PROFILE_NOT_FOUND', `找不到用户画像条目：${itemId}`)
        const next = updateDeveloperProfileItem(existing, payload)
        state.developerProfile.items[itemId] = next
        state.developerProfile.updated_at = nowIso()
        appendAudit(state, 'developer_profile_updated', { item_id: itemId, kind: next.kind })
        return { item: clone(next) }
      }
      const item = createDeveloperProfileItem(payload)
      state.developerProfile.items[item.item_id] = item
      state.developerProfile.updated_at = nowIso()
      appendAudit(state, 'developer_profile_created', { item_id: item.item_id, kind: item.kind })
      return { item: clone(item) }
    })
  }

  async deleteDeveloperProfileItem(payload = {}) {
    const itemId = needText('item_id', payload.item_id)
    return this.store.transact((state) => {
      state.developerProfile = normalizeDeveloperProfile(state.developerProfile)
      if (!state.developerProfile.items[itemId]) {
        throw new KbError('DEVELOPER_PROFILE_NOT_FOUND', `找不到用户画像条目：${itemId}`)
      }
      delete state.developerProfile.items[itemId]
      state.developerProfile.updated_at = nowIso()
      appendAudit(state, 'developer_profile_deleted', { item_id: itemId })
      return { item_id: itemId, deleted: true }
    })
  }

  async testConnection(payload = {}) {
    const existing = this.store.state.connection
    const provider = payload.provider === 'local' || (payload.provider === undefined && existing?.provider === 'local')
      ? 'local'
      : 'github'
    if (provider === 'local') {
      let probe
      try {
        probe = await testLocalConnection({ rootDir: payload.rootDir ?? '' })
      } catch (error) {
        if (isKbError(error)) throw error
        throw new KbError('LOCAL_ERROR', `测试本地目录连接失败：${error?.message || error}`)
      }
      const connection = { ...probe, connectedAt: nowIso() }
      await this.store.transact((state) => {
        state.connection = connection
        state.knowledgeIndex = null
        appendAudit(state, 'connection_tested', {
          provider: 'local',
          rootDir: probe.rootDir,
          account: probe.account,
          canWrite: probe.canWrite,
          markdownCount: probe.markdownCount,
        })
      })
      return { connection }
    }
    const previousGithub = existing && existing.provider !== 'local' ? existing : null
    const tokenInput = typeof payload.token === 'string' ? payload.token.trim() : ''
    const token = tokenInput || (await this._readToken())
    if (!token) invalid('token', '', 'GitHub Token 不能为空', '请输入有 repo 权限的 GitHub Personal Access Token。')
    const owner = needText('owner', payload.owner ?? previousGithub?.owner ?? '', 1, 100).replace(/^@/, '')
    const repo = needText('repo', payload.repo ?? previousGithub?.repo ?? '', 1, 100)
    const branch = needText('branch', payload.branch ?? previousGithub?.branch ?? 'main', 1, 200)
    const rootDir = normalizeRootDir(payload.rootDir ?? previousGithub?.rootDir ?? '')
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) invalid('owner', owner, 'GitHub owner 只能包含字母、数字、连字符', '请检查仓库地址。')
    if (!/^[A-Za-z0-9._-]+$/.test(repo)) invalid('repo', repo, 'GitHub 仓库名包含非法字符', '请填写不含斜杠的仓库名。')
    if (/[\u0000-\u001f]/.test(branch)) invalid('branch', branch, '分支名包含控制字符', '请填写正确的分支名。')
    let probe
    try {
      probe = await testGitHubConnection({
        token,
        owner,
        repo,
        branch,
        rootDir,
        timeoutMs: this.config.timeoutMs || 20000,
      })
    } catch (error) {
      if (isKbError(error)) throw error
      throw new KbError('GITHUB_ERROR', `测试 GitHub 连接失败：${error?.message || error}`)
    }
    if (!probe.canWrite) {
      throw new KbError(
        'REPO_READ_ONLY',
        `仓库 ${owner}/${repo} 当前令牌权限为只读（permissions.push=false），不能保存为已连接。请使用有写权限的 Token。`,
      )
    }
    await this._saveToken(token)
    const connection = { ...probe, provider: 'github', connectedAt: nowIso() }
    await this.store.transact((state) => {
      state.connection = connection
      state.knowledgeIndex = null
      appendAudit(state, 'connection_tested', {
        provider: 'github',
        owner,
        repo,
        branch,
        rootDir,
        account: probe.account,
        canWrite: probe.canWrite,
        headSha: probe.headSha,
      })
    })
    return { connection }
  }

  async unbind() {
    await this._withOpLock(async () => {
      const existing = this.store.state.connection
      if (!existing) return
      const provider = existing.provider === 'local' ? 'local' : 'github'
      if (provider === 'github') await this._deleteToken()
      await this.store.transact((state) => {
        state.connection = null
        state.knowledgeIndex = null
        appendAudit(state, 'connection_unbound', provider === 'local'
          ? { provider, rootDir: existing.rootDir }
          : { provider, owner: existing.owner, repo: existing.repo, branch: existing.branch })
      })
    })
    return { connection: null }
  }

  async saveSettings(patch = {}) {
    const next = await this.store.transact((state) => {
      const settings = state.settings
      if (Object.hasOwn(patch, 'timezone')) settings.timezone = validateTimeZone(String(patch.timezone ?? ''))
      if (Object.hasOwn(patch, 'summaryTime')) {
        if (typeof patch.summaryTime !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(patch.summaryTime)) {
          invalid('summaryTime', patch.summaryTime, '时间必须为 HH:mm 24 小时制', '例如 22:30。')
        }
        settings.summaryTime = patch.summaryTime
      }
      if (Object.hasOwn(patch, 'scheduleEnabled')) {
        if (typeof patch.scheduleEnabled !== 'boolean') invalid('scheduleEnabled', patch.scheduleEnabled, '必须是布尔值', '请传 true 或 false。')
        settings.scheduleEnabled = patch.scheduleEnabled
      }
      if (Object.hasOwn(patch, 'maxCandidates')) {
        const value = Number(patch.maxCandidates)
        if (!Number.isInteger(value) || value < 1 || value > 100) {
          invalid('maxCandidates', patch.maxCandidates, '必须是 1-100 的整数', '请填写有效的每日候选数量上限。')
        }
        settings.maxCandidates = value
      }
      if (Object.hasOwn(patch, 'llmProvider')) settings.llmProvider = String(patch.llmProvider ?? '').trim().slice(0, 200)
      if (Object.hasOwn(patch, 'llmModel')) settings.llmModel = String(patch.llmModel ?? '').trim().slice(0, 200)
      appendAudit(state, 'settings_updated', { keys: Object.keys(patch) })
      return clone(settings)
    })
    return { settings: next }
  }

  async generateSummary(payload = {}) {
    if (this.generating) {
      throw new KbError('GENERATION_IN_PROGRESS', '正在生成当日汇总，请等待完成后再试。')
    }
    this.generating = true
    const day = this._resolveDay(payload.day)
    try {
      return await this._withOpLock(async () => {
        const state = this.store.state
        const sessionQuery = this._get('sessionQuery')
        const collected = await collectConversationForDay(sessionQuery, state.settings.timezone, day, {
          maxContextChars: this.config.maxContextChars,
        })
        if (!collected.messages.length) {
          return {
            empty: true,
            day,
            message: `${day} 没有可汇总的对话内容。`,
            warnings: collected.warnings,
            sessionCount: collected.sessionCount,
            contextCounts: collected.counts,
          }
        }
        const prompts = buildSummaryPrompts({
          day,
          timeZone: state.settings.timezone,
          messages: collected.messages,
          context: collected,
          developerProfile: state.developerProfile,
        })
        const inspectSummary = (value) =>
          validateSummaryOutput(parseLlmJson(value), collected.messages, {
            maxCandidates: state.settings.maxCandidates,
            context: collected,
          })
        let raw = await this._llmText(prompts)
        let validation
        try {
          validation = inspectSummary(raw)
        } catch (firstError) {
          if (!isKbError(firstError) || firstError.code !== 'LLM_OUTPUT_INVALID') throw firstError
          // The upstream model occasionally wraps its reply in prose (or returns
          // one malformed draft). One corrective retry turns a transient format
          // failure into a usable summary without weakening quote validation.
          raw = await this._llmText({
            system: prompts.system,
            user: `${prompts.user}\n\n上次回复未通过格式校验：${firstError.message}。请重新输出：必须包含 summary 字符串和 candidates 数组，只输出一个合法 JSON 对象，第一个字符必须是 {，最后一个字符必须是 }，不要解释，不要 Markdown 代码围栏。`,
          })
          try {
            validation = inspectSummary(raw)
          } catch (retryError) {
            if (isKbError(retryError)) {
              retryError.details = { ...(retryError.details || {}), retried: true, first_error: firstError.message }
            }
            throw retryError
          }
        }
        const provider = await this._getLlmChoices()
        const now = nowIso()
        let similarityIndex = state.knowledgeIndex || null
        let similarityWarning = null
        if (state.connection) {
          try {
            similarityIndex = await this._refreshKnowledgeIndexInner()
          } catch (error) {
            similarityWarning = summarizeError(error)
            similarityIndex = null
          }
        }
        const similarityByFingerprint = new Map()
        for (const item of validation.candidates) {
          const similarity = { state: state.connection ? 'failed' : 'not_checked', hits: [], checked_at: nowIso() }
          if (state.connection && similarityIndex) {
            const hits = selectRecallCandidates(item, similarityIndex.items || [], 5)
            if (!hits.length) {
              similarity.state = 'done'
            } else {
              try {
                const assessment = await this._llmText(buildSimilarityPrompt(item, hits))
                const judged = parseSimilarityJudgement(assessment, hits)
                const byPath = new Map(hits.map((hit) => [hit.path, hit]))
                similarity.hits = judged
                  .filter((entry) => entry.verdict !== 'not_similar')
                  .map((entry) => ({
                    ...(byPath.get(entry.path) || {}),
                    path: entry.path,
                    verdict: entry.verdict,
                    reason: entry.reason || '',
                  }))
                similarity.state = 'done'
              } catch (error) {
                similarity.error = summarizeError(error)
              }
            }
          }
          similarityByFingerprint.set(item.fingerprint, similarity)
        }
        const warnings = [...collected.warnings]
        if (similarityWarning) warnings.push({ message: `知识库相似度检查失败：${similarityWarning.message}` })
        const stored = await this.store.transact((draft) => {
          let replaced = 0
          for (const [candidateId, candidate] of Object.entries(draft.candidates)) {
            if (candidate.day === day && (candidate.status === 'pending_review' || candidate.status === 'deleted')) {
              delete draft.candidates[candidateId]
              replaced += 1
            }
          }
          const existingFingerprints = new Set(
            Object.values(draft.candidates)
              .filter((candidate) => candidate.day === day && candidate.status !== 'superseded' && candidate.status !== 'deleted')
              .map((candidate) => candidate.fingerprint),
          )
          let skippedExisting = 0
          const created = []
          for (const item of validation.candidates) {
            if (existingFingerprints.has(item.fingerprint)) {
              skippedExisting += 1
              continue
            }
            const candidateId = candidateIdForFingerprint(item.fingerprint)
            if (draft.candidates[candidateId]) {
              skippedExisting += 1
              continue
            }
            const candidate = {
              candidate_id: candidateId,
              day,
              title: item.title,
              category: item.category,
              summary: item.summary,
              body: item.body,
              sources: item.sources,
              fingerprint: item.fingerprint,
              status: 'pending_review',
              revision: 1,
              created_at: now,
              updated_at: now,
              merge_target: null,
              merge_proposal: null,
              related: [],
              similarity: clone(similarityByFingerprint.get(item.fingerprint) || { state: 'not_checked', hits: [] }),
              write_error: null,
            }
            draft.candidates[candidateId] = candidate
            created.push(candidateId)
          }
          const previous = this._latestBatchState(draft, day)
          const revision = (previous?.revision || 0) + 1
          const batch = {
            batch_id: makeBatchId(day, revision),
            day,
            revision,
            summary: validation.summary,
            dialogue_overview: validation.dialogue_overview || [],
            open_questions: validation.open_questions || [],
            topics: validation.topics || [],
            context_counts: collected.counts,
            candidate_ids: created,
            status: created.length ? 'pending_review' : 'empty',
            message_count: collected.messages.length,
            user_message_count: collected.counts.user_messages,
            assistant_message_count: collected.counts.assistant_messages,
            tool_event_count: collected.counts.tool_events,
            session_count: collected.sessionCount,
            issues: validation.issues,
            capped: validation.capped,
            replaced_pending: replaced,
            skipped_existing: skippedExisting,
            warnings,
            llm: provider.selected || null,
            trigger: payload.trigger === 'scheduled' ? 'scheduled' : 'manual',
            created_at: now,
          }
          draft.batches[batch.batch_id] = batch
          appendAudit(draft, 'summary_generated', {
            batch_id: batch.batch_id,
            day,
            candidates: created.length,
            issues: validation.issues.length,
            message_count: collected.messages.length,
            context_counts: collected.counts,
          })
          return { batch: clone(batch), candidates: created.map((candidateId) => clone(draft.candidates[candidateId])) }
        })
        return {
          empty: false,
          day,
          ...stored,
          warnings,
          sessionCount: collected.sessionCount,
          messageCount: collected.messages.length,
          contextCounts: collected.counts,
          dialogue_overview: validation.dialogue_overview || [],
          open_questions: validation.open_questions || [],
        }
      })
    } catch (error) {
      try {
        await this.store.transact((state) => appendAudit(state, 'summary_failed', { day, error: summarizeError(error) }))
      } catch {
        // The original error is more useful than a failed best-effort audit.
      }
      throw error
    } finally {
      this.generating = false
    }
  }

  _latestBatchState(state, day) {
    const batches = Object.values(state.batches).filter((batch) => batch.day === day)
    batches.sort((a, b) => (b.revision || 0) - (a.revision || 0))
    return batches[0] || null
  }

  _validateCandidateForApproval(candidate) {
    if (typeof candidate.title !== 'string' || candidate.title.trim().length < 1 || candidate.title.trim().length > 60) {
      invalid('title', candidate.title, '标题必须为 1-60 字', '请编辑后重新确认。')
    }
    if (typeof candidate.summary !== 'string' || candidate.summary.trim().length < 1 || candidate.summary.trim().length > 120) {
      invalid('summary', candidate.summary, '摘要必须为 1-120 字', '请编辑后重新确认。')
    }
    if (typeof candidate.body !== 'string' || candidate.body.trim().length < 1 || candidate.body.trim().length > 12000) {
      invalid('body', candidate.body, '正文必须为 1-12000 字', '请编辑后重新确认。')
    }
    if (candidate.category === 'unclassified') {
      throw new KbError('CATEGORY_UNCLASSIFIED', '该候选的分类是未分类（unclassified），请先编辑并选择 personal、procedure 或 wiki。')
    }
    if (!['personal', 'procedure', 'wiki'].includes(candidate.category)) {
      invalid('category', candidate.category, '分类不在允许值内', '请选择 personal、procedure 或 wiki。')
    }
    if (!Array.isArray(candidate.sources) || candidate.sources.length === 0) {
      throw new KbError('SOURCES_MISSING', '候选条目没有可追溯来源，不能进入知识库。')
    }
  }

  async editCandidate(payload = {}) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    return this._withOpLock(async () =>
      this.store.transact((state) => {
        const candidate = state.candidates[candidateId]
        if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
        if (ACTIVE_STATUSES.includes(candidate.status) === false) {
          throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不能编辑。`)
        }
        for (const key of ['title', 'summary', 'body', 'category']) {
          if (Object.hasOwn(payload, key)) candidate[key] = String(payload[key] ?? '').trim()
        }
        if (typeof payload.body === 'string') candidate.body = payload.body.trim()
        if (candidate.body.length > 12000) invalid('body', candidate.body, '正文最多 12000 字')
        const now = nowIso()
        candidate.updated_at = now
        candidate.status = 'pending_review'
        candidate.merge_target = null
        candidate.merge_proposal = null
        candidate.similarity = { state: 'not_checked', hits: [], checked_at: now }
        candidate.write_error = null
        candidate.conflict_reason = null
        candidate.revision = (candidate.revision || 1) + 1
        saveRevisionSnapshot(state, candidate, 'candidate_edited')
        appendAudit(state, 'candidate_edited', { candidate_id: candidateId, fields: Object.keys(payload).filter((key) => key !== 'candidate_id') })
        return clone(candidate)
      }),
    )
  }

  _entryPath(value) {
    const path = needText('path', value, 1, 500).replace(/^\/+/, '')
    if (!path.endsWith('.md') || path.includes('\\') || path.split('/').includes('..')) {
      invalid('path', value, '必须是知识库内的 .md 路径', '请从知识库列表中选择条目。')
    }
    return path
  }

  _shapeKnowledgeEntry(file) {
    const parsed = parseKnowledgeEntryContent(file.content)
    return {
      path: file.path,
      blob_sha: file.sha,
      sha: file.sha,
      name: parsed.name,
      description: parsed.description,
      type: parsed.type,
      tags: parsed.tags || [],
      body: parsed.body,
      sources: parsed.sources,
      created: parsed.created,
      updated: parsed.updated,
      html_url: file.htmlUrl || '',
      content: file.content,
    }
  }

  async getKnowledgeEntry(payload = {}) {
    const path = this._entryPath(payload.path)
    return this._withOpLock(async () => {
      const github = await this._clientFromConnection()
      const file = await github.readFile(path)
      if (
        !this.store.state.knowledgeIndex ||
        !Array.isArray(this.store.state.knowledgeIndex.items) ||
        this.store.state.knowledgeIndex.items.some((item) => typeof item.body !== 'string')
      ) {
        await this._refreshKnowledgeIndexInner(github)
      }
      return { ...this._shapeKnowledgeEntry(file), related: this._relatedForEntry(path) }
    })
  }

  _relatedForEntry(path, limit = 5) {
    const archived = this.store.state.archivedEntries || {}
    const items = (this.store.state.knowledgeIndex?.items || []).filter((item) => !archived[item.path])
    return findRelatedKnowledgeItems(items, path, { limit })
  }

  async relatedKnowledge(payload = {}) {
    const path = this._entryPath(payload.path)
    const limit = Math.min(Math.max(Number(payload.limit) || 5, 1), 20)
    return this._withOpLock(async () => {
      if (
        !this.store.state.knowledgeIndex ||
        !Array.isArray(this.store.state.knowledgeIndex.items) ||
        this.store.state.knowledgeIndex.items.some((item) => typeof item.body !== 'string')
      ) {
        await this._refreshKnowledgeIndexInner()
      }
      const archived = this.store.state.archivedEntries || {}
      const all = (this.store.state.knowledgeIndex?.items || []).filter((item) => !archived[item.path])
      if (!all.some((item) => item.path === path)) {
        throw new KbError('KNOWLEDGE_ENTRY_NOT_FOUND', `知识索引中找不到条目：${path}。请刷新索引后重试。`)
      }
      const items = findRelatedKnowledgeItems(all, path, { limit })
      return { path, count: items.length, items }
    })
  }

  async knowledgeHealth() {
    const state = this.store.state
    const archived = state.archivedEntries || {}
    const items = (state.knowledgeIndex?.items || []).filter((item) => !archived[item.path])
    return {
      ...buildKnowledgeHealth(items),
      index_updated_at: state.knowledgeIndex?.updated_at || '',
      archived_excluded: Object.keys(archived).length,
    }
  }

  async createKnowledgeEntry(payload = {}) {
    const name = needText('name', payload.name, 1, 60)
    const description = needText('description', payload.description, 1, 120)
    const category = String(payload.category || payload.type || 'wiki').trim()
    if (!['personal', 'procedure', 'wiki'].includes(category)) {
      invalid('category', payload.category, '分类必须是 personal、procedure 或 wiki', '请选择分类后重试。')
    }
    const body = typeof payload.body === 'string' ? payload.body.trim() : ''
    if (body.length < 1 || body.length > 12000) {
      invalid('body', payload.body, '正文必须为 1-12000 个字符', '请修改正文后重试。')
    }
    const tags = normalizeTags(payload.tags)
    return this._withOpLock(async () => {
      const github = await this._clientFromConnection()
      const listing = await github.listMarkdown()
      const path = chooseNewPath({
        rootDir: this._connectionRootDir(),
        candidate: { category, title: name },
        occupiedPaths: (listing.items || []).map((item) => item.path),
      })
      const now = nowIso()
      const content = buildKnowledgeMarkdown(
        { title: name, category, summary: description, body, sources: [], tags },
        { created: dayInTimeZone(Date.now(), this.store.state.settings.timezone), updated: now },
      )
      const result = await github.putFile(path, content, { message: `docs(kb): add ${name}` })
      const change = {
        change_id: newId('chg'),
        path,
        base_sha: '',
        new_sha: result.fileSha || '',
        commit_sha: result.commitSha || '',
        commit_url: result.commitUrl || '',
        before: '',
        after: content,
        action: 'create',
        at: now,
      }
      await this.store.transact((state) => {
        state.entryChanges = state.entryChanges && typeof state.entryChanges === 'object' ? state.entryChanges : {}
        const history = Array.isArray(state.entryChanges[path]) ? state.entryChanges[path] : []
        history.push(change)
        state.entryChanges[path] = history
        if (state.knowledgeIndex && Array.isArray(state.knowledgeIndex.items)) {
          state.knowledgeIndex.items = state.knowledgeIndex.items.filter((item) => item.path !== path)
          state.knowledgeIndex.items.push({
            path,
            sha: result.fileSha || '',
            size: Buffer.byteLength(content, 'utf8'),
            name,
            description,
            type: category,
            body,
            tags,
            created: change.at.slice(0, 10),
            updated: change.at,
          })
          state.knowledgeIndex.updated_at = now
        }
        appendAudit(state, 'knowledge_entry_created', {
          path,
          change_id: change.change_id,
          commit_sha: change.commit_sha,
        })
      })
      const entry = {
        path,
        blob_sha: result.fileSha || '',
        sha: result.fileSha || '',
        name,
        description,
        type: category,
        tags,
        body,
        sources: [],
        created: change.at.slice(0, 10),
        updated: now,
        html_url: result.fileUrl || '',
        content,
        commit_sha: change.commit_sha,
        commit_url: change.commit_url,
        related: this._relatedForEntry(path),
      }
      return { entry, change: clone(change), commit_sha: change.commit_sha, commit_url: change.commit_url }
    })
  }

  async searchKnowledge(payload = {}) {
    const query = needText('query', payload.query, 1, 200)
    const limit = Math.min(Math.max(Number(payload.limit) || 10, 1), 50)
    const type = payload.type ? String(payload.type).trim() : ''
    if (type && !['personal', 'procedure', 'wiki'].includes(type)) invalid('type', payload.type, '分类必须是 personal、procedure 或 wiki', '请留空或选择分类。')
    return this._withOpLock(async () => {
      const state = this.store.state
      if (!state.knowledgeIndex || !Array.isArray(state.knowledgeIndex.items) || state.knowledgeIndex.items.some((item) => typeof item.body !== 'string')) {
        await this._refreshKnowledgeIndexInner()
      }
      const archived = this.store.state.archivedEntries || {}
      const all = (this.store.state.knowledgeIndex?.items || []).filter((item) => !archived[item.path] && (!type || item.type === type))
      const results = searchKnowledgeItems(all, query, { limit })
      return {
        query,
        count: results.length,
        results,
        index_updated_at: this.store.state.knowledgeIndex?.updated_at || '',
        archived_excluded: Object.keys(archived).length,
      }
    })
  }

  async archiveKnowledgeEntry(payload = {}) {
    const path = this._entryPath(payload.path)
    return this._withOpLock(async () => {
      const github = await this._clientFromConnection()
      const file = await github.readFile(path)
      const parsed = parseKnowledgeEntryContent(file.content)
      const record = { path, sha: file.sha, name: parsed.name, description: parsed.description, type: parsed.type, reason: String(payload.reason || '').trim().slice(0, 500), archived_at: nowIso() }
      await this.store.transact((state) => {
        state.archivedEntries = state.archivedEntries && typeof state.archivedEntries === 'object' ? state.archivedEntries : {}
        state.archivedEntries[path] = record
        appendAudit(state, 'knowledge_entry_archived', { path, reason: record.reason })
      })
      return { archived: record }
    })
  }

  async restoreKnowledgeEntry(payload = {}) {
    const path = this._entryPath(payload.path)
    return this._withOpLock(async () => {
      let restored = null
      await this.store.transact((state) => {
        state.archivedEntries = state.archivedEntries && typeof state.archivedEntries === 'object' ? state.archivedEntries : {}
        restored = state.archivedEntries[path] || null
        delete state.archivedEntries[path]
        if (restored) appendAudit(state, 'knowledge_entry_restored', { path })
      })
      if (!restored) throw new KbError('ARCHIVE_NOT_FOUND', `找不到已归档的条目：${path}`)
      return { restored }
    })
  }

  async saveKnowledgeEntry(payload = {}) {
    const path = this._entryPath(payload.path)
    const baseSha = needText('base_sha', payload.base_sha, 1, 200)
    const name = needText('name', payload.name, 1, 60)
    const description = needText('description', payload.description, 1, 120)
    const body = typeof payload.body === 'string' ? payload.body.trim() : ''
    if (body.length < 1 || body.length > 12000) invalid('body', payload.body, '正文必须为 1-12000 个字符', '请修改正文后重试。')
    const requestedCategory = payload.category === undefined ? '' : String(payload.category || '').trim()
    if (requestedCategory && !['personal', 'procedure', 'wiki'].includes(requestedCategory)) {
      invalid('category', payload.category, '分类必须是 personal、procedure 或 wiki', '请从分类列表中选择。')
    }
    const requestedTags = payload.tags === undefined ? null : normalizeTags(payload.tags)
    return this._withOpLock(async () => {
      const github = await this._clientFromConnection()
      const file = await github.readFile(path)
      if (file.sha !== baseSha) {
        throw new KbError('KNOWLEDGE_ENTRY_CONFLICT', '该文件已被其他方式修改，当前版本已不是你的编辑基线。请重新加载后再编辑。', {
          path,
          expected_sha: baseSha,
          actual_sha: file.sha,
        })
      }
      const parsed = parseKnowledgeEntryContent(file.content)
      const now = nowIso()
      const nextCategory = requestedCategory || parsed.type || 'wiki'
      const nextTags = requestedTags === null ? (parsed.tags || []) : requestedTags
      if (
        name === parsed.name &&
        description === parsed.description &&
        body === String(parsed.body || '').trim() &&
        nextCategory === parsed.type &&
        JSON.stringify(nextTags) === JSON.stringify(parsed.tags || [])
      ) {
        throw new KbError('KNOWLEDGE_ENTRY_NO_CHANGE', '内容没有变化，不需要保存。')
      }
      const nextContent = buildKnowledgeMarkdown(
        {
          title: name,
          category: nextCategory,
          summary: description,
          body,
          sources: parsed.sources,
          tags: nextTags,
        },
        { created: parsed.created || now.slice(0, 10), updated: now },
      )
      const result = await github.putFile(path, nextContent, {
        message: `docs(kb): edit ${name}`,
        expectedSha: baseSha,
      })
      const newSha = result.fileSha || ''
      const change = {
        change_id: newId('chg'),
        path,
        base_sha: baseSha,
        new_sha: newSha,
        commit_sha: result.commitSha || '',
        commit_url: result.commitUrl || '',
        before: file.content,
        after: nextContent,
        action: 'edit',
        at: now,
      }
      await this.store.transact((state) => {
        state.entryChanges = state.entryChanges && typeof state.entryChanges === 'object' ? state.entryChanges : {}
        const history = Array.isArray(state.entryChanges[path]) ? state.entryChanges[path] : []
        history.push(change)
        state.entryChanges[path] = history
        if (state.knowledgeIndex && Array.isArray(state.knowledgeIndex.items)) {
          const indexItem = state.knowledgeIndex.items.find((item) => item.path === path)
          if (indexItem) {
            indexItem.sha = newSha || indexItem.sha
            indexItem.name = name
            indexItem.description = description
            indexItem.type = nextCategory
            indexItem.tags = nextTags
            indexItem.body = body
            indexItem.size = Buffer.byteLength(nextContent, 'utf8')
            indexItem.updated = now
          }
          state.knowledgeIndex.updated_at = now
        }
        appendAudit(state, 'knowledge_entry_saved', {
          path,
          change_id: change.change_id,
          base_sha: baseSha,
          new_sha: newSha,
          commit_sha: change.commit_sha,
        })
      })
      const entry = {
        ...this._shapeKnowledgeEntry({ ...file, sha: newSha || file.sha, content: nextContent }),
        commit_sha: change.commit_sha,
        commit_url: change.commit_url,
      }
      return { entry: { ...entry, related: this._relatedForEntry(path) }, change: clone(change), commit_sha: change.commit_sha, commit_url: change.commit_url }
    })
  }

  async deleteKnowledgeEntry(payload = {}) {
    const path = this._entryPath(payload.path)
    const baseSha = needText('base_sha', payload.base_sha || payload.sha, 1, 200)
    return this._withOpLock(async () => {
      const github = await this._clientFromConnection()
      const file = await github.readFile(path)
      if (file.sha !== baseSha) {
        throw new KbError('KNOWLEDGE_ENTRY_CONFLICT', '该文件已被其他方式修改，当前版本已不是你的删除基线。请重新加载后再操作。', {
          path,
          expected_sha: baseSha,
          actual_sha: file.sha,
        })
      }
      const parsed = parseKnowledgeEntryContent(file.content)
      const now = nowIso()
      const result = await github.deleteFile(path, {
        message: `docs(kb): delete ${parsed.name || path}`,
        expectedSha: baseSha,
      })
      const change = {
        change_id: newId('chg'),
        path,
        base_sha: baseSha,
        new_sha: '',
        commit_sha: result.commitSha || '',
        commit_url: result.commitUrl || '',
        before: file.content,
        after: '',
        action: 'delete',
        at: now,
      }
      const affectedCandidateIds = []
      await this.store.transact((state) => {
        state.entryChanges = state.entryChanges && typeof state.entryChanges === 'object' ? state.entryChanges : {}
        const history = Array.isArray(state.entryChanges[path]) ? state.entryChanges[path] : []
        history.push(change)
        state.entryChanges[path] = history
        if (state.knowledgeIndex && Array.isArray(state.knowledgeIndex.items)) {
          state.knowledgeIndex.items = state.knowledgeIndex.items.filter((item) => item.path !== path)
          state.knowledgeIndex.updated_at = now
        }
        for (const candidate of Object.values(state.candidates)) {
          if (candidate.path === path && ['written', 'merged'].includes(candidate.status)) {
            candidate.status = 'deleted'
            candidate.deleted_at = now
            candidate.updated_at = now
            affectedCandidateIds.push(candidate.candidate_id)
            saveRevisionSnapshot(state, candidate, 'knowledge_entry_deleted')
            appendAudit(state, 'candidate_marked_deleted', { candidate_id: candidate.candidate_id, path })
          }
        }
        appendAudit(state, 'knowledge_entry_deleted', {
          path,
          change_id: change.change_id,
          base_sha: baseSha,
          commit_sha: change.commit_sha,
          candidate_ids: affectedCandidateIds,
        })
      })
      return { deleted: true, path, change: clone(change), commit_sha: change.commit_sha, commit_url: change.commit_url, candidate_ids: affectedCandidateIds }
    })
  }

  async listKnowledgeEntryChanges(payload = {}) {
    const path = payload.path ? this._entryPath(payload.path) : ''
    const all = this.store.state.entryChanges || {}
    let changes = []
    if (path) changes = Array.isArray(all[path]) ? all[path] : []
    else for (const list of Object.values(all)) if (Array.isArray(list)) changes.push(...list)
    return { path: path || null, changes: clone(changes).sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))) }
  }

  async refreshKnowledgeIndex() {
    return this._withOpLock(async () => this._refreshKnowledgeIndexInner())
  }

  async _refreshKnowledgeIndexInner(client) {
    const github = client || (await this._clientFromConnection())
    const listing = await github.listMarkdown()
    const previous = this.store.state.knowledgeIndex
    const previousByPath = new Map((previous?.items || []).map((item) => [item.path, item]))
    const items = []
    const warnings = []
    for (const entry of (listing.items || []).slice(0, this.config.maxIndexFiles || 200)) {
      const old = previousByPath.get(entry.path)
      if (old && old.sha === entry.sha && typeof old.body === 'string') {
        items.push(old)
        continue
      }
      if ((entry.size || 0) > (this.config.maxIndexFileBytes || 200000)) {
        warnings.push({ path: entry.path, reason: '文件过大，未读取到相似度索引' })
        continue
      }
      try {
        const file = await github.readFile(entry.path)
        const parsedEntry = parseKnowledgeEntryContent(file.content)
        items.push({
          path: entry.path,
          sha: entry.sha,
          size: entry.size,
          name: parsedEntry.name || entry.path.split('/').pop().replace(/\.md$/i, ''),
          description: parsedEntry.description || '',
          type: parsedEntry.type || '',
          body: parsedEntry.body || '',
          tags: parsedEntry.tags || [],
        })
      } catch (error) {
        warnings.push({ path: entry.path, reason: `读取失败：${error?.message || error}` })
      }
    }
    const index = {
      updated_at: nowIso(),
      branchSha: listing.branchSha || '',
      items,
      warnings,
      truncated: Boolean(listing.truncated || (listing.items || []).length > items.length),
    }
    await this.store.transact((state) => {
      state.knowledgeIndex = index
      const warningPaths = new Set(warnings.map((warning) => warning.path).filter(Boolean))
      const indexedPaths = new Set(items.map((item) => item.path))
      const reconciledCandidateIds = []
      if (!index.truncated) {
        for (const candidate of Object.values(state.candidates)) {
          if (
            ['written', 'merged'].includes(candidate.status) &&
            candidate.path &&
            !indexedPaths.has(candidate.path) &&
            !warningPaths.has(candidate.path)
          ) {
            candidate.status = 'deleted'
            candidate.deleted_at = index.updated_at
            candidate.updated_at = index.updated_at
            reconciledCandidateIds.push(candidate.candidate_id)
            saveRevisionSnapshot(state, candidate, 'knowledge_index_reconciled_deleted')
          }
        }
      }
      appendAudit(state, 'knowledge_index_refreshed', { count: items.length, warnings: warnings.length, reconciled_candidates: reconciledCandidateIds.length })
    })
    return clone(index)
  }

  async approveCandidate(payload = {}) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    return this._withOpLock(async () => {
      const candidate = this.store.state.candidates[candidateId]
      if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
      if (candidate.status !== 'pending_review') {
        throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不能执行「确认进入知识库」。`)
      }
      this._validateCandidateForApproval(candidate)
      const github = await this._clientFromConnection()
      if (!this.store.state.knowledgeIndex) await this._refreshKnowledgeIndexInner(github)
      const index = this.store.state.knowledgeIndex || { items: [] }
      const freshByPath = new Map((index.items || []).map((item) => [item.path, item]))
      const recorded = candidate.similarity && candidate.similarity.state === 'done' && Array.isArray(candidate.similarity.hits)
        ? candidate.similarity.hits.filter((hit) => hit && hit.verdict === 'same_abstraction' && freshByPath.has(hit.path))
        : []
      let same = []
      let related = []
      if (recorded.length) {
        same = recorded.map((hit) => ({ ...freshByPath.get(hit.path), path: hit.path, verdict: hit.verdict, reason: hit.reason || '' }))
        related = (candidate.similarity.hits || [])
          .filter((hit) => hit && hit.verdict === 'related' && freshByPath.has(hit.path))
          .map((hit) => ({ ...freshByPath.get(hit.path), path: hit.path, verdict: hit.verdict, reason: hit.reason || '' }))
      } else {
        const hits = selectRecallCandidates(candidate, index.items || [], 5)
        if (!hits.length) return this._writeNewCandidate(candidate, github, [])

        const assessment = await this._llmText(buildSimilarityPrompt(candidate, hits))
        const judged = parseSimilarityJudgement(assessment, hits)
        const byPath = new Map(hits.map((hit) => [hit.path, hit]))
        same = judged.filter((entry) => entry.verdict === 'same_abstraction').map((entry) => ({ ...byPath.get(entry.path), reason: entry.reason }))
        related = judged
          .filter((entry) => entry.verdict === 'related')
          .map((entry) => ({
            path: entry.path,
            name: byPath.get(entry.path)?.name || '',
            description: byPath.get(entry.path)?.description || '',
            reason: entry.reason,
          }))
      }
      if (!same.length) return this._writeNewCandidate(candidate, github, related)

      const target = same[0]
      const oldFile = await github.readFile(target.path)
      const oldContent = oldFile.content
      const proposalText = await this._llmText(
        buildMergeProposalPrompt(candidate, {
          path: target.path,
          name: target.name || '',
          description: target.description || '',
          old_content: oldContent,
        }),
      )
      const proposal = parseMergeProposal(proposalText)
      const valid = isOnlyAdd(oldContent, proposal.proposed_content)
      const now = nowIso()
      const revision = (candidate.revision || 1) + 1
      const mergeProposal = {
        action: proposal.action,
        reason: proposal.reason,
        proposed_content: proposal.proposed_content,
        old_content: oldContent,
        path: target.path,
        sha: oldFile.sha || target.sha,
        diff: diffLines(oldContent, proposal.proposed_content).filter((line) => line.type !== 'same'),
        validation_error: valid ? null : '模型返回的合并建议不是「只增不改」，已拦截合并。可改为按新条目保存或拒绝本候选。',
        created_at: now,
      }
      const updated = await this.store.transact((state) => {
        const current = state.candidates[candidateId]
        current.related = related
        current.revision = revision
        current.updated_at = now
        current.merge_target = { path: target.path, name: target.name || '', description: target.description || '', sha: mergeProposal.sha }
        current.merge_proposal = mergeProposal
        current.status = valid ? 'merge_pending' : 'conflict'
        current.conflict_reason = valid ? null : mergeProposal.validation_error
        appendAudit(state, valid ? 'merge_proposal_ready' : 'merge_proposal_blocked', {
          candidate_id: candidateId,
          path: target.path,
          action: proposal.action,
          validation_error: mergeProposal.validation_error,
        })
        if (valid) saveRevisionSnapshot(state, current, 'merge_proposal_ready')
        return clone(current)
      })
      return { outcome: valid ? 'merge_pending' : 'conflict', candidate: updated }
    })
  }

  async _writeNewCandidate(candidate, github, related = []) {
    const index = this.store.state.knowledgeIndex || { items: [] }
    const path = chooseNewPath({
      rootDir: this._connectionRootDir(),
      candidate,
      occupiedPaths: (index.items || []).map((item) => item.path),
    })
    const content = buildKnowledgeMarkdown(candidate, { created: candidate.day, updated: candidate.day })
    const now = nowIso()
    let put
    try {
      put = await github.putFile(path, content, { message: `docs(kb): add ${candidate.title}` })
    } catch (error) {
      const conflict = isKbError(error) && error.code === 'CONFLICT'
      const failed = await this.store.transact((state) => {
        const current = state.candidates[candidate.candidate_id]
        current.status = conflict ? 'conflict' : 'write_failed'
        current.write_intent = 'new'
        current.write_error = { ...summarizeError(error), path }
        current.conflict_reason = conflict ? `目标路径 ${path} 在写入前已被修改，请刷新知识库索引后重新审核。` : null
        current.updated_at = now
        appendAudit(state, conflict ? 'write_conflict' : 'write_failed', { candidate_id: candidate.candidate_id, path, error: summarizeError(error) })
        return clone(current)
      })
      return { outcome: conflict ? 'conflict' : 'write_failed', candidate: failed, error: summarizeError(error) }
    }
    const updated = await this.store.transact((state) => {
      const current = state.candidates[candidate.candidate_id]
      current.status = 'written'
      current.path = path
      current.commit_sha = put.commitSha || ''
      current.commit_url = put.commitUrl || ''
      current.file_url = put.fileUrl || ''
      current.related = related
      current.updated_at = now
      current.write_error = null
      current.resolved_at = now
      current.revision = (current.revision || 1) + 1
      const currentIndex = state.knowledgeIndex || { items: [], warnings: [] }
      currentIndex.items = (currentIndex.items || []).filter((item) => item.path !== path)
      currentIndex.items.push({
        path,
        sha: put.fileSha || '',
        size: content.length,
        name: current.title,
        description: current.summary,
        type: current.category,
      })
      currentIndex.updated_at = now
      state.knowledgeIndex = currentIndex
      appendAudit(state, 'candidate_written', { candidate_id: candidate.candidate_id, path, commit_sha: put.commitSha || '' })
      saveRevisionSnapshot(state, current, 'candidate_written')
      return clone(current)
    })
    return { outcome: 'written', candidate: updated }
  }

  async approveAsNew(payload = {}) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    return this._withOpLock(async () => {
      const candidate = this.store.state.candidates[candidateId]
      if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
      if (!['merge_pending', 'conflict', 'write_failed'].includes(candidate.status)) {
        throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不能「按新条目保存」。`)
      }
      this._validateCandidateForApproval(candidate)
      const github = await this._clientFromConnection()
      if (!this.store.state.knowledgeIndex) await this._refreshKnowledgeIndexInner(github)
      return this._writeNewCandidate(candidate, github, candidate.related || [])
    })
  }

  async confirmMerge(payload = {}) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    return this._withOpLock(async () => {
      const candidate = this.store.state.candidates[candidateId]
      if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
      if (candidate.status !== 'merge_pending') {
        throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不能确认合并。`)
      }
      const proposal = candidate.merge_proposal
      if (!proposal || proposal.validation_error) {
        throw new KbError('NO_VALID_MERGE_PROPOSAL', '当前没有通过校验的合并建议，不能确认合并。')
      }
      const github = await this._clientFromConnection()
      let latest
      try {
        latest = await github.readFile(proposal.path)
      } catch (error) {
        return this._recordWriteFailure(candidateId, error, 'merge')
      }
      if (latest.sha !== proposal.sha || latest.content !== proposal.old_content) {
        return this._recordConflict(candidateId, proposal.path, '目标文件在确认前已变化，请重新审核。')
      }
      return this._writeMergeCandidate(candidate, github)
    })
  }

  async _recordWriteFailure(candidateId, error, intent) {
    const now = nowIso()
    const conflict = isKbError(error) && error.code === 'CONFLICT'
    const candidate = await this.store.transact((state) => {
      const current = state.candidates[candidateId]
      current.status = conflict ? 'conflict' : 'write_failed'
      current.write_intent = intent
      current.write_error = summarizeError(error)
      current.updated_at = now
      appendAudit(state, conflict ? 'write_conflict' : 'write_failed', { candidate_id: candidateId, error: summarizeError(error) })
      return clone(current)
    })
    return { outcome: conflict ? 'conflict' : 'write_failed', candidate, error: summarizeError(error) }
  }

  async _recordConflict(candidateId, path, message) {
    const now = nowIso()
    const candidate = await this.store.transact((state) => {
      const current = state.candidates[candidateId]
      current.status = 'conflict'
      current.conflict_reason = message
      current.updated_at = now
      appendAudit(state, 'write_conflict', { candidate_id: candidateId, path, message })
      return clone(current)
    })
    return { outcome: 'conflict', candidate }
  }

  async _writeMergeCandidate(candidate, github) {
    const proposal = candidate.merge_proposal
    let put
    try {
      put = await github.putFile(proposal.path, proposal.proposed_content, {
        message: `docs(kb): merge ${candidate.title}`,
        expectedSha: proposal.sha,
      })
    } catch (error) {
      return this._recordWriteFailure(candidate.candidate_id, error, 'merge')
    }
    const now = nowIso()
    const updated = await this.store.transact((state) => {
      const current = state.candidates[candidate.candidate_id]
      current.status = 'merged'
      current.path = proposal.path
      current.commit_sha = put.commitSha || ''
      current.commit_url = put.commitUrl || ''
      current.file_url = put.fileUrl || ''
      current.updated_at = now
      current.resolved_at = now
      current.write_error = null
      current.revision = (current.revision || 1) + 1
      const frontmatter = parseFrontmatter(proposal.proposed_content)
      const idx = state.knowledgeIndex || { items: [] }
      const found = (idx.items || []).find((item) => item.path === proposal.path)
      if (found) {
        found.sha = put.fileSha || found.sha
        found.size = proposal.proposed_content.length
        if (frontmatter.name) found.name = frontmatter.name
        if (frontmatter.description) found.description = frontmatter.description
      }
      idx.updated_at = now
      state.knowledgeIndex = idx
      appendAudit(state, 'candidate_merged', { candidate_id: candidate.candidate_id, path: proposal.path, commit_sha: put.commitSha || '' })
      saveRevisionSnapshot(state, current, 'candidate_merged')
      return clone(current)
    })
    return { outcome: 'merged', candidate: updated }
  }

  async retryWrite(payload = {}) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    return this._withOpLock(async () => {
      const candidate = this.store.state.candidates[candidateId]
      if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
      if (candidate.status !== 'write_failed') {
        throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不是可重试的写入失败状态。`)
      }
      this._validateCandidateForApproval(candidate)
      const github = await this._clientFromConnection()
      if (candidate.write_intent === 'merge' && candidate.merge_proposal && !candidate.merge_proposal.validation_error) {
        const current = await this.store.transact((state) => {
          state.candidates[candidateId].status = 'merge_pending'
          return state.candidates[candidateId]
        })
        return this._writeMergeCandidate(current, github)
      }
      return this._writeNewCandidate(candidate, github, candidate.related || [])
    })
  }

  async rejectCandidate(payload = {}) {
    return this._resolveCandidate(payload, payload.mode === 'ignored' ? 'ignored' : 'rejected')
  }

  async ignoreCandidate(payload = {}) {
    return this._resolveCandidate({ ...payload, mode: 'ignored' })
  }

  async bulkRejectCandidates(payload = {}) {
    const ids = Array.isArray(payload.candidate_ids) ? [...new Set(payload.candidate_ids.map(String))].slice(0, 50) : []
    if (!ids.length) invalid('candidate_ids', payload.candidate_ids, '至少选择一条候选', '请先勾选要拒绝的候选。')
    const reason = String(payload.reason || '').trim().slice(0, 500)
    const rejected = []
    const failed = []
    for (const candidateId of ids) {
      try {
        await this._resolveCandidate({ candidate_id: candidateId, reason })
        rejected.push(candidateId)
      } catch (error) {
        failed.push({ candidate_id: candidateId, error: summarizeError(error) })
      }
    }
    return { rejected, failed }
  }

  async deferCandidate(payload = {}) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    const until = needText('until', payload.until, 10, 50)
    if (Number.isNaN(Date.parse(until))) invalid('until', payload.until, '必须是可解析的日期时间', '例如 2026-12-17T09:00:00+08:00。')
    return this._withOpLock(async () => {
      const candidate = this.store.state.candidates[candidateId]
      if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
      if (!['pending_review', 'merge_pending', 'write_failed', 'conflict'].includes(candidate.status)) {
        throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不能稍后处理。`)
      }
      return this.store.transact((state) => {
        const current = state.candidates[candidateId]
        current.snoozed_until = new Date(until).toISOString()
        current.updated_at = nowIso()
        appendAudit(state, 'candidate_deferred', { candidate_id: candidateId, until: current.snoozed_until })
        return clone(current)
      })
    })
  }

  async _resolveCandidate(payload, status) {
    const candidateId = needText('candidate_id', payload.candidate_id)
    return this._withOpLock(async () => {
      const candidate = this.store.state.candidates[candidateId]
      if (!candidate) throw new KbError('CANDIDATE_NOT_FOUND', `找不到候选条目：${candidateId}`)
      if (!['pending_review', 'merge_pending', 'write_failed', 'conflict'].includes(candidate.status)) {
        throw new KbError('INVALID_STATE', `当前状态（${candidate.status}）不能${status === 'ignored' ? '忽略' : '拒绝'}。`)
      }
      return this.store.transact((state) => {
        const current = state.candidates[candidateId]
        current.status = status
        current.resolution_reason = String(payload.reason || '').trim()
        current.resolved_at = nowIso()
        current.updated_at = current.resolved_at
        appendAudit(state, status === 'ignored' ? 'candidate_ignored' : 'candidate_rejected', {
          candidate_id: candidateId,
          reason: current.resolution_reason,
        })
        return clone(current)
      })
    })
  }

  async tickScheduler() {
    const state = this.store.state
    if (!state.settings.scheduleEnabled || this.generating) return { ran: false }
    const tz = state.settings.timezone
    const day = dayInTimeZone(Date.now(), tz)
    if (state.scheduler?.lastRunDay === day) return { ran: false, reason: 'already-ran' }
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date())
      .reduce((acc, part) => ({ ...acc, [part.type]: part.value }), {})
    const nowMinutes = Number(parts.hour) * 60 + Number(parts.minute)
    const [hour, minute] = String(state.settings.summaryTime).split(':').map(Number)
    if (nowMinutes < hour * 60 + minute) return { ran: false, reason: 'not-due' }
    await this.store.transact((draft) => {
      draft.scheduler = { ...(draft.scheduler || {}), lastRunDay: day, lastAttemptAt: nowIso() }
    })
    try {
      const result = await this.generateSummary({ day, trigger: 'scheduled' })
      await this.store.transact((draft) => {
        draft.scheduler = { ...(draft.scheduler || {}), lastResultAt: nowIso(), lastError: null, lastOutcome: result.empty ? 'empty' : 'ok' }
      })
      return { ran: true, ok: true, result }
    } catch (error) {
      await this.store.transact((draft) => {
        draft.scheduler = { ...(draft.scheduler || {}), lastResultAt: nowIso(), lastError: summarizeError(error), lastOutcome: 'failed' }
      })
      return { ran: true, ok: false, error: summarizeError(error) }
    }
  }
}
