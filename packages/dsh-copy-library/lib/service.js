import { randomUUID } from 'node:crypto';
import {
  CopyLibraryError,
  findTitleConflict,
  normalizeSnippetInput,
  parseImportFile,
  searchSnippets,
  sortSnippets,
  summarizeContent,
} from './library.js';

export class CopyLibraryService {
  constructor({ store, now = () => new Date().toISOString(), newId = () => randomUUID() }) {
    this.store = store;
    this.now = now;
    this.newId = newId;
  }

  snapshotOf(state) {
    return { revision: state.revision, snippets: sortSnippets(state.snippets) };
  }

  getSnapshot() {
    return this.snapshotOf(this.store.snapshot());
  }

  async createSnippet(input) {
    return this.store.transact((state) => {
      const fields = normalizeSnippetInput(input);
      if (findTitleConflict(state.snippets, fields.title)) {
        throw new CopyLibraryError(
          'TITLE_DUPLICATE',
          `已有同名文案“${fields.title}”，请换一个标题`,
          [{ field: 'title', reason: '已有同名文案，请换一个标题' }],
        );
      }
      const timestamp = this.now();
      state.snippets.push({
        id: this.newId(),
        ...fields,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      state.revision += 1;
      return this.snapshotOf(state);
    });
  }

  async updateSnippet(id, input) {
    return this.store.transact((state) => {
      const snippet = state.snippets.find((item) => item.id === id);
      if (!snippet) {
        throw new CopyLibraryError('SNIPPET_NOT_FOUND', '找不到要编辑的文案，可能已被删除');
      }
      const fields = normalizeSnippetInput(input, snippet);
      if (findTitleConflict(state.snippets, fields.title, snippet.id)) {
        throw new CopyLibraryError(
          'TITLE_DUPLICATE',
          `已有同名文案“${fields.title}”，请换一个标题`,
          [{ field: 'title', reason: '已有同名文案，请换一个标题' }],
        );
      }
      Object.assign(snippet, fields, { updatedAt: this.now() });
      state.revision += 1;
      return this.snapshotOf(state);
    });
  }

  async deleteSnippet(id) {
    return this.store.transact((state) => {
      const index = state.snippets.findIndex((item) => item.id === id);
      if (index < 0) {
        throw new CopyLibraryError('SNIPPET_NOT_FOUND', '找不到要删除的文案，可能已被删除');
      }
      state.snippets.splice(index, 1);
      state.revision += 1;
      return this.snapshotOf(state);
    });
  }

  async setPinned(id, pinned) {
    if (typeof pinned !== 'boolean') {
      throw new CopyLibraryError('VALIDATION_ERROR', '置顶状态必须是布尔值', [
        { field: 'pinned', reason: '置顶状态必须是布尔值' },
      ]);
    }
    return this.store.transact((state) => {
      const snippet = state.snippets.find((item) => item.id === id);
      if (!snippet) {
        throw new CopyLibraryError('SNIPPET_NOT_FOUND', '找不到要置顶的文案，可能已被删除');
      }
      if (snippet.pinned === pinned) return this.snapshotOf(state);
      snippet.pinned = pinned;
      snippet.updatedAt = this.now();
      state.revision += 1;
      return this.snapshotOf(state);
    });
  }

  previewImport(raw) {
    const state = this.store.snapshot();
    const parsed = parseImportFile(raw);
    const existingKeys = new Set(state.snippets.map((item) => item.title.toLowerCase()));
    if (!parsed.ok) {
      return {
        valid: false,
        errors: parsed.errors,
        total: parsed.total || 0,
        existingCount: state.snippets.length,
        newCount: 0,
        duplicateCount: 0,
        items: [],
      };
    }
    const items = parsed.items.map((item, index) => ({
      index: index + 1,
      title: item.title,
      category: item.category,
      pinned: item.pinned,
      duplicate: existingKeys.has(item.title.toLowerCase()),
      summary: summarizeContent(item.content, 80),
    }));
    const duplicateCount = items.filter((item) => item.duplicate).length;
    return {
      valid: true,
      errors: [],
      total: parsed.total,
      existingCount: state.snippets.length,
      newCount: items.length - duplicateCount,
      duplicateCount,
      items,
    };
  }

  async importLibrary(raw, mode) {
    if (mode !== 'merge' && mode !== 'replace') {
      throw new CopyLibraryError('INVALID_IMPORT_MODE', '导入方式只能是合并或覆盖');
    }
    return this.store.transact((state) => {
      const parsed = parseImportFile(raw);
      if (!parsed.ok) {
        throw new CopyLibraryError(
          'IMPORT_INVALID',
          '导入文件校验失败，未修改现有文案',
          parsed.errors,
        );
      }
      const timestamp = this.now();
      if (mode === 'replace') {
        state.snippets = parsed.items.map((item) => ({
          id: this.newId(),
          ...item,
          createdAt: timestamp,
          updatedAt: timestamp,
        }));
        state.revision += 1;
        return {
          added: parsed.items.length,
          skipped: 0,
          snapshot: this.snapshotOf(state),
        };
      }

      const existingKeys = new Set(state.snippets.map((item) => item.title.toLowerCase()));
      let added = 0;
      let skipped = 0;
      for (const item of parsed.items) {
        const key = item.title.toLowerCase();
        if (existingKeys.has(key)) {
          skipped += 1;
          continue;
        }
        state.snippets.push({
          id: this.newId(),
          ...item,
          createdAt: timestamp,
          updatedAt: timestamp,
        });
        existingKeys.add(key);
        added += 1;
      }
      if (added > 0) state.revision += 1;
      return { added, skipped, snapshot: this.snapshotOf(state) };
    });
  }
}

export { searchSnippets };
