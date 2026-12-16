import { BUCKET_DIRS, KbError, slugifyTitle, truncate } from './common.js'

function quoteYaml(value) {
  return JSON.stringify(String(value ?? ''))
}

function sourceLine(source) {
  const quote = String(source.quote || '').replace(/\r\n/g, '\n').split('\n').join('\n  > ')
  return `- 会话 \`${source.session_id}\` · 消息 \`${source.message_id}\` · ${source.message_time}\n  > ${quote}`
}

export function buildKnowledgeMarkdown(candidate, options = {}) {
  const created = options.created || candidate.day || ''
  const updated = options.updated || candidate.day || ''
  const tags = normalizeTags(candidate.tags)
  const lines = [
    '---',
    `name: ${quoteYaml(candidate.title)}`,
    `description: ${quoteYaml(candidate.summary)}`,
    `type: ${candidate.category}`,
    `created: ${created}`,
    `updated: ${updated}`,
    ...(tags.length ? [`tags: ${JSON.stringify(tags)}`] : []),
    '---',
    '',
    `# ${candidate.title}`,
    '',
    String(candidate.body || '').trim(),
    '',
    '## Sources',
    '',
    ...(candidate.sources || []).map(sourceLine),
    '',
  ]
  return lines.join('\n')
}

export function parseFrontmatter(content) {
  const text = String(content || '')
  if (!text.startsWith('---\n')) return {}
  const end = text.indexOf('\n---', 4)
  if (end < 0) return {}
  const result = {}
  for (const line of text.slice(4, end).split('\n')) {
    const colon = line.indexOf(':')
    if (colon < 0) continue
    const key = line.slice(0, colon).trim()
    let value = line.slice(colon + 1).trim()
    try {
      if (value.startsWith('"') || value.startsWith('[') || value.startsWith('{')) value = JSON.parse(value)
    } catch {
      // Keep the raw value when the model or a manual edit wrote bare YAML.
    }
    result[key] = value
  }
  return result
}

export function joinKnowledgePath(rootDir, bucket, filename) {
  return [rootDir.replace(/^\/+|\/+$/g, ''), bucket, filename].filter(Boolean).join('/')
}

export function chooseNewPath({ rootDir, candidate, occupiedPaths }) {
  const bucket = BUCKET_DIRS[candidate.category]
  if (!bucket) {
    throw new KbError(
      'CATEGORY_UNCLASSIFIED',
      'category 当前值为 unclassified：未分类候选不能通过写入。请先编辑候选并选择 personal、procedure 或 wiki。',
    )
  }
  const base = slugifyTitle(candidate.title)
  const occupied = new Set([...occupiedPaths].map((path) => path.toLowerCase()))
  let suffix = 1
  let filename = `${base}.md`
  while (occupied.has(joinKnowledgePath(rootDir, bucket, filename).toLowerCase())) {
    suffix += 1
    filename = `${base}-${suffix}.md`
  }
  return joinKnowledgePath(rootDir, bucket, filename)
}

function lexicalTokens(value) {
  const text = String(value || '').normalize('NFKC').toLowerCase()
  const ascii = text.match(/[a-z0-9]{2,}/g) || []
  const cjkRuns = text.match(/[\u3400-\u9fff]+/g) || []
  const grams = []
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length - 1; i += 1) grams.push(run.slice(i, i + 2))
  }
  return new Set([...ascii, ...grams])
}

export function normalizeTags(value) {
  const source = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，]/g)
      : []
  const tags = []
  const seen = new Set()
  for (const raw of source) {
    const tag = String(raw || '').trim().replace(/^#/, '').slice(0, 24)
    const key = tag.toLowerCase()
    if (!tag || seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
    if (tags.length >= 12) break
  }
  return tags
}

export function searchKnowledgeItems(items, query, options = {}) {
  const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 50)
  const needle = String(query || '').normalize('NFKC').trim().toLowerCase()
  if (!needle) return []
  const wanted = lexicalTokens(needle)
  const scored = []
  for (const item of items || []) {
    const name = String(item.name || '')
    const description = String(item.description || '')
    const body = String(item.body || '')
    const path = String(item.path || '')
    const hay = `${name} ${description} ${body} ${path}`.toLowerCase()
    const direct = hay.includes(needle)
    let overlap = 0
    for (const token of wanted) if (hay.includes(token)) overlap += 1
    if (!direct && overlap === 0) continue
    let score = overlap + (direct ? 5 : 0)
    if (name.toLowerCase().includes(needle)) score += 20
    if (description.toLowerCase().includes(needle)) score += 8
    const index = hay.indexOf(needle)
    const source = index >= 0 ? `${name} ${description} ${body}` : body
    const raw = source.replace(/\s+/g, ' ').trim()
    const at = raw.toLowerCase().indexOf(needle)
    const from = Math.max(0, at - 32)
    const excerpt = raw.slice(from, from + 150)
    scored.push({
      path: item.path,
      name,
      description,
      type: item.type || '',
      sha: item.sha || '',
      score,
      excerpt: excerpt.length < raw.length ? `…${excerpt}…` : excerpt,
    })
  }
  scored.sort((a, b) => b.score - a.score || String(a.path).localeCompare(String(b.path)))
  return scored.slice(0, limit)
}

