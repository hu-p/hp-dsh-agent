import { clone, invalid, newId, nowIso } from './common.js'
import { normalizeTags } from './knowledge.js'

export const DEVELOPER_PROFILE_KINDS = ['component_preference', 'business_logic', 'summary_exclusion']
export const DEVELOPER_PROFILE_KIND_LABELS = {
  component_preference: '组件使用偏好',
  business_logic: '业务逻辑',
  summary_exclusion: '不总结边界',
}
const DEVELOPER_PROFILE_STATUSES = ['active', 'archived']
export const DEVELOPER_PROFILE_DOC_MAX = 20000
export const DEVELOPER_PROFILE_HISTORY_LIMIT = 30

export function emptyDeveloperProfile() {
  return { items: {}, drafts: {}, history: [], document: '', updated_at: '' }
}

export function normalizeDeveloperProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyDeveloperProfile()
  const items = value.items && typeof value.items === 'object' && !Array.isArray(value.items) ? clone(value.items) : {}
  const drafts = value.drafts && typeof value.drafts === 'object' && !Array.isArray(value.drafts) ? clone(value.drafts) : {}
  const history = Array.isArray(value.history) ? clone(value.history).slice(-DEVELOPER_PROFILE_HISTORY_LIMIT) : []
  let document = typeof value.document === 'string' ? value.document : ''
  if (!document && Object.keys(items).length) document = buildDeveloperProfileDocument({ items })
  return { items, drafts, history, document, updated_at: typeof value.updated_at === 'string' ? value.updated_at : '' }
}

export function defaultDeveloperProfileDocument() {
  return [
    '# 用户画像',
    '',
    '> 这是用户确认的跨天长期画像，只用于知识汇总，不是本轮对话的事实来源。',
    '',
    '## 组件使用偏好（component_preference）',
    '',
    '- ',
    '',
    '## 业务逻辑（business_logic）',
    '',
    '- ',
    '',
    '## 不总结边界（summary_exclusion）',
    '',
    '- ',
    '',
  ].join('\n')
}

function documentItemLine(item) {
  const tags = Array.isArray(item.tags) && item.tags.length ? ` [标签: ${item.tags.join('、')}]` : ''
  return `- **${item.title}**：${String(item.content || '').replace(/\s+/g, ' ').trim()}${tags}`
}

export function buildDeveloperProfileDocument(profile) {
  const normalized = profile && typeof profile === 'object' ? profile : emptyDeveloperProfile()
  const items = Object.values(normalized.items || {}).filter((item) => item && item.status !== 'archived')
  const lines = [
    '# 用户画像',
    '',
    '> 这是用户确认的跨天长期画像，只用于知识汇总，不是本轮对话的事实来源。',
    '',
  ]
  for (const kind of DEVELOPER_PROFILE_KINDS) {
    const group = items
      .filter((item) => item.kind === kind)
      .sort((a, b) => String(a.updated_at || '').localeCompare(String(b.updated_at || '')))
    lines.push(`## ${DEVELOPER_PROFILE_KIND_LABELS[kind]}（${kind}）`, '')
    if (group.length) lines.push(...group.map(documentItemLine))
    else lines.push('_暂无_')
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}

export function applyDeveloperProfileDocument(profile, document, options = {}) {
  const current = normalizeDeveloperProfile(profile)
  const text = typeof document === 'string' ? document : ''
  if ((text.length < 1 && !options.allowEmpty) || text.length > DEVELOPER_PROFILE_DOC_MAX) {
    invalid('document', `（${text.length} 字）`, `必须为 1-${DEVELOPER_PROFILE_DOC_MAX} 个字符`, '请缩短或补充画像文档后重试。')
  }
  const at = nowIso()
  const history = current.history.slice(-(DEVELOPER_PROFILE_HISTORY_LIMIT - 1))
  history.push({ history_id: newId('devhist'), at, reason: options.reason || 'document_save', document: current.document || '' })
  return { ...current, document: text, history, updated_at: at }
}

function needText(field, value, min, max) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length < min || text.length > max) {
    invalid(field, value, `必须为 ${min}-${max} 个字符`, '请修正后重试。')
  }
  return text
}

export function normalizeDeveloperProfileInput(payload = {}, existing = null) {
  const kind = String(payload.kind ?? existing?.kind ?? '').trim()
  if (!DEVELOPER_PROFILE_KINDS.includes(kind)) {
    invalid('kind', payload.kind ?? existing?.kind, `必须为 ${DEVELOPER_PROFILE_KINDS.join('|')} 之一`, '请选择画像类型。')
  }
  const status = String(payload.status ?? existing?.status ?? 'active').trim()
  if (!DEVELOPER_PROFILE_STATUSES.includes(status)) {
    invalid('status', payload.status, '必须为 active 或 archived', '请修正后重试。')
  }
  return {
    kind,
    title: needText('title', payload.title ?? existing?.title ?? '', 1, 120),
    content: needText('content', payload.content ?? existing?.content ?? '', 1, 2000),
    tags: normalizeTags(payload.tags ?? existing?.tags ?? []),
    status,
  }
}

