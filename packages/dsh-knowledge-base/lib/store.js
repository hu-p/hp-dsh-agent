import { KbError, clone, nowIso } from './common.js'
import { emptyDeveloperProfile, normalizeDeveloperProfile } from './developer-profile.js'

export const STORAGE_DESCRIPTOR = {
  name: 'dsh_knowledge_base',
  version: 1,
  tables: ['state'],
  hasGlobal: false,
  layout: 'single',
}

function validSummaryTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}

export function defaultSettings(config = {}) {
  let timezone = config.timezone
  if (!timezone) {
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
    } catch {
      timezone = 'Asia/Shanghai'
    }
  }
  const maxCandidates = Number(config.maxCandidates)
  return {
    timezone,
    summaryTime: validSummaryTime(config.summaryTime) ? config.summaryTime : '22:30',
    scheduleEnabled: Boolean(config.scheduleEnabled),
    maxCandidates: Number.isInteger(maxCandidates) && maxCandidates >= 1 ? Math.min(maxCandidates, 100) : 20,
    llmProvider: typeof config.llmProvider === 'string' ? config.llmProvider : '',
    llmModel: typeof config.llmModel === 'string' ? config.llmModel : '',
  }
}

export function defaultState(config = {}) {
  return {
    schemaVersion: 1,
    settings: defaultSettings(config),
    connection: null,
    batches: {},
    candidates: {},
    revisions: {},
    audits: {},
    writeOps: {},
    knowledgeIndex: null,
    entryChanges: {},
    developerProfile: emptyDeveloperProfile(),
    scheduler: { lastRunDay: '' },
  }
}

export class KnowledgeStore {
  constructor(unit, state) {
    this.unit = unit
    this.state = state
    this.queue = Promise.resolve()
    this.closed = false
  }

  snapshot() {
    return clone(this.state)
  }

  async save() {
    if (this.closed) throw new KbError('STORAGE_UNAVAILABLE', '知识库本地存储已关闭，请重新加载插件。')
    try {
      await this.unit.putRecord('state', 'state', this.state)
    } catch (error) {
      throw new KbError('STORAGE_WRITE_FAILED', `保存知识库本地状态失败：${error?.message || error}。`)
    }
  }

  /**
   * Serialize every state mutation. A thrown error restores the in-memory state.
   * @template T
   * @param {(state: object) => Promise<T>|T} fn
   * @returns {Promise<T>}
   */
  transact(fn) {
    const run = this.queue.then(async () => {
      const before = clone(this.state)
      try {
        const result = await fn(this.state)
        await this.save()
        return result
      } catch (error) {
        this.state = before
        throw error
      }
    })
    this.queue = run.then(() => undefined, () => undefined)
    return run
  }

  async close() {
    if (this.closed) return
    this.closed = true
    try {
      await this.unit.close()
    } catch {
      // The host is unloading the plugin; there is nothing useful to report.
    }
  }
}

export async function openKnowledgeStore(ctx, config = {}) {
  const storage = typeof ctx.get === 'function' ? ctx.get('storage') : ctx.storage
  if (!storage?.backend) {
    throw new KbError(
      'STORAGE_UNAVAILABLE',
      'DSH 的 storage 服务不可用。请在 DSH 配置中启用 storage 后端（默认是 dsh-storage-json）后重试。',
    )
  }
  let names = []
  try {
    names = typeof storage.backend.names === 'function' ? storage.backend.names() : storage.backend.names || []
  } catch (error) {
    throw new KbError('STORAGE_UNAVAILABLE', `无法列出 DSH storage 后端：${error?.message || error}`)
  }
  const ordered = [...(names.includes('json') ? ['json'] : []), ...names.filter((name) => name !== 'json')]
  let lastError = null
  for (const name of ordered) {
    let backend
    try {
      backend = storage.backend.get(name)
    } catch (error) {
      lastError = error
      continue
    }
    if (!backend?.kv?.open) continue
    try {
      const unit = await backend.kv.open(STORAGE_DESCRIPTOR)
      const loaded = await unit.loadAll()
      const raw = loaded?.tables?.state?.state
      const state = raw && typeof raw === 'object' ? raw : defaultState(config)
      if (!state.entryChanges || typeof state.entryChanges !== 'object') state.entryChanges = {}
      state.developerProfile = normalizeDeveloperProfile(state.developerProfile)
      if (!raw) {
        await unit.putRecord('state', 'state', state)
      }
      return new KnowledgeStore(unit, state)
    } catch (error) {
      lastError = error
    }
  }
  throw new KbError(
    'STORAGE_UNAVAILABLE',
    `没有可用的 DSH storage KV 后端（尝试了 ${ordered.join(', ') || '无'}）：${lastError?.message || '未找到 kv 能力'}`,
  )
}

export function appendAudit(state, action, payload = {}) {
  const id = `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  const record = {
    audit_id: id,
    action,
    at: nowIso(),
    ...payload,
  }
  state.audits[id] = record
  return record
}

export function saveRevisionSnapshot(state, candidate, reason = 'edit') {
  const key = `${candidate.candidate_id}:${candidate.revision}`
  if (!state.revisions[key]) {
    state.revisions[key] = {
      candidate_id: candidate.candidate_id,
      revision: candidate.revision,
      snapshot: clone(candidate),
      reason,
      saved_at: nowIso(),
    }
  }
}
