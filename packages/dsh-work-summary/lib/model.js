import { WorkSummaryError, validDateKey } from './common.js';

export const ITEM_HEADERS = [
  '事项ID', '所属日期', '来源类别', '事项类型', '事项标题', '事项详情', '相关人', '来源',
  '来源时间', '优先级', '状态', '截止时间', '首次出现日期', '最近更新', '来源链接', '备注', '来源ID', '去重键',
];

export const ITEM_FIELDS = [
  'id', 'date', 'category', 'itemType', 'title', 'detail', 'people', 'source',
  'sourceTime', 'priority', 'status', 'due', 'firstDate', 'updatedAt', 'sourceLink', 'remark', 'sourceIds', 'dedupeKey',
];

export const OPERATION_HEADERS = ['操作时间', '操作类型', '操作日期', '涉及日期', '事项ID', '操作内容', '操作人'];
export const OPERATION_FIELDS = ['time', 'type', 'opDate', 'targetDate', 'itemId', 'content', 'operator'];

export const STATUSES = ['待处理', '进行中', '已完成', '已忽略'];
export const ITEM_TYPES = ['待办', '关注', '知悉'];
export const CATEGORIES = ['会议', '私聊', '群聊', '手动'];
export const PRIORITIES = ['高', '中', '低'];

export function asString(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

export function normalizeTitle(value) {
  return asString(value).replace(/\s+/g, '').replace(/[，。！？、：:；;“”"'‘’（）()\[\]【】<>《》.!?\-_/\\]/g, '').toLowerCase().slice(0, 120);
}

export function fingerprintOf(item) {
  if (item?.dedupeKey) return asString(item.dedupeKey);
  const sourceParts = asString(item.sourceIds).split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean).sort().join(',');
  if (sourceParts) return `${item.category || ''}|${sourceParts}|${normalizeTitle(item.title)}|${normalizeTitle(item.detail)}`;
  return `${item.category || ''}|${item.source || ''}|${normalizeTitle(item.title)}`;
}

export function blankItem(overrides = {}) {
  return {
    id: '', date: '', category: '', itemType: '关注', title: '', detail: '', people: '', source: '',
    sourceTime: '', priority: '中', status: '待处理', due: '', firstDate: '', updatedAt: '',
    sourceLink: '', remark: '', sourceIds: '', dedupeKey: '', ...overrides,
  };
}

export function normalizeItem(raw, { date = '', nowText = '' } = {}) {
  const item = blankItem({
    ...raw,
    date: asString(raw?.date || raw?.所属日期 || date || raw?.firstDate || ''),
    category: CATEGORIES.includes(raw?.category || raw?.来源类别) ? (raw.category || raw.来源类别) : '群聊',
    itemType: ITEM_TYPES.includes(raw?.itemType || raw?.事项类型) ? (raw.itemType || raw.事项类型) : '关注',
    priority: PRIORITIES.includes(raw?.priority || raw?.优先级) ? (raw.priority || raw.优先级) : '中',
    status: STATUSES.includes(raw?.status || raw?.状态) ? (raw.status || raw.状态) : '待处理',
    title: asString(raw?.title || raw?.事项标题).replace(/\s+/g, ' ').trim().slice(0, 120) || '未命名事项',
    detail: asString(raw?.detail || raw?.事项详情),
    people: asString(raw?.people || raw?.相关人),
    source: asString(raw?.source || raw?.来源),
    sourceTime: asString(raw?.sourceTime || raw?.来源时间),
    due: asString(raw?.due || raw?.截止时间),
    firstDate: asString(raw?.firstDate || raw?.首次出现日期 || date),
    updatedAt: asString(raw?.updatedAt || raw?.最近更新 || nowText),
    sourceLink: asString(raw?.sourceLink || raw?.来源链接),
    remark: asString(raw?.remark || raw?.备注),
    sourceIds: Array.isArray(raw?.sourceIds) ? raw.sourceIds.join(',') : asString(raw?.sourceIds ?? raw?.来源ID),
  });
  if (!item.firstDate) item.firstDate = item.date;
  return item;
}

export function itemToRow(item) {
  return ITEM_FIELDS.map((field) => asString(item[field]));
}

export function rowToItem(row) {
  const out = {};
  ITEM_FIELDS.forEach((field, index) => { out[field] = asString(row?.[index]); });
  return out;
}

export function parseItemsSheet(rows = []) {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const headers = rows[0].map((x) => asString(x).trim());
  const indexOf = (name) => headers.indexOf(name);
  const hasHeaders = indexOf('事项ID') >= 0;
  const fields = ITEM_FIELDS.map((field) => indexOf(ITEM_HEADERS[ITEM_FIELDS.indexOf(field)]));
  return rows.slice(1).filter((row) => row.some((cell) => asString(cell).trim() !== '')).map((row) => {
    if (hasHeaders) {
      const out = {};
      fields.forEach((idx, i) => { out[ITEM_FIELDS[i]] = idx >= 0 ? asString(row[idx]) : ''; });
      return out;
    }
    return rowToItem(row);
  });
}

export function parseOperationsSheet(rows = []) {
  if (!Array.isArray(rows) || rows.length < 2) return [];
  const headers = rows[0].map((x) => asString(x).trim());
  if (headers.indexOf('操作时间') < 0) return rows.slice(1).map((row) => Object.fromEntries(OPERATION_FIELDS.map((field, i) => [field, asString(row[i])])));
  const idx = (name) => headers.indexOf(name);
  return rows.slice(1).filter((row) => row.some((c) => asString(c).trim() !== '')).map((row) => ({
    time: asString(row[idx('操作时间')]), type: asString(row[idx('操作类型')]), opDate: asString(row[idx('操作日期')]),
    targetDate: asString(row[idx('涉及日期')]), itemId: asString(row[idx('事项ID')]), content: asString(row[idx('操作内容')]), operator: asString(row[idx('操作人')]),
  }));
}

export function operationToRow(op) {
  return OPERATION_FIELDS.map((field) => asString(op[field]));
}

export function countStats(items = [], extra = {}) {
  const countStatus = (s) => items.filter((x) => x.status === s).length;
  const countType = (s) => items.filter((x) => x.itemType === s).length;
  const countCategory = (s) => items.filter((x) => x.category === s).length;
  const done = countStatus('已完成');
  const ignored = countStatus('已忽略');
  const total = items.length;
  return {
    total,
    pending: countStatus('待处理'),
    inProgress: countStatus('进行中'),
    completed: done,
    ignored,
    todo: countType('待办'),
    follow: countType('关注'),
    info: countType('知悉'),
    meeting: countCategory('会议'),
    private: countCategory('私聊'),
    group: countCategory('群聊'),
    manual: countCategory('手动'),
    unfinished: total - done - ignored,
    ...extra,
  };
}

export function nextItemId(dateKey, items = []) {
  const compact = dateKey.replace(/-/g, '');
  const prefix = `WS-${compact}-`;
  let max = 0;
  for (const item of items) {
    const id = asString(item.id);
    if (id.startsWith(prefix)) {
      const n = Number(id.slice(prefix.length));
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(3, '0')}`;
}

export function newOperation({ nowText, type, opDate, targetDate, itemId = '', content = '', operator = '用户' }) {
  return { time: nowText, type, opDate, targetDate, itemId, content, operator };
}

export function assertDate(date) {
  if (!validDateKey(date)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${date || '空'}`);
}