export function createDeveloperProfileItem(payload = {}) {
  const input = normalizeDeveloperProfileInput(payload)
  const now = nowIso()
  return { item_id: newId('dev'), ...input, created_at: now, updated_at: now }
}

export function updateDeveloperProfileItem(existing, payload = {}) {
  const input = normalizeDeveloperProfileInput(payload, existing)
  return { ...existing, ...input, updated_at: nowIso() }
}

export function listDeveloperProfileItems(profile, options = {}) {
  const includeArchived = options.includeArchived !== false
  return Object.values(normalizeDeveloperProfile(profile).items)
    .filter((item) => includeArchived || item.status !== 'archived')
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .map((item) => clone(item))
}

export function summarizeDeveloperProfile(profile) {
  const normalized = normalizeDeveloperProfile(profile)
  const items = listDeveloperProfileItems(normalized)
  const counts = { total: items.length, active: 0, archived: 0, by_kind: Object.fromEntries(DEVELOPER_PROFILE_KINDS.map((kind) => [kind, 0])) }
  for (const item of items) {
    if (item.status === 'archived') counts.archived += 1
    else counts.active += 1
    counts.by_kind[item.kind] = (counts.by_kind[item.kind] || 0) + 1
  }
  const drafts = Object.values(normalized.drafts || {})
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .map((draft) => clone(draft))
  const pendingDrafts = drafts.filter((draft) => draft.status === 'pending')
  return {
    items,
    counts,
    drafts,
    pendingDrafts,
    pending_draft_count: pendingDrafts.length,
    document: normalized.document || '',
    suggestedDocument: normalized.document || defaultDeveloperProfileDocument(),
    history: normalized.history.slice().reverse(),
    updated_at: normalized.updated_at || '',
  }
}

export function emptyDeveloperProfileDraft(payload = {}) {
  const input = normalizeDeveloperProfileInput(payload)
  const source = payload.source && typeof payload.source === 'object' && !Array.isArray(payload.source) ? clone(payload.source) : { type: 'conversation' }
  const now = nowIso()
  return {
    draft_id: newId('devdraft'),
    ...input,
    status: 'pending',
    source,
    created_at: now,
    updated_at: now,
  }
}

export function updateDeveloperProfileDraft(existing, payload = {}) {
  const input = normalizeDeveloperProfileInput({ ...payload, status: payload.status || 'active' }, existing)
  return { ...existing, ...input, updated_at: nowIso() }
}

export function summarizeDeveloperProfileDraft(draft) {
  const copy = clone(draft)
  return { ...copy, draft_id: copy.draft_id, title: copy.title, content: copy.content, kind: copy.kind, tags: copy.tags || [], status: copy.status }
}

/**
 * Long-term, user-confirmed developer preferences injected into the daily
 * summary prompt. This is context for judgement and wording — never a source.
 */
export function buildDeveloperProfilePrompt(profile) {
  const normalized = normalizeDeveloperProfile(profile)
  const items = listDeveloperProfileItems(normalized, { includeArchived: false })
  const document = String(normalized.document || '').trim()
  if (!items.length && !document) return ''
  const lines = [
    '## 用户已确认的用户长期画像（跨天记忆）',
    '以下内容由用户确认，只用于筛选重点、判断取舍和保持表述习惯；它不是本轮对话的事实来源，不能当作 candidate 的 source。',
  ]
  if (document) {
    lines.push(document)
  } else {
    for (const kind of DEVELOPER_PROFILE_KINDS) {
      const group = items.filter((item) => item.kind === kind)
      if (!group.length) continue
      lines.push(`### ${DEVELOPER_PROFILE_KIND_LABELS[kind]}（${kind}）`)
      for (const item of group) lines.push(documentItemLine(item))
    }
  }
  lines.push('使用规则：')
  lines.push('1. 对 component_preference 与 business_logic，优先沿用这里的口径和偏好；本次对话没有涉及的，不要为了画像硬凑候选。')
  lines.push('2. summary_exclusion 是最高优先级的否定边界：这些主题或模式不得成为候选，也不要写进 summary、topics、dialogue_overview 或 open_questions。')
  lines.push('3. 画像不能替代本轮对话的依据：每条候选仍须有本轮消息的逐字 source.quote，不能引用画像本身作为来源。')
  lines.push('4. 如果本次对话明确与一条画像相反，不要悄悄修改画像；可以在候选里写明「与长期画像冲突，待确认」。')
  return lines.join('\n')
}