/**
 * Find neighboring entries from the local knowledge index. This is a
 * deterministic, read-only “related knowledge” helper: it never visits the
 * network and never writes GitHub. Its score is intentionally explainable so
 * the UI can show why two entries are related.
 */
export function findRelatedKnowledgeItems(items, targetPath, options = {}) {
  const limit = Math.min(Math.max(Number(options.limit) || 5, 1), 20)
  const all = Array.isArray(items) ? items : []
  const target = all.find((item) => item && item.path === targetPath)
  if (!target) return []

  const tokensOf = (item) => ({
    name: lexicalTokens(item.name || ''),
    description: lexicalTokens(item.description || ''),
    tags: lexicalTokens((item.tags || []).join(' ')),
    body: lexicalTokens(item.body || ''),
  })
  const a = tokensOf(target)
  const sharedWith = (left, right) => [...left].filter((token) => right.has(token))
  const related = []
  for (const item of all) {
    if (!item || !item.path || item.path === targetPath) continue
    const b = tokensOf(item)
    const sharedName = sharedWith(a.name, b.name)
    const sharedDescription = sharedWith(a.description, b.description)
    const sharedTags = sharedWith(a.tags, b.tags)
    const sharedBody = sharedWith(a.body, b.body)
    const score = sharedName.length * 5 + sharedTags.length * 4 + sharedDescription.length * 2 + sharedBody.length
    if (score < 2) continue
    const shared = [...new Set([...sharedName, ...sharedTags, ...sharedDescription, ...sharedBody])].slice(0, 5)
    related.push({
      path: item.path,
      name: item.name || '',
      description: item.description || '',
      type: item.type || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      score,
      reason: shared.length ? `共享关键词：${shared.join('、')}` : '内容相近',
    })
  }
  related.sort((x, y) => y.score - x.score || String(x.path).localeCompare(String(y.path)))
  return related.slice(0, limit)
}

export function buildKnowledgeHealth(items, options = {}) {
  const all = Array.isArray(items) ? items : []
  const staleDays = Number.isFinite(Number(options.staleDays)) ? Number(options.staleDays) : 90
  const nowMs = Number.isFinite(Number(options.nowMs)) ? Number(options.nowMs) : Date.now()
  const byType = { personal: 0, procedure: 0, wiki: 0 }
  const tagCounts = new Map()
  let missingDescription = 0
  let missingTags = 0
  let stale = 0
  for (const item of all) {
    const type = String(item.type || '')
    byType[type] = (byType[type] || 0) + 1
    if (!String(item.description || '').trim()) missingDescription += 1
    const tags = normalizeTags(item.tags)
    if (!tags.length) missingTags += 1
    for (const tag of tags) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1)
    const updatedMs = Date.parse(String(item.updated || ''))
    if (Number.isFinite(updatedMs) && nowMs - updatedMs > staleDays * 86_400_000) stale += 1
  }
  const topTags = [...tagCounts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 8)
  return {
    total: all.length,
    by_type: byType,
    top_tags: topTags,
    missing_description: missingDescription,
    missing_tags: missingTags,
    stale,
    stale_days: staleDays,
  }
}

export function scoreRecall(candidate, item) {
  const want = lexicalTokens(`${candidate.title} ${candidate.summary} ${candidate.body}`)
  const have = lexicalTokens(`${item.name || ''} ${item.description || ''} ${item.path || ''}`)
  let hit = 0
  for (const token of want) if (have.has(token)) hit += 1
  const coverage = want.size ? hit / want.size : 0
  return coverage
}

