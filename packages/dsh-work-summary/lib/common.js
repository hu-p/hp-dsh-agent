export class WorkSummaryError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'WorkSummaryError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function isWorkSummaryError(error) {
  return Boolean(error && typeof error === 'object' && error.name === 'WorkSummaryError' && error.code);
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function pad2(value) {
  return String(value).padStart(2, '0');
}

export function validDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function zonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const out = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  };
}

export function dateKeyAt(date, timeZone = 'Asia/Shanghai') {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function formatDateTimeAt(date, timeZone = 'Asia/Shanghai') {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}`;
}

export function addDays(dateKey, delta) {
  if (!validDateKey(dateKey)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${dateKey || '空'}`);
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() + Number(delta));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function timeZoneOffsetMs(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function zonedDateTimeToDate(dateKey, hour, minute, timeZone = 'Asia/Shanghai', second = 0) {
  if (!validDateKey(dateKey)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${dateKey || '空'}`);
  const [y, m, d] = dateKey.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute, second);
  const offset = timeZoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess - offset);
}

export function reportWindow(dateKey, timeZone = 'Asia/Shanghai', now = new Date()) {
  const start = zonedDateTimeToDate(addDays(dateKey, -1), 18, 30, timeZone);
  const nominalEnd = zonedDateTimeToDate(dateKey, 18, 30, timeZone);
  const early = now.getTime() < nominalEnd.getTime();
  const end = early ? new Date(Math.floor(now.getTime() / 1000) * 1000) : nominalEnd;
  return { start, end, nominalEnd, early };
}

export function toRfc3339InZone(date, timeZone = 'Asia/Shanghai') {
  const p = zonedParts(date, timeZone);
  const offsetMin = Math.round(timeZoneOffsetMs(date, timeZone) / 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}T${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

export function truncateText(text, max = 200) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

export function sortByTimeThenId(a, b) {
  return String(a.sourceTime || a.time || '').localeCompare(String(b.sourceTime || b.time || '')) || String(a.id || '').localeCompare(String(b.id || ''));
}
