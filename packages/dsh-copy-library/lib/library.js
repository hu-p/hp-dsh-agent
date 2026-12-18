export const IMPORT_KIND = 'dsh-copy-library';
export const IMPORT_VERSION = 1;
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_ITEMS = 1000;
export const MAX_TITLE_LENGTH = 80;
export const MAX_CONTENT_LENGTH = 20000;
export const MAX_CATEGORY_LENGTH = 30;

export class CopyLibraryError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'CopyLibraryError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function charLength(value) {
  return Array.from(value).length;
}

export function defaultState() {
  return { schemaVersion: 1, revision: 0, snippets: [] };
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function titleKey(title) {
  return title.toLowerCase();
}

function clipped(value, max) {
  const chars = Array.from(value);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : value;
}

export function summarizeContent(content, max = 80) {
  const singleLine = String(content || '').replace(/\s+/g, ' ').trim();
  return clipped(singleLine, max);
}

export function findTitleConflict(snippets, title, excludeId = null) {
  const key = titleKey(title);
  return snippets.find((snippet) => snippet.id !== excludeId && titleKey(snippet.title) === key) || null;
}

function collectEditableFields(item) {
  const errors = [];
  if (!isRecord(item)) {
    return { errors: [{ field: 'item', reason: '条目必须是对象' }], value: null };
  }

  const value = { title: '', content: '', category: '', pinned: false };

  if (typeof item.title !== 'string') {
    errors.push({ field: 'title', reason: '标题必须是字符串' });
  } else {
    value.title = item.title.trim();
    if (!value.title) errors.push({ field: 'title', reason: '标题不能为空' });
    else if (charLength(value.title) > MAX_TITLE_LENGTH) {
      errors.push({ field: 'title', reason: `标题不能超过 ${MAX_TITLE_LENGTH} 个字符` });
    }
  }

  if (typeof item.content !== 'string') {
    errors.push({ field: 'content', reason: '正文必须是字符串' });
  } else {
    value.content = item.content;
    if (!value.content.trim()) errors.push({ field: 'content', reason: '正文不能为空' });
    else if (charLength(value.content) > MAX_CONTENT_LENGTH) {
      errors.push({ field: 'content', reason: `正文不能超过 ${MAX_CONTENT_LENGTH} 个字符` });
    }
  }

  if (item.category !== undefined) {
    if (typeof item.category !== 'string') {
      errors.push({ field: 'category', reason: '分类必须是字符串' });
    } else {
      value.category = item.category.trim();
      if (charLength(value.category) > MAX_CATEGORY_LENGTH) {
        errors.push({ field: 'category', reason: `分类不能超过 ${MAX_CATEGORY_LENGTH} 个字符` });
      }
    }
  }

  if (item.pinned !== undefined) {
    if (typeof item.pinned !== 'boolean') {
      errors.push({ field: 'pinned', reason: '置顶状态必须是布尔值' });
    } else {
      value.pinned = item.pinned;
    }
  }

  return { errors, value };
}

export function normalizeSnippetInput(input, existing = null) {
  if (!isRecord(input)) {
    throw new CopyLibraryError('VALIDATION_ERROR', '文案内容格式不正确', [
      { field: 'item', reason: '文案内容格式不正确' },
    ]);
  }

  const merged = {
    title: input.title !== undefined ? input.title : existing?.title,
    content: input.content !== undefined ? input.content : existing?.content,
    category: input.category !== undefined ? input.category : (existing?.category ?? ''),
    pinned: input.pinned !== undefined ? input.pinned : (existing?.pinned ?? false),
  };
  const { errors, value } = collectEditableFields(merged);
  if (errors.length > 0) {
    throw new CopyLibraryError(
      'VALIDATION_ERROR',
      errors.map((error) => error.reason).join('；'),
      errors,
    );
  }
  return value;
}

export function sortSnippets(snippets) {
  return clone(snippets).sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.title.localeCompare(b.title, 'zh-Hans-CN');
  });
}