export function selectRecallCandidates(candidate, items, limit = 5) {
  const scored = items.map((item) => ({ item, score: scoreRecall(candidate, item) }))
  scored.sort((a, b) => b.score - a.score || a.item.path.localeCompare(b.item.path))
  const nonZero = scored.filter((entry) => entry.score > 0)
  const pool = nonZero.length ? nonZero : scored
  return pool.slice(0, limit).map((entry) => entry.item)
}

export function buildSimilarityPrompt(candidate, metaItems) {
  const system = [
    '你是知识库的相似内容判定器。只输出 JSON，不要 Markdown 代码围栏。',
    '判定候选条目与现有知识库条目的关系：same_abstraction、related、not_similar。',
    'same_abstraction：表达同一个可独立成立的结论或同一件事，适合合并到该条目（不是字面重复，也不只是主题相同）。',
    'related：主题有关，但结论不同或不足以合并，只能展示为相关条目。',
    'not_similar：不相关，或仅有个别词撞车、shared keywords 不足以判定相似。',
    '必须保守：只有确信表达同一抽象结论时才判 same_abstraction。',
    '输出：{"hits":[{"path":"原样路径","verdict":"same_abstraction|related|not_similar","reason":"一句中文依据"}]}',
  ].join('\n')
  const user = [
    '候选条目：',
    JSON.stringify({ title: candidate.title, summary: candidate.summary, category: candidate.category, body: candidate.body }, null, 2),
    '',
    '现有知识库条目（仅路径、名称、描述级摘要）：',
    JSON.stringify(
      metaItems.map((item) => ({ path: item.path, name: item.name || '', description: item.description || '' })),
      null,
      2,
    ),
  ].join('\n')
  return { system, user }
}

export function parseSimilarityJudgement(text, metaItems) {
  const raw = String(text || '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = fenced ? fenced[1].trim() : raw
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start < 0 || end <= start) throw new KbError('LLM_OUTPUT_INVALID', '相似判定响应不是 JSON 对象。')
  let parsed
  try {
    parsed = JSON.parse(source.slice(start, end + 1))
  } catch (error) {
    throw new KbError('LLM_OUTPUT_INVALID', `相似判定 JSON 无法解析：${error?.message || error}`)
  }
  if (!Array.isArray(parsed.hits)) throw new KbError('LLM_OUTPUT_INVALID', '相似判定响应缺少 hits 数组。')
  const known = new Map(metaItems.map((item) => [item.path, item]))
  const byPath = new Map()
  for (const hit of parsed.hits) {
    if (!hit || !known.has(hit.path)) continue
    const verdict = ['same_abstraction', 'related', 'not_similar'].includes(hit.verdict) ? hit.verdict : 'not_similar'
    byPath.set(hit.path, { path: hit.path, verdict, reason: String(hit.reason || '').trim() })
  }
  return metaItems.map((item) => byPath.get(item.path) || { path: item.path, verdict: 'not_similar', reason: '' })
}

export function buildMergeProposalPrompt(candidate, hit) {
  const system = [
    '你是知识库合并建议生成器。只输出 JSON，不要 Markdown 代码围栏。',
    '请为同一结论的现有条目生成「只增不删」的合并建议。',
    'action 只能是：CORROBORATE（补充新来源/佐证）、REFINE（补充适用条件或细化）、CORRECT（补充更正说明）。',
    'proposed_content 必须是完整的新文件正文：逐字保留旧文件的每一行（包括 frontmatter 和全部 Sources），不得删改旧文字/旧来源；只允许在合适位置新增内容。CORRECT 也只能追加“更正”说明，不能改写旧结论。',
    '输出：{"action":"CORROBORATE|REFINE|CORRECT","reason":"一句中文理由","proposed_content":"完整的新文件 Markdown"}',
  ].join('\n')
  const user = [
    '现有条目：',
    `path: ${hit.path}`,
    `name: ${hit.name || ''}`,
    `description: ${hit.description || ''}`,
    '旧文件全文：',
    '<<<旧文件开始>>>',
    hit.old_content,
    '<<<旧文件结束>>>',
    '',
    '候选条目：',
    JSON.stringify(
      { title: candidate.title, summary: candidate.summary, category: candidate.category, body: candidate.body, sources: candidate.sources },
      null,
      2,
    ),
  ].join('\n')
  return { system, user }
}

