import { createHash, randomBytes, randomUUID } from 'node:crypto'

export const PLUGIN_ID = 'dsh-knowledge-base'
export const PACKAGE_NAME = '@sanqianyu/dsh-knowledge-base'
export const API_PREFIX = '/dsh-knowledge-base/api'
export const API_HEADER = 'x-dsh-kb-request'
export const CATEGORIES = ['personal', 'procedure', 'wiki', 'unclassified']
export const CATEGORY_LABELS = {
  personal: '个人',
  procedure: '流程',
  wiki: '知识',
  unclassified: '未分类',
}
export const BUCKET_DIRS = { personal: 'personal', procedure: 'procedure', wiki: 'wiki' }

export class KbError extends Error {
  constructor(code, message, details = undefined) {
    super(message)
    this.name = 'KbError'
    this.code = code
    this.details = details
  }
}

export function isKbError(error) {
  return Boolean(error && typeof error === 'object' && typeof error.code === 'string' && typeof error.message === 'string')
}

export function errorPayload(error) {
  if (isKbError(error)) {
    return { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) }
  }
  return {
    code: 'INTERNAL_ERROR',
    message: error instanceof Error ? error.message : String(error),
  }
}

export function invalid(field, value, reason, fix) {
  const shown = value === undefined || value === null || value === '' ? '空' : String(value).slice(0, 120)
  throw new KbError(
    'VALIDATION_ERROR',
    `${field}：当前值“${shown}”无效，${reason}。${fix || '请修正后重试。'}`,
    { field, value: shown, reason, fix },
  )
}

export function newId(prefix = 'id') {
  return `${prefix}_${randomUUID().replaceAll('-', '')}`
}

export function randomHex(bytes = 8) {
  return randomBytes(bytes).toString('hex')
}

export function nowIso() {
  return new Date().toISOString()
}

export function sha256Text(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex')
}

export function isValidDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

const dayFormatters = new Map()
function formatterFor(timeZone) {
  let formatter = dayFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
    dayFormatters.set(timeZone, formatter)
  }
  return formatter
}

export function validateTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || !timeZone.trim()) {
    invalid('timezone', timeZone, '时区不能为空', '请填写 IANA 时区，例如 Asia/Shanghai。')
  }
  try {
    formatterFor(timeZone).format(new Date())
  } catch {
    invalid('timezone', timeZone, '不是有效的 IANA 时区', '请填写例如 Asia/Shanghai 的时区名称。')
  }
  return timeZone
}

function partsOf(timeZone, time) {
  const parts = formatterFor(timeZone).formatToParts(new Date(time))
  const out = {}
  for (const part of parts) out[part.type] = part.value
  return out
}

export function dayInTimeZone(time, timeZone) {
  const parts = partsOf(timeZone, time)
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function formatDateTimeInTimeZone(time, timeZone) {
  const parts = partsOf(timeZone, time)
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function normalizeRootDir(input) {
  let value = String(input ?? '').trim().replaceAll('\\', '/')
  if (value === '/' || value === '.') return ''
  const segments = value.split('/').filter((segment) => segment && segment !== '.')
  if (segments.some((segment) => segment === '..')) {
    invalid('rootDir', input, '不能包含上级目录片段 ..', '请填写仓库内的相对目录，例如 knowledge。')
  }
  value = segments.join('/')
  if (value.length > 240) invalid('rootDir', input, '路径过长', '请缩短目录路径。')
  return value
}

export function normalizeText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '')
}

export function candidateFingerprint({ title, category, body }) {
  return sha256Text(`${normalizeText(title)}|${category}|${normalizeText(body)}`)
}

export function candidateIdForFingerprint(fingerprint) {
  return `cand_${fingerprint.slice(0, 16)}`
}

export function slugifyTitle(title) {
  let slug = String(title ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s/\\:*?"<>|#%{}^\[\]`]+/g, '-')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
  if (!slug) slug = 'entry'
  if (slug.length > 60) slug = slug.slice(0, 60).replace(/[-.]+$/g, '')
  return slug
}

export function truncate(text, max) {
  const value = String(text ?? '')
  return value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1))}…`
}

export function clone(value) {
  return structuredClone(value)
}

export function sortByUpdatedDesc(items) {
  return [...items].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function chunkArray(items, size) {
  const out = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