export function searchSnippets(snippets, query) {
  const base = sortSnippets(snippets);
  const tokens = String(query ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return base;

  const matches = [];
  base.forEach((snippet, baseIndex) => {
    const title = snippet.title.toLowerCase();
    const category = snippet.category.toLowerCase();
    const content = snippet.content.toLowerCase();
    const matched = tokens.every(
      (token) => title.includes(token) || category.includes(token) || content.includes(token),
    );
    if (!matched) return;
    const titleHits = tokens.filter((token) => title.includes(token)).length;
    matches.push({ snippet, titleHits, baseIndex });
  });

  matches.sort(
    (a, b) =>
      Number(b.snippet.pinned) - Number(a.snippet.pinned) ||
      b.titleHits - a.titleHits ||
      a.baseIndex - b.baseIndex,
  );
  return matches.map((match) => match.snippet);
}

function fileError(field, reason) {
  return { index: null, title: '', field, reason };
}

export function parseImportFile(raw) {
  const errors = [];
  if (typeof raw !== 'string') {
    return {
      ok: false,
      total: 0,
      errors: [fileError('文件', '导入内容必须是 JSON 文本')],
    };
  }
  const bytes = new TextEncoder().encode(raw).length;
  if (bytes > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      total: 0,
      errors: [fileError('文件', '导入文件不能超过 10 MiB')],
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      total: 0,
      errors: [fileError('文件', '文件不是合法的 JSON')],
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      total: 0,
      errors: [fileError('文件', '导入文件顶层必须是对象')],
    };
  }

  if (parsed.kind !== IMPORT_KIND) {
    errors.push(fileError('kind', `文件类型不支持，kind 必须为 "${IMPORT_KIND}"`));
  }
  if (parsed.version !== IMPORT_VERSION) {
    errors.push(fileError('version', `文件版本不支持，仅支持 version ${IMPORT_VERSION}`));
  }
  if (!Array.isArray(parsed.items)) {
    errors.push(fileError('items', 'items 必须是数组'));
    return { ok: false, total: 0, errors };
  }
  if (parsed.items.length === 0) {
    errors.push(fileError('items', '导入文件至少需要 1 条文案'));
    return { ok: false, total: 0, errors };
  }
  if (parsed.items.length > MAX_IMPORT_ITEMS) {
    errors.push(
      fileError('items', `导入文件最多包含 ${MAX_IMPORT_ITEMS} 条文案（当前 ${parsed.items.length} 条）`),
    );
    return { ok: false, total: parsed.items.length, errors };
  }

  const seen = new Map();
  const items = [];
  parsed.items.forEach((item, index) => {
    const number = index + 1;
    const rawTitle = isRecord(item) && typeof item.title === 'string' ? item.title.trim() : '';
    const title = clipped(rawTitle, MAX_TITLE_LENGTH);
    const { errors: itemErrors, value } = collectEditableFields(item);
    if (itemErrors.length > 0) {
      for (const error of itemErrors) {
        errors.push({ index: number, title, field: error.field, reason: error.reason });
      }
      return;
    }
    const key = titleKey(value.title);
    if (seen.has(key)) {
      errors.push({
        index: number,
        title: value.title,
        field: 'title',
        reason: `文件内存在同名文案（与第 ${seen.get(key)} 条重复）`,
      });
      return;
    }
    seen.set(key, number);
    items.push(value);
  });

  if (errors.length > 0) return { ok: false, total: parsed.items.length, errors };
  return { ok: true, total: items.length, items };
}

export function validateState(value) {
  const corrupt = (reason) => {
    throw new CopyLibraryError(
      'STORAGE_CORRUPT',
      `文案库存储数据格式不正确，已停止读取以避免覆盖：${reason}`,
    );
  };

  if (!isRecord(value)) corrupt('状态必须是对象');
  if (value.schemaVersion !== 1) corrupt('schemaVersion 必须为 1');
  if (!Number.isInteger(value.revision) || value.revision < 0) corrupt('revision 必须是非负整数');
  if (!Array.isArray(value.snippets)) corrupt('snippets 必须是数组');

  const ids = new Set();
  const titles = new Set();
  value.snippets.forEach((snippet, index) => {
    const label = `第 ${index + 1} 条文案`;
    if (!isRecord(snippet)) corrupt(`${label}必须是对象`);
    const { errors, value: normalized } = collectEditableFields(snippet);
    if (errors.length > 0) corrupt(`${label}：${errors[0].reason}`);
    if (typeof snippet.id !== 'string' || !snippet.id.trim()) corrupt(`${label}缺少 id`);
    if (ids.has(snippet.id)) corrupt(`${label}的 id 重复`);
    ids.add(snippet.id);
    if (snippet.title !== normalized.title) corrupt(`${label}的标题不是规范化文本`);
    if (snippet.category !== normalized.category) corrupt(`${label}的分类不是规范化文本`);
    const key = titleKey(normalized.title);
    if (titles.has(key)) corrupt(`${label}的标题重复`);
    titles.add(key);
    for (const field of ['createdAt', 'updatedAt']) {
      if (typeof snippet[field] !== 'string' || Number.isNaN(Date.parse(snippet[field]))) {
        corrupt(`${label}的 ${field} 不是合法时间`);
      }
    }
  });

  return clone(value);
}