export function isOnlyAdd(oldContent, newContent) {
  if (typeof oldContent !== 'string' || typeof newContent !== 'string') return false
  if (newContent === oldContent) return false
  const oldLines = oldContent.split('\n').filter((line) => line.length > 0)
  const newLines = newContent.split('\n').filter((line) => line.length > 0)
  let j = 0
  for (let i = 0; i < newLines.length && j < oldLines.length; i += 1) {
    if (newLines[i] === oldLines[j]) j += 1
  }
  if (j !== oldLines.length) return false
  return newLines.length > oldLines.length
}

export function parseMergeProposal(text) {
  const raw = String(text || '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const source = fenced ? fenced[1].trim() : raw
  const start = source.indexOf('{')
  const end = source.lastIndexOf('}')
  if (start < 0 || end <= start) throw new KbError('LLM_OUTPUT_INVALID', '合并建议响应不是 JSON 对象。')
  let parsed
  try {
    parsed = JSON.parse(source.slice(start, end + 1))
  } catch (error) {
    throw new KbError('LLM_OUTPUT_INVALID', `合并建议 JSON 无法解析：${error?.message || error}`)
  }
  if (!['CORROBORATE', 'REFINE', 'CORRECT'].includes(parsed.action)) {
    throw new KbError('LLM_OUTPUT_INVALID', `合并建议 action 无效：${String(parsed.action || '空')}`)
  }
  if (typeof parsed.proposed_content !== 'string' || !parsed.proposed_content.trim()) {
    throw new KbError('LLM_OUTPUT_INVALID', '合并建议缺少 proposed_content。')
  }
  return {
    action: parsed.action,
    reason: String(parsed.reason || '').trim(),
    proposed_content: parsed.proposed_content,
  }
}

/**
 * Small line diff for the review screen. LCS keeps additions and removals visible.
 * Bounded inputs keep the dynamic table small (knowledge entries are short).
 */
export function diffLines(before, after) {
  const a = String(before || '').split('\n')
  const b = String(after || '').split('\n')
  const n = a.length
  const m = b.length
  if (n * m > 400000) {
    return [
      ...a.map((text) => ({ type: 'remove', text })),
      ...b.map((text) => ({ type: 'add', text })),
    ]
  }
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'remove', text: a[i] })
      i += 1
    } else {
      out.push({ type: 'add', text: b[j] })
      j += 1
    }
  }
  while (i < n) out.push({ type: 'remove', text: a[i++] })
  while (j < m) out.push({ type: 'add', text: b[j++] })
  return out
}

export function describeKnowledgePath(path) {
  return truncate(path, 180)
}

/**
 * Parse a knowledge markdown file back into an editable entry. This is the
 * inverse of buildKnowledgeMarkdown for files created by the plugin; for a
 * manually-written file it degrades gracefully (missing sections become '').
 */
export function parseKnowledgeEntryContent(content) {
  const text = String(content || '')
  const frontmatter = parseFrontmatter(text)
  const end = text.indexOf('\n---', 4)
  let rest = end >= 0 ? text.slice(end + 4) : text
  rest = rest.replace(/^\s*\n/, '')
  const lines = rest.split('\n')
  if (lines[0] && lines[0].startsWith('# ')) lines.shift()
  while (lines[0] === '') lines.shift()
  let bodyPart = lines.join('\n')
  let sourcePart = ''
  const marker = '\n## Sources\n'
  const markerIndex = bodyPart.indexOf(marker)
  if (markerIndex >= 0) {
    sourcePart = bodyPart.slice(markerIndex + marker.length)
    bodyPart = bodyPart.slice(0, markerIndex)
  } else if (bodyPart.startsWith('## Sources\n')) {
    sourcePart = bodyPart.slice('## Sources\n'.length)
    bodyPart = ''
  }
  const body = bodyPart.replace(/\s+$/, '')
  const sources = []
  let current = null
  for (const line of sourcePart.split('\n')) {
    const match = /^- 会话 `([^`]*)` · 消息 `([^`]*)` · (.*)$/.exec(line)
    if (match) {
      if (current) sources.push(current)
      current = { session_id: match[1], message_id: match[2], message_time: match[3].trim(), quote: [] }
    } else if (current && line.toLowerCase().startsWith('  > ')) {
      current.quote.push(line.slice(4))
    }
  }
  if (current) sources.push(current)
  for (const source of sources) source.quote = source.quote.join('\n').trim()
  return {
    name: String(frontmatter.name || ''),
    description: String(frontmatter.description || ''),
    type: String(frontmatter.type || ''),
    created: String(frontmatter.created || ''),
    updated: String(frontmatter.updated || ''),
    tags: normalizeTags(frontmatter.tags),
    body,
    sources,
    frontmatter,
  }
}
