import {
  CopyLibraryError,
  clone,
  defaultState,
  validateState,
} from './library.js';

export const STORAGE_DESCRIPTOR = {
  name: 'dsh_copy_library',
  version: 1,
  tables: ['state'],
  hasGlobal: false,
  layout: 'single',
};

export class CopyLibraryStore {
  constructor(unit, state) {
    this.unit = unit;
    this.state = state;
    this.queue = Promise.resolve();
    this.closed = false;
  }

  snapshot() {
    return clone(this.state);
  }

  async save() {
    if (this.closed) {
      throw new CopyLibraryError('STORAGE_UNAVAILABLE', '文案库本地存储已关闭，请重新加载插件。');
    }
    try {
      await this.unit.putRecord('state', 'state', this.state);
    } catch (error) {
      throw new CopyLibraryError(
        'STORAGE_WRITE_FAILED',
        `保存文案库失败：${error?.message || String(error)}`,
      );
    }
  }

  /**
   * 串行执行所有写操作；回调抛错或保存失败时恢复内存状态。
   * @template T
   * @param {(state: object) => Promise<T>|T} fn
   * @returns {Promise<T>}
   */
  transact(fn) {
    const run = this.queue.then(async () => {
      const before = clone(this.state);
      try {
        const result = await fn(this.state);
        await this.save();
        return result;
      } catch (error) {
        this.state = before;
        throw error;
      }
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async close() {
    if (this.closed) return;
    this.closed = true;
    try {
      await this.unit.close();
    } catch {
      // 插件卸载时忽略底层存储关闭失败。
    }
  }
}

export async function openCopyLibraryStore(ctx) {
  const storage = typeof ctx.get === 'function' ? ctx.get('storage') : ctx.storage;
  if (!storage?.backend) {
    throw new CopyLibraryError(
      'STORAGE_UNAVAILABLE',
      'DSH 的 storage 服务不可用。请在 DSH 配置中启用 storage 后端（默认是 dsh-storage-json）后重试。',
    );
  }

  let names = [];
  try {
    names = typeof storage.backend.names === 'function'
      ? storage.backend.names()
      : storage.backend.names || [];
  } catch (error) {
    throw new CopyLibraryError(
      'STORAGE_UNAVAILABLE',
      `无法列出 DSH storage 后端：${error?.message || String(error)}`,
    );
  }

  const ordered = [...(names.includes('json') ? ['json'] : []), ...names.filter((name) => name !== 'json')];
  let lastError = null;
  for (const name of ordered) {
    let unit = null;
    let backend;
    try {
      backend = storage.backend.get(name);
    } catch (error) {
      lastError = error;
      continue;
    }
    if (!backend?.kv?.open) continue;
    try {
      unit = await backend.kv.open(STORAGE_DESCRIPTOR);
      const loaded = await unit.loadAll();
      const raw = loaded?.tables?.state?.state;
      if (raw === undefined) {
        const state = defaultState();
        await unit.putRecord('state', 'state', state);
        return new CopyLibraryStore(unit, state);
      }
      const state = validateState(raw);
      return new CopyLibraryStore(unit, state);
    } catch (error) {
      if (unit) {
        try {
          await unit.close();
        } catch {
          // 继续报告原始错误。
        }
      }
      if (error instanceof CopyLibraryError && error.code === 'STORAGE_CORRUPT') throw error;
      lastError = error;
    }
  }

  throw new CopyLibraryError(
    'STORAGE_UNAVAILABLE',
    `没有可用的 DSH storage KV 后端（尝试了 ${ordered.join(', ') || '无'}）：${lastError?.message || '未找到 kv 能力'}`,
  );
}
