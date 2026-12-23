import { clone, WorkSummaryError } from './common.js';

export const STORAGE_DESCRIPTOR = {
  name: 'dsh_work_summary',
  version: 1,
  tables: ['state'],
  hasGlobal: false,
  layout: 'single',
};

export function defaultSettings() {
  return {
    storageRoot: '',
    timeZone: 'Asia/Shanghai',
    scheduleEnabled: false,
    scheduleTime: '18:30',
    llmProvider: '',
    llmModel: '',
    dwsPath: '',
  };
}

export function defaultState() {
  return {
    schemaVersion: 1,
    settings: defaultSettings(),
    scheduler: { lastRunDate: '', lastRunAt: '', lastError: '' },
    lastResult: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function validateState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new WorkSummaryError('STORAGE_CORRUPT', '工作纪要本地存储不是合法对象');
  }
  const state = { ...defaultState(), ...raw };
  state.settings = { ...defaultSettings(), ...(raw.settings || {}) };
  state.scheduler = { lastRunDate: '', lastRunAt: '', lastError: '', ...(raw.scheduler || {}) };
  if (typeof state.settings.storageRoot !== 'string') state.settings.storageRoot = '';
  if (typeof state.settings.timeZone !== 'string' || !state.settings.timeZone) state.settings.timeZone = 'Asia/Shanghai';
  if (!/^\d{2}:\d{2}$/.test(String(state.settings.scheduleTime))) state.settings.scheduleTime = '18:30';
  return state;
}

export class WorkSummaryStore {
  constructor(unit, state) {
    this.unit = unit;
    this.state = state;
    this.queue = Promise.resolve();
    this.closed = false;
  }

  snapshot() { return clone(this.state); }

  async save() {
    if (this.closed) throw new WorkSummaryError('STORAGE_UNAVAILABLE', '工作纪要本地存储已关闭，请重新加载插件。');
    try { await this.unit.putRecord('state', 'state', this.state); }
    catch (error) { throw new WorkSummaryError('STORAGE_WRITE_FAILED', `保存工作纪要设置失败：${error?.message || error}`); }
  }

  transact(fn) {
    const run = this.queue.then(async () => {
      const before = clone(this.state);
      try {
        const result = await fn(this.state);
        this.state.updatedAt = new Date().toISOString();
        await this.save();
        return result;
      } catch (error) {
        this.state = before;
        throw error;
      }
    });
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try { await this.unit.close(); } catch {}
  }
}

export async function openWorkSummaryStore(ctx) {
  const storage = typeof ctx.get === 'function' ? ctx.get('storage') : ctx.storage;
  if (!storage?.backend) throw new WorkSummaryError('STORAGE_UNAVAILABLE', 'DSH 的 storage 服务不可用，请确认 dsh-storage-json 已启用。');
  let names = [];
  try { names = typeof storage.backend.names === 'function' ? storage.backend.names() : storage.backend.names || []; }
  catch (error) { throw new WorkSummaryError('STORAGE_UNAVAILABLE', `无法列出 DSH storage 后端：${error?.message || error}`); }
  const ordered = [...(names.includes('json') ? ['json'] : []), ...names.filter((name) => name !== 'json')];
  let lastError = null;
  for (const name of ordered) {
    let unit = null;
    let backend;
    try { backend = storage.backend.get(name); } catch (error) { lastError = error; continue; }
    if (!backend?.kv?.open) continue;
    try {
      try {
        unit = await backend.kv.open(STORAGE_DESCRIPTOR);
      } catch (error) {
        // 上一次激活在拿到句柄后失败时，句柄仍留在 json 后端的 open 表里；
        // 复用这个句柄，避免 "already open" 把插件永久卡死。
        const existing = backend.open && typeof backend.open.get === 'function' ? backend.open.get(STORAGE_DESCRIPTOR.name) : null;
        if (existing && /already open/i.test(String(error?.message || ''))) unit = existing;
        else throw error;
      }
      const loaded = await unit.loadAll();
      const raw = loaded?.tables?.state?.state;
      if (raw === undefined) {
        const state = defaultState();
        await unit.putRecord('state', 'state', state);
        return new WorkSummaryStore(unit, state);
      }
      return new WorkSummaryStore(unit, validateState(raw));
    } catch (error) {
      if (unit) { try { await unit.close(); } catch {} }
      if (error instanceof WorkSummaryError && error.code === 'STORAGE_CORRUPT') throw error;
      lastError = error;
    }
  }
  throw new WorkSummaryError('STORAGE_UNAVAILABLE', `没有可用的 DSH storage KV 后端（尝试了 ${ordered.join(', ') || '无'}）：${lastError?.message || '未找到 kv 能力'}`);
}
