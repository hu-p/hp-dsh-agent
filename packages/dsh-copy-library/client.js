window.__ModuleLoader__.load({
  id: '@sanqianyu/dsh-copy-library',
  factory(require) {
    const React = require('react')
    const { useEffect, useLayoutEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const API_BASE = '/dsh-copy-library/api'
    const API_HEADER = 'x-dsh-copy-library-request'
    const MAX_TITLE = 80
    const MAX_CONTENT = 20000
    const MAX_CATEGORY = 30
    const MAX_FILE_BYTES = 10 * 1024 * 1024
    const ALL = 'all'
    const UNCATEGORIZED = '__uncategorized__'
    const STYLE_ID = 'dsh-copy-library-style'
    const LOCALE = (typeof navigator !== 'undefined' && typeof navigator.language === 'string' && !/^zh/i.test(navigator.language)) ? 'en' : 'zh'

    const MESSAGES = {
      appTitle: ['文案库', 'Snippet Library'],
      sidebarLabel: ['文案库', 'Snippets'],
      eyebrow: ['COPY LIBRARY', 'COPY LIBRARY'],
      tagline: ['常用表达收进一处，在输入框里随时调用。', 'Keep reusable phrases in one place and insert them from the composer.'],
      countUnit: ['条文案', 'snippets'],
      summaryAll: ['共 {total} 条文案', '{total} snippets'],
      summaryFiltered: ['显示 {shown} 条，共 {total} 条', 'Showing {shown} of {total}'],
      searchPlaceholder: ['搜索标题、正文或分类…', 'Search title, content, or category…'],
      searchLabel: ['搜索文案', 'Search snippets'],
      clearSearch: ['清除搜索', 'Clear search'],
      categoryLabel: ['分类筛选', 'Filter by category'],
      categoryAll: ['全部分类', 'All categories'],
      categoryUncategorized: ['未分类', 'Uncategorized'],
      import: ['导入', 'Import'],
      export: ['导出', 'Export'],
      addSnippet: ['新增文案', 'New snippet'],
      retry: ['重试', 'Retry'],
      close: ['关闭', 'Close'],
      loadingLibrary: ['正在加载文案库…', 'Loading snippet library…'],
      loadErrorTitle: ['无法加载文案库', 'Could not load the snippet library'],
      loadErrorHint: ['请确认插件服务正在运行，然后重试。', 'Make sure the plugin service is running, then try again.'],
      loadErrorInline: ['文案库刷新失败：{message}', 'Could not refresh the library: {message}'],
      emptyTitle: ['还没有文案', 'No snippets yet'],
      emptyHint: ['录入第一条常用文案，之后在输入框或斜杠菜单里随时调用。', 'Add your first reusable phrase, then insert it from the composer or the slash menu.'],
      emptyAdd: ['新增第一条文案', 'Add your first snippet'],
      noMatchTitle: ['没有找到匹配文案', 'No matching snippets'],
      noMatchHint: ['换一个关键词，或清除当前筛选条件。', 'Try another keyword or clear the current filters.'],
      clearFilters: ['清除筛选', 'Clear filters'],
      pin: ['置顶', 'Pin'],
      unpin: ['取消置顶', 'Unpin'],
      pinnedBadge: ['置顶', 'Pinned'],
      edit: ['编辑', 'Edit'],
      delete: ['删除', 'Delete'],
      updatedAt: ['更新于 {time}', 'Updated {time}'],
      charCountInline: ['{n} 字符', '{n} characters'],
      actionsLabel: ['文案操作', 'Snippet actions'],
      actionFailed: ['操作失败：{message}', 'Action failed: {message}'],
      savedCreated: ['已新增文案「{title}」', 'Added “{title}”'],
      savedUpdated: ['已保存「{title}」', 'Saved “{title}”'],
      deletedNotice: ['已删除文案「{title}」', 'Deleted “{title}”'],
      pinnedNotice: ['已置顶「{title}」', 'Pinned “{title}”'],
      unpinnedNotice: ['已取消置顶「{title}」', 'Unpinned “{title}”'],
      deleteConfirmTitle: ['删除这条文案？', 'Delete this snippet?'],
      deleteConfirmMessage: ['将永久删除「{title}」。删除后，输入框快捷入口和斜杠候选都不再显示它。', 'This permanently deletes “{title}”. It will disappear from the picker and slash suggestions.'],
      deleteWorking: ['删除中…', 'Deleting…'],
      deleteFailed: ['删除失败：{message}', 'Could not delete: {message}'],
      discardTitle: ['放弃未保存的修改？', 'Discard unsaved changes?'],
      discardMessage: ['当前填写的内容还没有保存。', 'Your edits have not been saved.'],
      discardConfirm: ['放弃修改', 'Discard'],
      keepEditing: ['继续编辑', 'Keep editing'],
      editorCreateTitle: ['新增文案', 'New snippet'],
      editorEditTitle: ['编辑文案', 'Edit snippet'],
      editorSubtitle: ['标题用于查找，正文就是插入到输入框的内容。', 'The title helps you find it; the content is what gets inserted.'],
      fieldTitle: ['标题', 'Title'],
      titlePlaceholder: ['给这条文案起个容易找到的标题', 'A short, findable title'],
      fieldCategory: ['分类', 'Category'],
      categoryPlaceholder: ['如：客服、邮件、周报（可选）', 'e.g. Support, Email, Weekly (optional)'],
      categoryHint: ['可从已有分类中选择，或直接输入新分类。', 'Pick an existing category or type a new one.'],
      fieldContent: ['正文', 'Content'],
      contentPlaceholder: ['输入要复用的完整文案…', 'Write the full reusable text…'],
      pinLabel: ['置顶显示', 'Pin to top'],
      pinHint: ['置顶文案会排在列表和候选的前面。', 'Pinned snippets appear first in the library and suggestions.'],
      cancel: ['取消', 'Cancel'],
      saveCreate: ['新增文案', 'Add snippet'],
      saveEdit: ['保存修改', 'Save changes'],
      saving: ['保存中…', 'Saving…'],
      errTitleRequired: ['请填写标题', 'Title is required'],
      errTitleTooLong: ['标题不能超过 80 个字符', 'Title must be 80 characters or fewer'],
      errTitleDuplicate: ['已有同名文案，请换一个标题', 'A snippet with this title already exists'],
      errContentRequired: ['请填写正文', 'Content is required'],
      errContentTooLong: ['正文不能超过 20000 个字符', 'Content must be 20,000 characters or fewer'],
      errCategoryTooLong: ['分类不能超过 30 个字符', 'Category must be 30 characters or fewer'],
      saveFailed: ['保存失败：{message}', 'Could not save: {message}'],
      importTitle: ['导入文案', 'Import snippets'],
      importSubtitle: ['支持本插件导出的 JSON 文件，导入前会先校验。', 'Use a JSON file exported by this plugin. It is validated before import.'],
      chooseAnotherFile: ['重新选择文件', 'Choose another file'],
      importValidating: ['正在校验导入文件…', 'Validating import file…'],
      importPreviewFailed: ['无法预览导入文件：{message}', 'Could not preview the import file: {message}'],
      importInvalid: ['文件校验失败，现有文案未改动。', 'The file is invalid. Your library was not changed.'],
      importItemLabel: ['条目 #{index}', 'Item #{index}'],
      importFileLabel: ['文件', 'File'],
      importFieldLabel: ['字段：{field}', 'Field: {field}'],
      importUnknownReason: ['未知原因', 'Unknown reason'],
      importValidSummary: ['校验通过 · 共 {total} 条', 'Valid · {total} items'],
      importCounts: ['新增 {newCount} 条，同名跳过 {duplicateCount} 条；现有 {existingCount} 条。', '{newCount} new, {duplicateCount} duplicates skipped; {existingCount} currently in the library.'],
      importModeTitle: ['导入方式', 'Import mode'],
      importModeMerge: ['合并', 'Merge'],
      importModeMergeDesc: ['只新增不同名文案，保留现有文案；同名条目会跳过。', 'Add only new titles and keep existing snippets; duplicates are skipped.'],
      importModeReplace: ['覆盖', 'Replace'],
      importModeReplaceDesc: ['用文件中的文案替换全部现有文案。', 'Replace the entire library with the snippets in this file.'],
      importStartMerge: ['导入新文案', 'Import snippets'],
      importStartReplace: ['覆盖现有文案', 'Replace library'],
      importWorking: ['正在导入…', 'Importing…'],
      importFailed: ['导入失败：{message}', 'Import failed: {message}'],
      importSuccessMerge: ['已新增 {added} 条，跳过同名 {skipped} 条', 'Added {added}, skipped {skipped} duplicate titles'],
      importSuccessMergeNone: ['没有新增文案，跳过同名 {skipped} 条', 'No new snippets; skipped {skipped} duplicate titles'],
      importSuccessReplace: ['已用 {total} 条文案替换现有文案', 'Replaced the library with {total} snippets'],
      importDuplicate: ['同名跳过', 'Duplicate'],
      importNew: ['新增', 'New'],
      importMore: ['还有 {count} 条未展示', '{count} more not shown'],
      importPreviewListLabel: ['导入预览', 'Import preview'],
      replaceConfirmTitle: ['确认覆盖现有文案？', 'Replace the current library?'],
      replaceConfirmMessage: ['当前 {current} 条文案将被替换为文件中的 {total} 条。此操作无法撤销，建议先导出备份。', 'This replaces the current {current} snippets with {total} from the file. This cannot be undone; export a backup first.'],
      replaceConfirmAction: ['确认覆盖', 'Replace library'],
      replaceConfirmBack: ['返回检查', 'Back'],
      exportFirst: ['先导出当前文案', 'Export current library'],
      exporting: ['正在导出…', 'Exporting…'],
      exportDone: ['已生成导出文件', 'Export file is ready'],
      exportFailed: ['导出失败：{message}', 'Could not export: {message}'],
      exportEmpty: ['还没有可导出的文案', 'There is nothing to export yet'],
      fileTooLarge: ['文件超过 10 MiB，请缩小后重试', 'The file exceeds 10 MiB. Reduce it and try again.'],
      fileReadFailed: ['无法读取文件：{message}', 'Could not read the file: {message}'],
      networkError: ['无法连接文案库服务，请确认插件已启用后重试', 'Could not reach the snippet library service. Make sure the plugin is enabled and try again.'],
      unknownError: ['未知错误', 'Unknown error'],
      requestFailed: ['请求失败（HTTP {status}）', 'Request failed (HTTP {status})'],
      pickerTitle: ['插入文案', 'Insert snippet'],
      pickerSearchPlaceholder: ['搜索文案，或按标题查找…', 'Search snippets or titles…'],
      pickerManage: ['管理文案库', 'Manage library'],
      pickerLoading: ['正在加载文案…', 'Loading snippets…'],
      pickerLoadError: ['无法加载文案：{message}', 'Could not load snippets: {message}'],
      pickerEmptyTitle: ['还没有文案', 'No snippets yet'],
      pickerEmptyHint: ['去文案库录入几条常用文案，之后可在这里一键插入。', 'Add a few reusable snippets in the library, then insert them here in one click.'],
      pickerGoManage: ['去文案库添加', 'Open the library'],
      pickerNoMatch: ['没有找到匹配文案', 'No matching snippets'],
      pickerNoMatchHint: ['换一个关键词，或清除当前筛选。', 'Try another keyword or clear the filters.'],
      pickerClear: ['清除筛选', 'Clear filters'],
      pickerInsertError: ['输入框内容已变化，未插入文案。请关闭后重试。', 'The draft changed before insertion. Close and try again.'],
      pickerInsertFailed: ['无法插入文案，请重试。', 'Could not insert the snippet. Please try again.'],
      pickerNoActions: ['当前输入框暂不可用。', 'The composer is not ready.'],
      pickerCaptureFailed: ['无法读取输入框光标位置，请重试。', 'Could not read the insertion point. Try again.'],
      pickerHintsNav: ['↑↓ 选择', '↑↓ navigate'],
      pickerHintsEnter: ['Enter 插入', 'Enter insert'],
      pickerHintsEsc: ['Esc 关闭', 'Esc close'],
      pickerResults: ['{n} 条结果', '{n} results'],
      pickerTotal: ['共 {n} 条', '{n} snippets'],
      copyButton: ['文案', 'Snippets'],
      copyButtonTitle: ['从文案库插入', 'Insert from snippet library'],
      copyButtonAria: ['打开文案库选择面板', 'Open the snippet picker'],
      slashPinned: ['置顶', 'Pinned'],
      slashSection: ['文案', 'Snippets'],
    }

    function t(key, vars) {
      const entry = MESSAGES[key]
      let text = entry ? entry[LOCALE === 'en' ? 1 : 0] : key
      if (vars) {
        text = text.replace(/\{(\w+)\}/g, (match, name) => (
          Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
        ))
      }
      return text
    }

    function pad2(value) { return String(value).padStart(2, '0') }
    function charLength(value) { return Array.from(String(value == null ? '' : value)).length }
    function truncateText(value, max) {
      const chars = Array.from(String(value == null ? '' : value))
      if (chars.length <= max) return chars.join('')
      return chars.slice(0, Math.max(0, max - 1)).join('') + '…'
    }
    function summarizeContent(value, max) {
      const flat = String(value == null ? '' : value).replace(/\s+/g, ' ').trim()
      return truncateText(flat, max == null ? 120 : max)
    }
    function titleKey(value) { return String(value == null ? '' : value).trim().toLowerCase() }
    function asDate(value) {
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? null : date
    }
    function formatShortTime(value) {
      const date = asDate(value)
      if (!date) return '—'
      return pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes())
    }
    function formatFullTime(value) {
      const date = asDate(value)
      if (!date) return '—'
      return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) + ' ' +
        pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds())
    }

    function sortSnippets(snippets) {
      return snippets.slice().sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
        const updated = String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
        if (updated !== 0) return updated
        const created = String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
        if (created !== 0) return created
        return String(a.title || '').localeCompare(String(b.title || ''), 'zh-Hans-CN')
      })
    }

    function searchSnippets(snippets, query) {
      const base = sortSnippets(snippets)
      const tokens = String(query == null ? '' : query).trim().toLowerCase().split(/\s+/).filter(Boolean)
      if (tokens.length === 0) return base
      const matches = []
      base.forEach((snippet, baseIndex) => {
        const title = String(snippet.title || '').toLowerCase()
        const category = String(snippet.category || '').toLowerCase()
        const content = String(snippet.content || '').toLowerCase()
        const matched = tokens.every((token) => title.includes(token) || category.includes(token) || content.includes(token))
        if (!matched) return
        const titleHits = tokens.filter((token) => title.includes(token)).length
        matches.push({ snippet, titleHits, baseIndex })
      })
      matches.sort((a, b) => (
        Number(Boolean(b.snippet.pinned)) - Number(Boolean(a.snippet.pinned)) ||
        b.titleHits - a.titleHits ||
        a.baseIndex - b.baseIndex
      ))
      return matches.map((match) => match.snippet)
    }

    function categoryOptionValue(name) { return 'c:' + encodeURIComponent(name) }
    function categoryOptions(snippets) {
      const names = []
      const seen = new Set()
      snippets.forEach((snippet) => {
        const name = String(snippet.category || '').trim()
        if (!name || seen.has(name)) return
        seen.add(name)
        names.push(name)
      })
      names.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
      const options = [{ value: ALL, label: t('categoryAll') }]
      names.forEach((name) => options.push({ value: categoryOptionValue(name), label: name }))
      if (snippets.some((snippet) => !String(snippet.category || '').trim())) {
        options.push({ value: UNCATEGORIZED, label: t('categoryUncategorized') })
      }
      return options
    }
    function filterByCategory(snippets, category) {
      if (category === ALL) return snippets
      if (category === UNCATEGORIZED) return snippets.filter((snippet) => !String(snippet.category || '').trim())
      if (typeof category === 'string' && category.startsWith('c:')) {
        let name = ''
        try { name = decodeURIComponent(category.slice(2)) } catch { name = '' }
        return snippets.filter((snippet) => String(snippet.category || '').trim() === name)
      }
      return snippets
    }
    function filterSnippets(snippets, query, category) {
      return filterByCategory(searchSnippets(snippets, query), category)
    }

    function errorText(error) {
      if (!error) return t('unknownError')
      return error.message || t('unknownError')
    }

    async function callApi(action, payload) {
      let response
      try {
        response = await fetch(API_BASE + '/' + action, {
          method: 'POST',
          headers: { 'content-type': 'application/json', [API_HEADER]: '1' },
          body: JSON.stringify(payload == null ? {} : payload),
        })
      } catch {
        const error = new Error(t('networkError'))
        error.code = 'NETWORK_ERROR'
        throw error
      }
      let body = null
      try { body = await response.json() } catch { body = null }
      if (!response.ok || !body || body.ok !== true) {
        const apiError = body && body.error && typeof body.error === 'object' ? body.error : {}
        const error = new Error(apiError.message || t('requestFailed', { status: response.status }))
        error.code = apiError.code || 'HTTP_ERROR'
        if (apiError.details !== undefined) error.details = apiError.details
        throw error
      }
      return body.data
    }

    async function readFileText(file) {
      if (!file) throw new Error(t('fileReadFailed', { message: t('unknownError') }))
      if (file.size > MAX_FILE_BYTES) {
        const error = new Error(t('fileTooLarge'))
        error.code = 'FILE_TOO_LARGE'
        throw error
      }
      try {
        return await file.text()
      } catch (cause) {
        throw new Error(t('fileReadFailed', { message: cause && cause.message ? cause.message : t('unknownError') }))
      }
    }

    function exportFileName(now) {
      const d = now || new Date()
      return '文案库-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
        pad2(d.getHours()) + pad2(d.getMinutes()) + '.json'
    }

    function downloadSnapshot(snapshot) {
      const items = (snapshot.snippets || []).map((snippet) => ({
        title: snippet.title,
        content: snippet.content,
        category: snippet.category || '',
        pinned: Boolean(snippet.pinned),
      }))
      const payload = {
        kind: 'dsh-copy-library',
        version: 1,
        exportedAt: new Date().toISOString(),
        items,
      }
      const blob = new Blob([JSON.stringify(payload, null, 2) + '\n'], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      const filename = exportFileName(new Date())
      anchor.href = url
      anchor.download = filename
      anchor.style.display = 'none'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => { try { URL.revokeObjectURL(url) } catch { /* noop */ } }, 1000)
      return filename
    }

    function createStore() {
      let state = { status: 'idle', data: null, error: null }
      let loadPromise = null
      const listeners = new Set()

      function emit() {
        listeners.forEach((listener) => {
          try { listener() } catch { /* 单个订阅者异常不应影响其他订阅者 */ }
        })
      }
      function setState(next) {
        state = next
        emit()
      }
      function applySnapshot(snapshot) {
        if (!snapshot || !Array.isArray(snapshot.snippets)) return state.data
        const incomingRevision = Number(snapshot.revision || 0)
        const currentRevision = state.data ? Number(state.data.revision || 0) : -1
        if (state.data && incomingRevision < currentRevision) return state.data
        state = { status: 'ready', data: snapshot, error: null }
        emit()
        return snapshot
      }
      function load(force) {
        if (!force && state.status === 'ready' && state.data) return Promise.resolve(state.data)
        if (loadPromise) return loadPromise
        if (!state.data) setState({ status: 'loading', data: null, error: null })
        else if (force) setState({ status: 'ready', data: state.data, error: null })
        loadPromise = callApi('snapshot', {}).then((data) => {
          const currentRevision = state.data ? Number(state.data.revision || 0) : -1
          if (!state.data || Number(data.revision || 0) >= currentRevision) {
            state = { status: 'ready', data, error: null }
          } else {
            state = { status: 'ready', data: state.data, error: null }
          }
          emit()
          return state.data
        }).catch((error) => {
          state = {
            status: state.data ? 'ready' : 'error',
            data: state.data,
            error: errorText(error),
          }
          emit()
          throw error
        }).finally(() => { loadPromise = null })
        return loadPromise
      }

      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        getState() { return state },
        ensureLoaded() { return load(false) },
        reload() { return load(true) },
        applySnapshot,
      }
    }

    const store = createStore()

    function useLibraryStore() {
      const [state, setState] = useState(() => store.getState())
      useEffect(() => {
        setState(store.getState())
        return store.subscribe(() => setState(store.getState()))
      }, [])
      return state
    }

    function Icon({ name, size = 16, className, filled = false }) {
      const props = {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: filled ? 'currentColor' : 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        className: className || undefined,
      }
      let children = null
      if (name === 'library') children = [
        h('path', { key: 'a', d: 'M5 4.5h10.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3v-12Z' }),
        h('path', { key: 'b', d: 'M8 8.5h6.5M8 12h4.5' }),
        h('path', { key: 'c', d: 'M5 16.5a2.2 2.2 0 0 1 2.2-2.2H18.5' }),
      ]
      else if (name === 'search') children = [
        h('circle', { key: 'a', cx: 11, cy: 11, r: 6.5 }),
        h('path', { key: 'b', d: 'm16 16 4.5 4.5' }),
      ]
      else if (name === 'plus') children = [
        h('path', { key: 'a', d: 'M12 5v14M5 12h14' }),
      ]
      else if (name === 'upload') children = [
        h('path', { key: 'a', d: 'M12 15V4' }),
        h('path', { key: 'b', d: 'm7.5 8.5 4.5-4.5 4.5 4.5' }),
        h('path', { key: 'c', d: 'M4.5 15v3a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-3' }),
      ]
      else if (name === 'download') children = [
        h('path', { key: 'a', d: 'M12 4v11' }),
        h('path', { key: 'b', d: 'm7.5 10.5 4.5 4.5 4.5-4.5' }),
        h('path', { key: 'c', d: 'M4.5 20h15' }),
      ]
      else if (name === 'star') children = [
        h('path', { key: 'a', d: 'm12 3 2.75 5.57 6.15.9-4.45 4.33 1.05 6.12L12 17.03l-5.5 2.89 1.05-6.12L3.1 9.47l6.15-.9L12 3Z' }),
      ]
      else if (name === 'edit') children = [
        h('path', { key: 'a', d: 'M12 20h9' }),
        h('path', { key: 'b', d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z' }),
      ]
      else if (name === 'trash') children = [
        h('path', { key: 'a', d: 'M3.5 6h17M18.5 6l-.9 14a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8L5.5 6' }),
        h('path', { key: 'b', d: 'M10 11v5.5M14 11v5.5M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }),
      ]
      else if (name === 'x') children = [
        h('path', { key: 'a', d: 'M18 6 6 18M6 6l12 12' }),
      ]
      else if (name === 'chevron') children = [
        h('path', { key: 'a', d: 'm6 9 6 6 6-6' }),
      ]
      else if (name === 'alert') children = [
        h('circle', { key: 'a', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'b', d: 'M12 7.5v5.5M12 16.5h.01' }),
      ]
      else if (name === 'check') children = [
        h('path', { key: 'a', d: 'm5 12.5 4.5 4.5L19 7.5' }),
      ]
      else if (name === 'info') children = [
        h('circle', { key: 'a', cx: 12, cy: 12, r: 9 }),
        h('path', { key: 'b', d: 'M12 11v5M12 7.5h.01' }),
      ]
      else if (name === 'enter') children = [
        h('path', { key: 'a', d: 'M20 5v7a4 4 0 0 1-4 4H5' }),
        h('path', { key: 'b', d: 'm9 12-4 4 4 4' }),
      ]
      return h('svg', props, children)
    }

    const CSS = `
.cl-page, dialog.cl-modal, .cl-input-btn {
  --cl-accent: var(--dsw-alias-state-business-primary, #2563eb);
  --cl-accent-soft: color-mix(in srgb, var(--cl-accent) 12%, transparent);
  --cl-danger: var(--dsw-alias-state-error-primary, #dc2626);
  --cl-success: var(--dsw-alias-state-success-primary, #15803d);
  --cl-warn: var(--dsw-alias-state-warn-primary, #b45309);
  --cl-line: var(--dsw-alias-border-l2, color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 13%, transparent));
  --cl-line-strong: var(--dsw-alias-border-l3, color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 22%, transparent));
  --cl-soft: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 4%, transparent);
  --cl-soft-strong: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 8%, transparent);
  --cl-panel: var(--dsw-alias-bg-layer-1, var(--dsw-alias-bg-base, #fff));
  --cl-muted: var(--dsw-alias-label-secondary, #6b7280);
  --cl-faint: var(--dsw-alias-label-tertiary, #8a9099);
  --cl-shadow: 0 24px 64px rgba(15, 23, 42, .24);
}
.cl-page { width: 100%; height: 100%; min-width: 0; box-sizing: border-box; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; padding: 24px 28px 48px; container-type: inline-size; color: var(--dsw-alias-label-primary, #1f2329); background: var(--dsw-alias-bg-base, transparent); font-size: 14px; line-height: 1.55; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 20%, transparent) transparent; }
.cl-page *, .cl-page *::before, .cl-page *::after, dialog.cl-modal *, dialog.cl-modal *::before, dialog.cl-modal *::after { box-sizing: border-box; }
.cl-page::-webkit-scrollbar, .cl-dialog-body::-webkit-scrollbar, .cl-picker-body::-webkit-scrollbar { width: 8px; }
.cl-page::-webkit-scrollbar-thumb, .cl-dialog-body::-webkit-scrollbar-thumb, .cl-picker-body::-webkit-scrollbar-thumb { background: color-mix(in srgb, currentColor 18%, transparent); border-radius: 999px; }
.cl-shell { width: 100%; max-width: 1060px; margin: 0 auto; }
.cl-hero { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 13px; padding-bottom: 18px; border-bottom: 1px solid var(--cl-line); }
.cl-hero-mark { width: 42px; height: 42px; flex: none; border-radius: 12px; display: grid; place-items: center; color: var(--cl-accent); background: var(--cl-accent-soft); }
.cl-hero-copy { flex: 1 1 240px; min-width: 0; }
.cl-eyebrow { margin-bottom: 3px; font-size: 10.5px; line-height: 1.4; letter-spacing: .12em; font-weight: 600; color: var(--cl-faint); }
.cl-hero h1 { margin: 0; font-size: 24px; line-height: 1.25; font-weight: 650; letter-spacing: -.02em; }
.cl-hero p { margin: 5px 0 0; max-width: 640px; color: var(--cl-muted); font-size: 13px; }
.cl-hero-count { flex: none; align-self: center; display: inline-flex; align-items: baseline; gap: 4px; padding: 5px 12px; border: 1px solid var(--cl-line); border-radius: 999px; background: var(--cl-soft); color: var(--cl-muted); font-size: 12px; white-space: nowrap; }
.cl-hero-count strong { font-size: 16px; line-height: 1.2; font-weight: 650; color: var(--dsw-alias-label-primary, #1f2329); font-variant-numeric: tabular-nums; }
.cl-notice { display: flex; align-items: flex-start; gap: 8px; margin-top: 12px; padding: 10px 12px; border: 1px solid transparent; border-radius: 10px; font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
.cl-notice--ok { color: var(--dsw-alias-state-success-primary, #15803d); background: color-mix(in srgb, var(--cl-success) 9%, transparent); border-color: color-mix(in srgb, var(--cl-success) 24%, transparent); }
.cl-notice--error { color: var(--dsw-alias-state-error-primary, #b91c1c); background: color-mix(in srgb, var(--cl-danger) 8%, transparent); border-color: color-mix(in srgb, var(--cl-danger) 24%, transparent); }
.cl-notice-mark { flex: none; display: inline-flex; margin-top: 2px; }
.cl-notice-text { flex: 1; min-width: 0; }
.cl-notice-action { flex: none; align-self: center; }
.cl-notice-close { flex: none; }
.cl-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; margin-top: 16px; }
.cl-search { position: relative; flex: 1 1 250px; min-width: 180px; display: flex; align-items: center; }
.cl-search-icon { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); display: inline-flex; color: var(--cl-faint); pointer-events: none; }
.cl-search-input { width: 100%; height: 38px; padding: 0 34px 0 35px; border: 1px solid var(--cl-line-strong); border-radius: 10px; background: var(--dsw-alias-bg-layer-1, transparent); color: inherit; font: inherit; font-size: 13px; outline: none; transition: border-color .15s, box-shadow .15s; }
.cl-search-input::placeholder { color: var(--cl-faint); }
.cl-search-input:focus { border-color: var(--cl-accent); box-shadow: 0 0 0 3px var(--cl-accent-soft); }
.cl-search-clear { position: absolute; right: 6px; top: 50%; transform: translateY(-50%); width: 26px; height: 26px; display: grid; place-items: center; border: 0; border-radius: 7px; background: transparent; color: var(--cl-faint); cursor: pointer; }
.cl-search-clear:hover { color: var(--dsw-alias-label-primary, #1f2329); background: var(--cl-soft-strong); }
.cl-select { position: relative; flex: 0 1 170px; min-width: 116px; display: flex; align-items: center; }
.cl-select select { appearance: none; -webkit-appearance: none; width: 100%; height: 38px; padding: 0 30px 0 11px; border: 1px solid var(--cl-line-strong); border-radius: 10px; background: var(--dsw-alias-bg-layer-1, transparent); color: inherit; font: inherit; font-size: 13px; cursor: pointer; outline: none; }
.cl-select select:focus-visible { border-color: var(--cl-accent); box-shadow: 0 0 0 3px var(--cl-accent-soft); }
.cl-select-chevron { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); display: inline-flex; color: var(--cl-faint); pointer-events: none; }
.cl-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-left: auto; }
.cl-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 36px; padding: 0 12px; border: 1px solid var(--cl-line-strong); border-radius: 9px; background: var(--dsw-alias-bg-layer-1, transparent); color: inherit; font: inherit; font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; transition: background .15s, border-color .15s, color .15s, opacity .15s; }
.cl-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, var(--cl-soft)); }
.cl-btn:focus-visible, .cl-search-clear:focus-visible, .cl-icon-btn:focus-visible, .cl-input-btn:focus-visible { outline: 2px solid var(--cl-accent); outline-offset: 2px; }
.cl-btn:disabled { opacity: .48; cursor: not-allowed; }
.cl-btn--primary { color: #fff; background: var(--cl-accent); border-color: var(--cl-accent); }
.cl-btn--primary:hover:not(:disabled) { background: color-mix(in srgb, var(--cl-accent) 86%, #000); }
.cl-btn--danger { color: var(--cl-danger); border-color: color-mix(in srgb, var(--cl-danger) 35%, transparent); }
.cl-btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--cl-danger) 8%, transparent); }
.cl-btn--danger-solid { color: #fff; background: var(--cl-danger); border-color: var(--cl-danger); }
.cl-btn--danger-solid:hover:not(:disabled) { background: color-mix(in srgb, var(--cl-danger) 86%, #000); }
.cl-btn--ghost { border-color: transparent; background: transparent; }
.cl-btn--sm { height: 30px; padding: 0 9px; border-radius: 7px; font-size: 12px; }
.cl-btn--icon { width: 32px; height: 32px; padding: 0; }
.cl-icon-btn { display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 8px; background: transparent; color: var(--cl-muted); cursor: pointer; flex: none; }
.cl-icon-btn:hover:not(:disabled) { background: var(--cl-soft-strong); color: var(--dsw-alias-label-primary, #1f2329); }
.cl-icon-btn:disabled { opacity: .4; cursor: not-allowed; }
.cl-resultbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; margin: 14px 2px 9px; color: var(--cl-faint); font-size: 12px; }
.cl-link-btn { padding: 0; border: 0; background: transparent; color: var(--cl-accent); font: inherit; font-size: 12px; cursor: pointer; }
.cl-link-btn:hover { text-decoration: underline; }
.cl-link-btn:focus-visible { outline: 2px solid var(--cl-accent); outline-offset: 2px; border-radius: 3px; }
.cl-list { border: 1px solid var(--cl-line); border-radius: 14px; background: var(--dsw-alias-bg-layer-1, transparent); overflow: hidden; }
.cl-item { display: flex; align-items: flex-start; gap: 18px; padding: 15px 18px; }
.cl-item + .cl-item { border-top: 1px solid var(--cl-line); }
.cl-item:hover { background: var(--dsw-alias-interactive-bg-hover, var(--cl-soft)); }
.cl-item-main { flex: 1; min-width: 0; }
.cl-item-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-bottom: 3px; }
.cl-item-title { margin: 0; font-size: 15px; line-height: 1.45; font-weight: 600; overflow-wrap: anywhere; }
.cl-badge { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; padding: 3px 7px; border: 1px solid var(--cl-line); border-radius: 999px; color: var(--cl-muted); background: var(--cl-soft); font-size: 11px; line-height: 1.3; overflow-wrap: anywhere; }
.cl-badge--pin { color: var(--cl-accent); background: var(--cl-accent-soft); border-color: transparent; }
.cl-badge--warn { color: var(--cl-warn); background: color-mix(in srgb, var(--cl-warn) 10%, transparent); border-color: transparent; }
.cl-badge--ok { color: var(--cl-success); background: color-mix(in srgb, var(--cl-success) 10%, transparent); border-color: transparent; }
.cl-item-excerpt { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 3px 0 8px; color: var(--cl-muted); font-size: 13px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.cl-item-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; color: var(--cl-faint); font-size: 11.5px; }
.cl-item-actions { flex: none; display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 3px; }
.cl-action-delete:hover:not(:disabled) { color: var(--cl-danger); background: color-mix(in srgb, var(--cl-danger) 8%, transparent); }
.cl-empty { display: flex; flex-direction: column; align-items: center; padding: 52px 22px 56px; border: 1px dashed var(--cl-line-strong); border-radius: 14px; background: var(--dsw-alias-bg-layer-1, transparent); text-align: center; }
.cl-empty-mark { width: 52px; height: 52px; display: grid; place-items: center; margin-bottom: 13px; border-radius: 16px; color: var(--cl-accent); background: var(--cl-accent-soft); }
.cl-empty h2 { margin: 0 0 6px; font-size: 17px; font-weight: 600; line-height: 1.4; }
.cl-empty p { margin: 0 0 16px; max-width: 440px; color: var(--cl-muted); font-size: 13px; }
.cl-empty-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.cl-state { display: flex; flex-direction: column; align-items: center; gap: 9px; padding: 48px 20px; text-align: center; }
.cl-state h2 { margin: 0; font-size: 16px; font-weight: 600; }
.cl-state p { margin: 0; max-width: 440px; color: var(--cl-muted); font-size: 13px; }
.cl-state .cl-btn { margin-top: 6px; }
.cl-loading-line { display: flex; align-items: center; justify-content: center; gap: 9px; color: var(--cl-muted); font-size: 13px; }
.cl-spinner { width: 17px; height: 17px; flex: none; border: 2px solid color-mix(in srgb, var(--cl-accent) 22%, transparent); border-top-color: var(--cl-accent); border-radius: 50%; animation: cl-spin .8s linear infinite; }
@keyframes cl-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .cl-spinner { animation-duration: 2.4s; } }
dialog.cl-modal { position: fixed; margin: auto; padding: 0; border: 0; border-radius: 16px; background: transparent; color: inherit; width: min(720px, calc(100vw - 32px)); max-width: calc(100vw - 32px); max-height: calc(100dvh - 32px); overflow: visible; }
dialog.cl-modal::backdrop { background: var(--dsw-alias-bg-mask-1, rgba(15, 23, 42, .42)); }
dialog.cl-modal.cl-modal--sm { width: min(470px, calc(100vw - 32px)); }
dialog.cl-modal.cl-picker { width: min(690px, calc(100vw - 32px)); margin-top: max(9vh, 22px); margin-bottom: auto; }
.cl-dialog { display: flex; flex-direction: column; max-height: calc(100dvh - 32px); overflow: hidden; border: 1px solid var(--cl-line); border-radius: 16px; background: var(--cl-panel); color: var(--dsw-alias-label-primary, #1f2329); font-family: inherit; font-size: 14px; line-height: 1.55; box-shadow: var(--cl-shadow); }
.cl-picker .cl-dialog { max-height: min(76vh, 640px); }
.cl-dialog-head { display: flex; align-items: flex-start; gap: 12px; flex: none; padding: 17px 20px 13px; border-bottom: 1px solid var(--cl-line); }
.cl-dialog-heading { flex: 1; min-width: 0; }
.cl-dialog-head h2 { margin: 0; font-size: 17px; line-height: 1.45; font-weight: 600; }
.cl-dialog-subtitle { margin: 4px 0 0; color: var(--cl-muted); font-size: 12.5px; }
.cl-dialog-close { margin-left: auto; }
.cl-dialog-body { flex: 1; min-height: 0; overflow-y: auto; padding: 17px 20px; }
.cl-dialog-foot { flex: none; display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; padding: 13px 20px 16px; border-top: 1px solid var(--cl-line); }
.cl-form-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 15px; }
.cl-form-field:last-child { margin-bottom: 0; }
.cl-field-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.cl-label { font-size: 13px; font-weight: 600; line-height: 1.5; }
.cl-counter { flex: none; color: var(--cl-faint); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.cl-input, .cl-textarea { width: 100%; border: 1px solid var(--cl-line-strong); border-radius: 10px; background: var(--dsw-alias-bg-base, transparent); color: inherit; font: inherit; font-size: 13.5px; outline: none; transition: border-color .15s, box-shadow .15s; }
.cl-input { height: 38px; padding: 0 11px; }
.cl-textarea { min-height: 176px; max-height: 44vh; padding: 10px 11px; line-height: 1.65; resize: vertical; }
.cl-input::placeholder, .cl-textarea::placeholder { color: var(--cl-faint); }
.cl-input:focus, .cl-textarea:focus { border-color: var(--cl-accent); box-shadow: 0 0 0 3px var(--cl-accent-soft); }
.cl-input[aria-invalid="true"], .cl-textarea[aria-invalid="true"] { border-color: var(--cl-danger); }
.cl-help { margin: 0; color: var(--cl-faint); font-size: 11.5px; line-height: 1.55; }
.cl-error-text { margin: 0; color: var(--cl-danger); font-size: 12px; line-height: 1.5; }
.cl-form-error { margin-bottom: 13px; }
.cl-switch { display: flex; align-items: flex-start; gap: 10px; margin-top: 2px; padding: 10px 11px; border: 1px solid var(--cl-line); border-radius: 10px; background: var(--cl-soft); cursor: pointer; }
.cl-switch input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.cl-switch-track { flex: none; position: relative; width: 36px; height: 21px; margin-top: 1px; border-radius: 999px; background: var(--cl-line-strong); transition: background .15s; }
.cl-switch-thumb { position: absolute; left: 3px; top: 3px; width: 15px; height: 15px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0, 0, 0, .25); transition: transform .15s; }
.cl-switch input:checked + .cl-switch-track { background: var(--cl-accent); }
.cl-switch input:checked + .cl-switch-track .cl-switch-thumb { transform: translateX(15px); }
.cl-switch input:focus-visible + .cl-switch-track { outline: 2px solid var(--cl-accent); outline-offset: 2px; }
.cl-switch-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cl-switch-title { font-size: 13px; font-weight: 600; }
.cl-confirm-body { padding: 20px 20px 16px; }
.cl-confirm-body h2 { margin: 0 0 7px; font-size: 17px; line-height: 1.45; font-weight: 600; }
.cl-confirm-body p { margin: 0; color: var(--cl-muted); font-size: 13px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.cl-confirm-body .cl-notice { margin-top: 12px; }
.cl-confirm-extra { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.cl-confirm-foot { justify-content: flex-end; }
.cl-filebar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 13px; padding: 9px 11px; border: 1px solid var(--cl-line); border-radius: 10px; background: var(--cl-soft); }
.cl-filebar-icon { display: inline-flex; color: var(--cl-accent); flex: none; }
.cl-filebar-name { flex: 1; min-width: 80px; font-size: 13px; font-weight: 500; overflow-wrap: anywhere; }
.cl-import-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 11px 0 4px; font-size: 13px; }
.cl-import-summary strong { font-weight: 600; }
.cl-import-summary span { color: var(--cl-muted); }
.cl-error-list { list-style: none; margin: 8px 0 0; padding: 0; max-height: 230px; overflow-y: auto; border: 1px solid color-mix(in srgb, var(--cl-danger) 28%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--cl-danger) 4%, transparent); }
.cl-error-list li { padding: 8px 11px; font-size: 12.5px; line-height: 1.55; overflow-wrap: anywhere; }
.cl-error-list li + li { border-top: 1px solid color-mix(in srgb, var(--cl-danger) 16%, transparent); }
.cl-error-loc { display: inline-block; margin-right: 5px; font-weight: 600; }
.cl-import-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; margin: 12px 0 13px; }
.cl-mode { position: relative; display: flex; flex-direction: column; gap: 3px; padding: 10px 11px; border: 1px solid var(--cl-line-strong); border-radius: 10px; cursor: pointer; }
.cl-mode input { position: absolute; opacity: 0; pointer-events: none; }
.cl-mode-title { font-size: 13px; font-weight: 600; }
.cl-mode-desc { color: var(--cl-muted); font-size: 11.5px; line-height: 1.55; }
.cl-mode.is-active { border-color: var(--cl-accent); background: var(--cl-accent-soft); }
.cl-mode:focus-within { outline: 2px solid var(--cl-accent); outline-offset: 2px; }
.cl-preview-list { list-style: none; margin: 10px 0 0; padding: 0; border: 1px solid var(--cl-line); border-radius: 10px; overflow: hidden; }
.cl-preview-list li { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 8px; padding: 7px 10px; font-size: 12.5px; }
.cl-preview-list li + li { border-top: 1px solid var(--cl-line); }
.cl-preview-title { flex: 1 1 140px; min-width: 0; overflow-wrap: anywhere; }
.cl-preview-more { margin: 6px 2px 0; color: var(--cl-faint); font-size: 11.5px; }
.cl-import-preview-label { margin: 12px 0 0; color: var(--cl-faint); font-size: 11.5px; font-weight: 600; letter-spacing: .02em; }
.cl-sr-only { position: absolute !important; width: 1px !important; height: 1px !important; padding: 0 !important; margin: -1px !important; overflow: hidden !important; clip: rect(0, 0, 0, 0) !important; white-space: nowrap !important; border: 0 !important; }
.cl-picker .cl-dialog-head { align-items: center; padding: 13px 16px 10px; border-bottom: 0; }
.cl-picker-title-wrap { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; }
.cl-picker-title-icon { display: inline-flex; color: var(--cl-accent); flex: none; }
.cl-picker-head-actions { display: flex; align-items: center; gap: 5px; flex: none; }
.cl-picker-searchrow { display: flex; flex-wrap: wrap; gap: 8px; padding: 0 16px 10px; }
.cl-picker-searchrow .cl-search { flex: 1 1 230px; }
.cl-picker-searchrow .cl-select { flex: 0 1 150px; }
.cl-picker .cl-notice { margin: 0 16px 9px; }
.cl-picker-body { min-height: 130px; max-height: min(42vh, 390px); overflow-y: auto; padding: 0 8px 8px; }
.cl-option { display: flex; align-items: flex-start; gap: 9px; padding: 9px 10px; border-radius: 9px; cursor: pointer; outline: none; }
.cl-option + .cl-option { margin-top: 2px; }
.cl-option.is-active { background: var(--dsw-alias-interactive-bg-hover, var(--cl-soft)); box-shadow: inset 2px 0 0 var(--cl-accent); }
.cl-option-main { flex: 1; min-width: 0; }
.cl-option-titleline { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 7px; }
.cl-option-title { font-size: 13px; font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; }
.cl-option-excerpt { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 2px; color: var(--cl-muted); font-size: 12px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.cl-option-enter { flex: none; align-self: center; display: inline-flex; color: var(--cl-faint); opacity: 0; }
.cl-option.is-active .cl-option-enter { opacity: 1; }
.cl-picker-state { display: flex; flex-direction: column; align-items: center; gap: 7px; padding: 30px 18px 34px; text-align: center; color: var(--cl-muted); font-size: 13px; }
.cl-picker-state-mark { width: 42px; height: 42px; display: grid; place-items: center; margin-bottom: 3px; border-radius: 13px; color: var(--cl-accent); background: var(--cl-accent-soft); }
.cl-picker-state h3 { margin: 0; color: var(--dsw-alias-label-primary, #1f2329); font-size: 14px; font-weight: 600; }
.cl-picker-state p { margin: 0; max-width: 360px; }
.cl-picker-state .cl-btn { margin-top: 5px; }
.cl-picker-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; padding: 8px 16px 11px; border-top: 1px solid var(--cl-line); color: var(--cl-faint); font-size: 11.5px; }
.cl-hints { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.cl-hint { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
.cl-kbd { display: inline-block; padding: 0 4px; border: 1px solid var(--cl-line); border-bottom-width: 2px; border-radius: 5px; background: var(--cl-soft); color: var(--cl-muted); font-family: inherit; font-size: 11px; line-height: 1.45; }
.cl-input-btn { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 9px; border: 1px solid var(--cl-line); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary, #6b7280); font-family: inherit; font-size: 12px; line-height: 1; white-space: nowrap; cursor: pointer; transition: background .15s, color .15s, border-color .15s; }
.cl-input-btn:hover { color: var(--dsw-alias-label-primary, #1f2329); background: var(--dsw-alias-interactive-bg-hover, var(--cl-soft)); }
.cl-input-btn svg { flex: none; }
@media (max-width: 720px) {
  .cl-page { padding: 16px 13px 34px; }
  .cl-hero { gap: 10px; padding-bottom: 14px; }
  .cl-hero h1 { font-size: 21px; }
  .cl-hero-mark { width: 38px; height: 38px; border-radius: 11px; }
  .cl-hero-count { align-self: flex-start; }
  .cl-toolbar { align-items: stretch; }
  .cl-search { flex-basis: 100%; }
  .cl-select { flex: 1 1 120px; }
  .cl-actions { flex: 1 1 100%; margin-left: 0; }
  .cl-actions .cl-btn { flex: 1 1 auto; }
  .cl-item { flex-direction: column; gap: 8px; padding: 13px 14px; }
  .cl-item-actions { width: 100%; justify-content: flex-start; margin-left: -4px; }
  .cl-dialog-head { padding: 14px 15px 11px; }
  .cl-dialog-body { padding: 14px 15px; }
  .cl-dialog-foot { padding: 11px 15px 14px; }
  .cl-import-modes { grid-template-columns: 1fr; }
  .cl-picker .cl-dialog-head { padding: 11px 12px 8px; }
  .cl-picker-searchrow { padding: 0 12px 8px; }
  .cl-picker-searchrow .cl-select { flex-basis: 100%; }
  .cl-picker .cl-notice { margin: 0 12px 8px; }
  .cl-picker-foot { padding: 8px 12px 10px; }
  .cl-picker-body { max-height: 44vh; }
}
@container (max-width: 640px) {
  .cl-hero { gap: 10px; padding-bottom: 14px; }
  .cl-hero h1 { font-size: 21px; }
  .cl-hero-mark { width: 38px; height: 38px; border-radius: 11px; }
  .cl-hero-count { align-self: flex-start; }
  .cl-toolbar { align-items: stretch; }
  .cl-search { flex-basis: 100%; }
  .cl-select { flex: 1 1 120px; }
  .cl-actions { flex: 1 1 100%; margin-left: 0; }
  .cl-actions .cl-btn { flex: 1 1 auto; }
  .cl-item { flex-direction: column; gap: 8px; padding: 13px 14px; }
  .cl-item-actions { width: 100%; justify-content: flex-start; margin-left: -4px; }
}
`

    function injectStyles() {
      if (document.getElementById(STYLE_ID)) return
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.setAttribute('data-plugin', 'dsh-copy-library')
      style.textContent = CSS
      document.head.appendChild(style)
    }

    function ModalFrame({ portal, className, labelledBy, onRequestClose, initialFocusRef, returnFocusRef, children }) {
      const dialogRef = useRef(null)
      const previousFocusRef = useRef(null)

      useLayoutEffect(() => {
        const dialog = dialogRef.current
        if (!dialog) return undefined
        if (previousFocusRef.current == null) previousFocusRef.current = document.activeElement
        if (!dialog.open) {
          try { dialog.showModal() } catch { /* 已打开或非浏览器环境 */ }
        }
        const target = initialFocusRef && initialFocusRef.current
          ? initialFocusRef.current
          : dialog.querySelector('[autofocus], input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled])')
        if (target && typeof target.focus === 'function') target.focus()
        return () => {
          if (dialog.open) {
            try { dialog.close() } catch { /* noop */ }
          }
          const shouldRestore = returnFocusRef ? returnFocusRef.current !== false : true
          const previous = previousFocusRef.current
          if (shouldRestore && previous && previous.isConnected && typeof previous.focus === 'function') {
            previous.focus()
          }
        }
      }, [])

      const dialog = h('dialog', {
        ref: dialogRef,
        className: 'cl-modal' + (className ? ' ' + className : ''),
        'aria-labelledby': labelledBy,
        'aria-modal': 'true',
        onCancel: (event) => {
          event.preventDefault()
          if (onRequestClose) onRequestClose()
        },
        onKeyDown: (event) => {
          // React 的 portal 事件会沿 React 树继续冒泡；阻止弹层里的按键触发底层输入框的发送快捷键。
          event.stopPropagation()
        },
        onMouseDown: (event) => {
          if (event.button === 0 && event.target === event.currentTarget) {
            if (onRequestClose) onRequestClose()
          }
        },
      }, children)
      return portal ? h(portal, null, dialog) : dialog
    }

    function Notice({ type, children, onClose, action }) {
      const isError = type === 'error'
      return h('div', {
        className: 'cl-notice ' + (isError ? 'cl-notice--error' : 'cl-notice--ok'),
        role: isError ? 'alert' : 'status',
      },
        h('span', { className: 'cl-notice-mark' }, h(Icon, { name: isError ? 'alert' : 'check', size: 16 })),
        h('span', { className: 'cl-notice-text' }, children),
        action ? h('span', { className: 'cl-notice-action' }, action) : null,
        onClose ? h('button', {
          type: 'button', className: 'cl-icon-btn cl-notice-close', 'aria-label': t('close'), onClick: onClose,
        }, h(Icon, { name: 'x', size: 14 })) : null)
    }

    function ConfirmDialog({
      portal, title, message, confirmLabel, cancelLabel, danger = false, busy = false,
      error = '', onConfirm, onCancel, children, extraAction = null, initialFocus = 'cancel',
    }) {
      const cancelRef = useRef(null)
      const confirmRef = useRef(null)
      const titleIdRef = useRef('cl-confirm-title-' + Math.random().toString(36).slice(2, 9))
      const requestClose = () => { if (!busy) onCancel() }
      return h(ModalFrame, {
        portal,
        className: 'cl-modal--sm',
        labelledBy: titleIdRef.current,
        onRequestClose: requestClose,
        initialFocusRef: initialFocus === 'confirm' ? confirmRef : cancelRef,
      },
        h('div', { className: 'cl-dialog' },
          h('div', { className: 'cl-confirm-body' },
            h('h2', { id: titleIdRef.current }, title),
            h('p', null, message),
            error ? h(Notice, { type: 'error' }, error) : null,
            children || null,
            extraAction ? h('div', { className: 'cl-confirm-extra' }, extraAction) : null),
          h('div', { className: 'cl-dialog-foot cl-confirm-foot' },
            h('button', {
              ref: cancelRef, type: 'button', className: 'cl-btn', disabled: busy, onClick: onCancel,
            }, cancelLabel || t('cancel')),
            h('button', {
              ref: confirmRef, type: 'button',
              className: 'cl-btn ' + (danger ? 'cl-btn--danger-solid' : 'cl-btn--primary'),
              disabled: busy, onClick: onConfirm,
            }, busy ? (danger ? t('deleteWorking') : t('importWorking')) : confirmLabel))))
    }

    function SnippetEditorDialog({ portal, mode, snippet, snippets, onClose, onSaved }) {
      const isEdit = mode === 'edit' && Boolean(snippet)
      const [title, setTitle] = useState(isEdit ? snippet.title : '')
      const [category, setCategory] = useState(isEdit ? (snippet.category || '') : '')
      const [content, setContent] = useState(isEdit ? snippet.content : '')
      const [pinned, setPinned] = useState(isEdit ? Boolean(snippet.pinned) : false)
      const [busy, setBusy] = useState(false)
      const [errors, setErrors] = useState({})
      const [formError, setFormError] = useState('')
      const [discardOpen, setDiscardOpen] = useState(false)
      const titleRef = useRef(null)
      const categoryRef = useRef(null)
      const contentRef = useRef(null)
      const titleIdRef = useRef('cl-editor-title-' + Math.random().toString(36).slice(2, 9))
      const categoryListRef = useRef('cl-category-list-' + Math.random().toString(36).slice(2, 9))
      const baselineRef = useRef(null)
      if (baselineRef.current === null) {
        baselineRef.current = JSON.stringify({
          title: isEdit ? snippet.title : '',
          category: isEdit ? (snippet.category || '') : '',
          content: isEdit ? snippet.content : '',
          pinned: isEdit ? Boolean(snippet.pinned) : false,
        })
      }
      const dirty = JSON.stringify({ title, category, content, pinned }) !== baselineRef.current
      const categoryNames = useMemo(() => {
        const names = []
        const seen = new Set()
        ;(snippets || []).forEach((item) => {
          const name = String(item.category || '').trim()
          if (!name || seen.has(name)) return
          seen.add(name)
          names.push(name)
        })
        names.sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
        return names
      }, [snippets])

      const titleInputId = titleIdRef.current + '-title'
      const categoryInputId = titleIdRef.current + '-category'
      const contentInputId = titleIdRef.current + '-content'
      const titleErrorId = titleIdRef.current + '-title-error'
      const categoryErrorId = titleIdRef.current + '-category-error'
      const categoryHelpId = titleIdRef.current + '-category-help'
      const contentErrorId = titleIdRef.current + '-content-error'

      function validate() {
        const nextErrors = {}
        const cleanTitle = title.trim()
        const cleanCategory = category.trim()
        if (!cleanTitle) nextErrors.title = t('errTitleRequired')
        else if (charLength(cleanTitle) > MAX_TITLE) nextErrors.title = t('errTitleTooLong')
        else if ((snippets || []).some((item) => (!isEdit || item.id !== snippet.id) && titleKey(item.title) === titleKey(cleanTitle))) {
          nextErrors.title = t('errTitleDuplicate')
        }
        if (!content.trim()) nextErrors.content = t('errContentRequired')
        else if (charLength(content) > MAX_CONTENT) nextErrors.content = t('errContentTooLong')
        if (charLength(cleanCategory) > MAX_CATEGORY) nextErrors.category = t('errCategoryTooLong')
        return nextErrors
      }

      function focusFirstError(nextErrors) {
        if (nextErrors.title && titleRef.current) titleRef.current.focus()
        else if (nextErrors.category && categoryRef.current) categoryRef.current.focus()
        else if (nextErrors.content && contentRef.current) contentRef.current.focus()
      }

      function clearFieldError(field) {
        setErrors((prev) => {
          if (!prev[field]) return prev
          const next = { ...prev }
          delete next[field]
          return next
        })
        setFormError('')
      }

      async function submit(event) {
        if (event) event.preventDefault()
        if (busy) return
        const nextErrors = validate()
        setErrors(nextErrors)
        setFormError('')
        if (Object.keys(nextErrors).length > 0) {
          focusFirstError(nextErrors)
          return
        }
        const payload = { title: title.trim(), content, category: category.trim(), pinned }
        setBusy(true)
        try {
          const data = isEdit
            ? await callApi('update', { id: snippet.id, ...payload })
            : await callApi('create', payload)
          store.applySnapshot(data)
          setBusy(false)
          if (onSaved) onSaved(data, payload.title, isEdit)
        } catch (err) {
          setBusy(false)
          if (err && err.code === 'TITLE_DUPLICATE') {
            setErrors((prev) => ({ ...prev, title: t('errTitleDuplicate') }))
            if (titleRef.current) titleRef.current.focus()
          }
          setFormError(t('saveFailed', { message: errorText(err) }))
        }
      }

      function requestClose() {
        if (busy) return
        if (dirty) setDiscardOpen(true)
        else onClose()
      }

      if (discardOpen) {
        return h(ConfirmDialog, {
          portal,
          title: t('discardTitle'),
          message: t('discardMessage'),
          confirmLabel: t('discardConfirm'),
          cancelLabel: t('keepEditing'),
          danger: true,
          onConfirm: () => { setDiscardOpen(false); onClose() },
          onCancel: () => setDiscardOpen(false),
          initialFocus: 'cancel',
        })
      }

      return h(ModalFrame, {
        portal,
        labelledBy: titleIdRef.current,
        onRequestClose: requestClose,
        initialFocusRef: titleRef,
      },
        h('form', {
          className: 'cl-dialog',
          onSubmit: submit,
          noValidate: true,
          onKeyDown: (event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              submit()
            }
          },
        },
          h('div', { className: 'cl-dialog-head' },
            h('div', { className: 'cl-dialog-heading' },
              h('h2', { id: titleIdRef.current }, isEdit ? t('editorEditTitle') : t('editorCreateTitle')),
              h('p', { className: 'cl-dialog-subtitle' }, t('editorSubtitle'))),
            h('button', {
              type: 'button', className: 'cl-icon-btn cl-dialog-close', 'aria-label': t('close'), disabled: busy, onClick: requestClose,
            }, h(Icon, { name: 'x', size: 18 }))),
          h('div', { className: 'cl-dialog-body' },
            formError ? h('div', { className: 'cl-form-error' }, h(Notice, { type: 'error' }, formError)) : null,
            h('div', { className: 'cl-form-field' },
              h('div', { className: 'cl-field-head' },
                h('label', { className: 'cl-label', htmlFor: titleInputId }, t('fieldTitle')),
                h('span', { className: 'cl-counter' }, charLength(title) + ' / ' + MAX_TITLE)),
              h('input', {
                id: titleInputId, ref: titleRef, className: 'cl-input', type: 'text', value: title,
                placeholder: t('titlePlaceholder'), onChange: (event) => { setTitle(event.target.value); clearFieldError('title') },
                disabled: busy, autoComplete: 'off', 'aria-invalid': errors.title ? 'true' : 'false',
                'aria-describedby': errors.title ? titleErrorId : undefined,
              }),
              errors.title ? h('p', { id: titleErrorId, className: 'cl-error-text', role: 'alert' }, errors.title) : null),
            h('div', { className: 'cl-form-field' },
              h('div', { className: 'cl-field-head' },
                h('label', { className: 'cl-label', htmlFor: categoryInputId }, t('fieldCategory')),
                h('span', { className: 'cl-counter' }, charLength(category) + ' / ' + MAX_CATEGORY)),
              h('input', {
                id: categoryInputId, ref: categoryRef, className: 'cl-input', type: 'text', value: category,
                list: categoryListRef.current, placeholder: t('categoryPlaceholder'),
                onChange: (event) => { setCategory(event.target.value); clearFieldError('category') }, disabled: busy, autoComplete: 'off',
                'aria-invalid': errors.category ? 'true' : 'false',
                'aria-describedby': errors.category ? categoryErrorId : categoryHelpId,
              }),
              h('datalist', { id: categoryListRef.current },
                categoryNames.map((name) => h('option', { key: name, value: name }))),
              errors.category
                ? h('p', { id: categoryErrorId, className: 'cl-error-text', role: 'alert' }, errors.category)
                : h('p', { id: categoryHelpId, className: 'cl-help' }, t('categoryHint'))),
            h('div', { className: 'cl-form-field' },
              h('div', { className: 'cl-field-head' },
                h('label', { className: 'cl-label', htmlFor: contentInputId }, t('fieldContent')),
                h('span', { className: 'cl-counter' }, charLength(content) + ' / ' + MAX_CONTENT)),
              h('textarea', {
                id: contentInputId, ref: contentRef, className: 'cl-textarea', value: content,
                placeholder: t('contentPlaceholder'), rows: 9,
                onChange: (event) => { setContent(event.target.value); clearFieldError('content') }, disabled: busy,
                'aria-invalid': errors.content ? 'true' : 'false',
                'aria-describedby': errors.content ? contentErrorId : undefined,
              }),
              errors.content ? h('p', { id: contentErrorId, className: 'cl-error-text', role: 'alert' }, errors.content) : null),
            h('label', { className: 'cl-switch' },
              h('input', {
                type: 'checkbox', checked: pinned, onChange: (event) => setPinned(event.target.checked), disabled: busy,
              }),
              h('span', { className: 'cl-switch-track', 'aria-hidden': 'true' }, h('span', { className: 'cl-switch-thumb' })),
              h('span', { className: 'cl-switch-copy' },
                h('span', { className: 'cl-switch-title' }, t('pinLabel')),
                h('span', { className: 'cl-help' }, t('pinHint'))))),
          h('div', { className: 'cl-dialog-foot' },
            h('button', { type: 'button', className: 'cl-btn', disabled: busy, onClick: requestClose }, t('cancel')),
            h('button', { type: 'submit', className: 'cl-btn cl-btn--primary', disabled: busy },
              busy ? t('saving') : (isEdit ? t('saveEdit') : t('saveCreate'))))))
    }

    function importErrorText(error) {
      if (!error) return t('importUnknownReason')
      if (error.message) return error.message
      const parts = []
      if (error.index !== undefined && error.index !== null) parts.push(t('importItemLabel', { index: error.index }))
      if (error.field) parts.push(t('importFieldLabel', { field: error.field }))
      const location = parts.join(' · ')
      const reason = error.reason || t('importUnknownReason')
      return location ? location + ' — ' + reason : reason
    }

    function ImportDialog({ portal, onClose, onImported }) {
      const [phase, setPhase] = useState('pick')
      const [fileName, setFileName] = useState('')
      const [raw, setRaw] = useState('')
      const [preview, setPreview] = useState(null)
      const [errors, setErrors] = useState([])
      const [previewError, setPreviewError] = useState('')
      const [mode, setMode] = useState('merge')
      const [busy, setBusy] = useState(false)
      const [busyLabel, setBusyLabel] = useState('')
      const [confirmError, setConfirmError] = useState('')
      const [replaceConfirmOpen, setReplaceConfirmOpen] = useState(false)
      const [exporting, setExporting] = useState(false)
      const [resultNotice, setResultNotice] = useState('')
      const fileInputRef = useRef(null)
      const chooseButtonRef = useRef(null)
      const titleIdRef = useRef('cl-import-title-' + Math.random().toString(36).slice(2, 9))

      function pickFile() {
        if (busy) return
        if (fileInputRef.current) {
          fileInputRef.current.value = ''
          fileInputRef.current.click()
        }
      }

      async function handleFileChange(event) {
        const file = event.target.files && event.target.files[0]
        if (!file) return
        setFileName(file.name)
        setPreview(null)
        setErrors([])
        setPreviewError('')
        setConfirmError('')
        setReplaceConfirmOpen(false)
        setResultNotice('')
        setPhase('pick')
        setBusy(true)
        setBusyLabel(t('importValidating'))
        try {
          const text = await readFileText(file)
          setRaw(text)
          const result = await callApi('preview_import', { raw: text })
          if (result && result.valid === true) {
            setPreview(result)
            setMode('merge')
            setPhase('preview')
          } else {
            setErrors(result && Array.isArray(result.errors) ? result.errors : [])
            setPhase('pick')
          }
        } catch (err) {
          if (err && err.code === 'IMPORT_INVALID' && Array.isArray(err.details)) {
            setErrors(err.details)
            setPhase('pick')
          } else {
            setPreviewError(t('importPreviewFailed', { message: errorText(err) }))
          }
        } finally {
          setBusy(false)
          setBusyLabel('')
        }
      }

      async function doImport(selectedMode) {
        if (busy) return
        setBusy(true)
        setBusyLabel(t('importWorking'))
        setPreviewError('')
        setConfirmError('')
        try {
          const result = await callApi('import', { raw, mode: selectedMode })
          const next = store.applySnapshot(result.snapshot)
          setReplaceConfirmOpen(false)
          setPhase('done')
          const text = selectedMode === 'replace'
            ? t('importSuccessReplace', { total: next ? next.snippets.length : 0 })
            : (result.added > 0
              ? t('importSuccessMerge', { added: result.added, skipped: result.skipped })
              : t('importSuccessMergeNone', { skipped: result.skipped }))
          setResultNotice(text)
          if (onImported) onImported(result, next, selectedMode)
        } catch (err) {
          if (err && err.code === 'IMPORT_INVALID' && Array.isArray(err.details)) {
            setErrors(err.details)
            setPreview(null)
            setPhase('pick')
            setReplaceConfirmOpen(false)
          } else if (selectedMode === 'replace') {
            setConfirmError(errorText(err))
          } else {
            setPreviewError(t('importFailed', { message: errorText(err) }))
          }
        } finally {
          setBusy(false)
          setBusyLabel('')
        }
      }

      async function exportBackup() {
        if (exporting || busy) return
        setExporting(true)
        setConfirmError('')
        try {
          const snapshot = await callApi('snapshot', {})
          store.applySnapshot(snapshot)
          downloadSnapshot(snapshot)
        } catch (err) {
          setConfirmError(t('exportFailed', { message: errorText(err) }))
        } finally {
          setExporting(false)
        }
      }

      function requestClose() {
        if (busy) return
        onClose()
      }

      if (replaceConfirmOpen) {
        return h(ConfirmDialog, {
          portal,
          title: t('replaceConfirmTitle'),
          message: t('replaceConfirmMessage', {
            current: preview ? preview.existingCount : 0,
            total: preview ? preview.total : 0,
          }),
          confirmLabel: t('replaceConfirmAction'),
          cancelLabel: t('replaceConfirmBack'),
          danger: true,
          busy,
          error: confirmError,
          onConfirm: () => doImport('replace'),
          onCancel: () => { if (!busy) { setReplaceConfirmOpen(false); setConfirmError('') } },
          extraAction: h('button', {
            type: 'button', className: 'cl-btn cl-btn--sm', disabled: busy || exporting, onClick: exportBackup,
          }, exporting ? t('exporting') : t('exportFirst')),
        })
      }

      const previewItems = preview && Array.isArray(preview.items) ? preview.items : []
      const shownItems = previewItems.slice(0, 5)
      const hasErrors = errors.length > 0
      const title = phase === 'done' ? t('importTitle') : t('importTitle')

      return h(ModalFrame, {
        portal,
        labelledBy: titleIdRef.current,
        onRequestClose: requestClose,
        initialFocusRef: chooseButtonRef,
      },
        h('div', { className: 'cl-dialog' },
          h('div', { className: 'cl-dialog-head' },
            h('div', { className: 'cl-dialog-heading' },
              h('h2', { id: titleIdRef.current }, title),
              phase === 'pick' || phase === 'preview'
                ? h('p', { className: 'cl-dialog-subtitle' }, t('importSubtitle'))
                : null),
            h('button', {
              type: 'button', className: 'cl-icon-btn cl-dialog-close', 'aria-label': t('close'), disabled: busy, onClick: requestClose,
            }, h(Icon, { name: 'x', size: 18 }))),
          h('div', { className: 'cl-dialog-body' },
            h('input', {
              ref: fileInputRef, type: 'file', accept: '.json,application/json', className: 'cl-sr-only',
              onChange: handleFileChange, tabIndex: -1, 'aria-label': t('importTitle'), disabled: busy,
            }),
            previewError ? h(Notice, { type: 'error' }, previewError) : null,
            phase === 'done'
              ? h('div', { className: 'cl-state' },
                h('span', { className: 'cl-empty-mark' }, h(Icon, { name: 'check', size: 26 })),
                h('h2', null, resultNotice),
                h('p', null, t('importSubtitle')))
              : null,
            phase === 'pick' && busy
              ? h('div', { className: 'cl-state' },
                h('div', { className: 'cl-loading-line' }, h('span', { className: 'cl-spinner', 'aria-hidden': 'true' }), busyLabel || t('importValidating')))
              : null,
            phase === 'pick' && !busy
              ? h('div', null,
                h('div', { className: 'cl-state' },
                  h('span', { className: 'cl-empty-mark' }, h(Icon, { name: 'upload', size: 25 })),
                  h('h2', null, t('importTitle')),
                  h('p', null, t('importSubtitle')),
                  h('button', { ref: chooseButtonRef, type: 'button', className: 'cl-btn cl-btn--primary', onClick: pickFile },
                    h(Icon, { name: 'upload', size: 15 }), t('chooseAnotherFile'))),
                fileName ? h('div', { className: 'cl-filebar' },
                  h('span', { className: 'cl-filebar-icon' }, h(Icon, { name: 'info', size: 16 })),
                  h('span', { className: 'cl-filebar-name' }, fileName)) : null,
                hasErrors ? h(Notice, { type: 'error' }, t('importInvalid')) : null,
                hasErrors ? h('ul', { className: 'cl-error-list' },
                  errors.map((error, index) => h('li', { key: index }, importErrorText(error)))) : null)
              : null,
            phase === 'preview' && preview
              ? h('div', null,
                h('div', { className: 'cl-filebar' },
                  h('span', { className: 'cl-filebar-icon' }, h(Icon, { name: 'info', size: 16 })),
                  h('span', { className: 'cl-filebar-name' }, fileName),
                  h('button', { type: 'button', className: 'cl-btn cl-btn--sm', disabled: busy, onClick: pickFile }, t('chooseAnotherFile'))),
                h('div', { className: 'cl-import-summary' },
                  h('strong', null, t('importValidSummary', { total: preview.total })),
                  h('span', null, t('importCounts', {
                    newCount: preview.newCount,
                    duplicateCount: preview.duplicateCount,
                    existingCount: preview.existingCount,
                  }))),
                h('div', { className: 'cl-import-modes', role: 'radiogroup', 'aria-label': t('importModeTitle') },
                  h('label', { className: 'cl-mode' + (mode === 'merge' ? ' is-active' : '') },
                    h('input', {
                      type: 'radio', name: 'cl-import-mode', value: 'merge', checked: mode === 'merge',
                      onChange: () => setMode('merge'), disabled: busy,
                    }),
                    h('span', { className: 'cl-mode-title' }, t('importModeMerge')),
                    h('span', { className: 'cl-mode-desc' }, t('importModeMergeDesc'))),
                  h('label', { className: 'cl-mode' + (mode === 'replace' ? ' is-active' : '') },
                    h('input', {
                      type: 'radio', name: 'cl-import-mode', value: 'replace', checked: mode === 'replace',
                      onChange: () => setMode('replace'), disabled: busy,
                    }),
                    h('span', { className: 'cl-mode-title' }, t('importModeReplace')),
                    h('span', { className: 'cl-mode-desc' }, t('importModeReplaceDesc')))),
                h('p', { className: 'cl-import-preview-label' }, t('importPreviewListLabel')),
                h('ul', { className: 'cl-preview-list', 'aria-label': t('importPreviewListLabel') },
                  shownItems.map((item) => h('li', { key: item.index },
                    h('span', { className: 'cl-preview-title' }, item.title || '—'),
                    item.category ? h('span', { className: 'cl-badge' }, item.category) : null,
                    item.pinned ? h('span', { className: 'cl-badge cl-badge--pin' }, h(Icon, { name: 'star', size: 11, filled: true }), t('pinnedBadge')) : null,
                    item.duplicate
                      ? h('span', { className: 'cl-badge cl-badge--warn' }, t('importDuplicate'))
                      : h('span', { className: 'cl-badge cl-badge--ok' }, t('importNew'))))),
                preview.total > shownItems.length
                  ? h('p', { className: 'cl-preview-more' }, t('importMore', { count: preview.total - shownItems.length }))
                  : null,
                previewError ? h('div', { style: { marginTop: '10px' } }, h(Notice, { type: 'error' }, previewError)) : null)
              : null),
          h('div', { className: 'cl-dialog-foot' },
            phase === 'done'
              ? h('button', { type: 'button', className: 'cl-btn cl-btn--primary', onClick: onClose }, t('close'))
              : h('button', { type: 'button', className: 'cl-btn', disabled: busy, onClick: requestClose }, t('cancel')),
            phase === 'preview' && preview
              ? h('button', {
                type: 'button', className: 'cl-btn cl-btn--primary', disabled: busy,
                onClick: () => {
                  if (mode === 'replace') { setConfirmError(''); setReplaceConfirmOpen(true) }
                  else doImport('merge')
                },
              }, busy ? t('importWorking') : (mode === 'replace' ? t('importStartReplace') : t('importStartMerge')))
              : null)))
    }

    function PickerDialog({ portal, inputActions, onClose, onManage, returnFocusRef }) {
      const state = useLibraryStore()
      const [query, setQuery] = useState('')
      const [category, setCategory] = useState(ALL)
      const [activeIndex, setActiveIndex] = useState(0)
      const [captureError, setCaptureError] = useState('')
      const [insertError, setInsertError] = useState('')
      const [inserting, setInserting] = useState(false)
      const searchRef = useRef(null)
      const spanRef = useRef(null)
      const optionRefs = useRef([])
      const titleIdRef = useRef('cl-picker-title-' + Math.random().toString(36).slice(2, 9))
      const canUse = Boolean(inputActions && typeof inputActions.insertText === 'function' && typeof inputActions.captureInsertion === 'function')

      useEffect(() => {
        if (!canUse) return
        try {
          const span = inputActions.captureInsertion()
          if (span === null || span === undefined) setCaptureError(t('pickerCaptureFailed'))
          else spanRef.current = span
        } catch {
          setCaptureError(t('pickerCaptureFailed'))
        }
      }, [])

      useEffect(() => {
        // 每次打开选择面板都向 Host 取最新快照，避免管理页或上次打开时的旧数据残留。
        store.reload().catch(() => {})
      }, [])

      const snippets = state.data ? state.data.snippets : []
      const options = useMemo(() => categoryOptions(snippets), [snippets])
      const filtered = useMemo(() => filterSnippets(snippets, query, category), [snippets, query, category])
      const hasFilters = query.trim() !== '' || category !== ALL
      const loading = state.status === 'idle' || (state.status === 'loading' && !state.data)
      const fatalError = state.status === 'error' && !state.data

      useEffect(() => {
        if (category !== ALL && !options.some((option) => option.value === category)) setCategory(ALL)
      }, [options, category])

      useEffect(() => {
        if (canUse && !loading && !fatalError && searchRef.current) searchRef.current.focus()
      }, [canUse, loading, fatalError])

      useEffect(() => {
        setActiveIndex(0)
      }, [query, category])

      useEffect(() => {
        setActiveIndex((current) => {
          if (filtered.length === 0) return 0
          return current >= filtered.length ? filtered.length - 1 : current
        })
      }, [filtered.length])

      useEffect(() => {
        const active = optionRefs.current[activeIndex]
        if (active && typeof active.scrollIntoView === 'function') active.scrollIntoView({ block: 'nearest' })
      }, [activeIndex, filtered])

      function insertSelected(snippet) {
        if (!snippet || inserting) return
        if (!canUse || !spanRef.current) {
          setInsertError(t('pickerInsertFailed'))
          return
        }
        let ok = false
        try { ok = inputActions.insertText(snippet.content, spanRef.current) } catch { ok = false }
        if (!ok) {
          setInsertError(t('pickerInsertError'))
          return
        }
        setInserting(true)
        onClose(true)
      }

      function handleKeyDown(event) {
        if (event.nativeEvent && event.nativeEvent.isComposing) return
        const target = event.target
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (filtered.length === 0) return
          event.preventDefault()
          event.stopPropagation()
          setInsertError('')
          setActiveIndex((current) => {
            if (event.key === 'ArrowDown') return (current + 1) % filtered.length
            return (current - 1 + filtered.length) % filtered.length
          })
          return
        }
        if (event.key === 'Enter') {
          if (target && target.closest && target.closest('button, select, textarea, a')) return
          if (filtered.length === 0) return
          event.preventDefault()
          event.stopPropagation()
          insertSelected(filtered[activeIndex])
        }
      }

      function clearFilters() {
        setQuery('')
        setCategory(ALL)
        setInsertError('')
        if (searchRef.current) searchRef.current.focus()
      }

      function retry() {
        store.reload().catch(() => {})
      }

      return h(ModalFrame, {
        portal,
        className: 'cl-picker',
        labelledBy: titleIdRef.current,
        onRequestClose: () => onClose(false),
        initialFocusRef: searchRef,
        returnFocusRef,
      },
        h('div', { className: 'cl-dialog', onKeyDown: handleKeyDown },
          h('div', { className: 'cl-dialog-head' },
            h('div', { className: 'cl-picker-title-wrap' },
              h('span', { className: 'cl-picker-title-icon' }, h(Icon, { name: 'library', size: 18 })),
              h('h2', { id: titleIdRef.current, style: { margin: 0, fontSize: '16px', fontWeight: 600 } }, t('pickerTitle'))),
            h('div', { className: 'cl-picker-head-actions' },
              h('button', { type: 'button', className: 'cl-btn cl-btn--sm cl-btn--ghost', onClick: onManage },
                h(Icon, { name: 'library', size: 14 }), t('pickerManage')),
              h('button', {
                type: 'button', className: 'cl-icon-btn cl-dialog-close', 'aria-label': t('close'), onClick: () => onClose(false),
              }, h(Icon, { name: 'x', size: 18 })))),
          !canUse
            ? h('div', { className: 'cl-picker-body' }, h('div', { className: 'cl-picker-state' },
              h('span', { className: 'cl-picker-state-mark' }, h(Icon, { name: 'alert', size: 21 })),
              h('p', null, t('pickerNoActions'))))
            : null,
          canUse && loading
            ? h('div', { className: 'cl-picker-body' }, h('div', { className: 'cl-picker-state' },
              h('div', { className: 'cl-loading-line' }, h('span', { className: 'cl-spinner', 'aria-hidden': 'true' }), t('pickerLoading'))))
            : null,
          canUse && fatalError
            ? h('div', { className: 'cl-picker-body' }, h('div', { className: 'cl-picker-state' },
              h('span', { className: 'cl-picker-state-mark' }, h(Icon, { name: 'alert', size: 21 })),
              h('h3', null, t('loadErrorTitle')),
              h('p', null, t('pickerLoadError', { message: state.error || t('unknownError') })),
              h('button', { type: 'button', className: 'cl-btn cl-btn--sm', onClick: retry }, t('retry'))))
            : null,
          canUse && !loading && !fatalError
            ? h(React.Fragment, null,
              h('div', { className: 'cl-picker-searchrow' },
                h('div', { className: 'cl-search' },
                  h('span', { className: 'cl-search-icon' }, h(Icon, { name: 'search', size: 15 })),
                  h('input', {
                    ref: searchRef, className: 'cl-search-input', type: 'search', value: query,
                    placeholder: t('pickerSearchPlaceholder'), 'aria-label': t('searchLabel'),
                    role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'cl-picker-list',
                    'aria-autocomplete': 'list',
                    'aria-activedescendant': filtered.length > 0 ? 'cl-picker-option-' + activeIndex : undefined,
                    onChange: (event) => { setQuery(event.target.value); setInsertError('') },
                    autoComplete: 'off',
                  }),
                  query ? h('button', {
                    type: 'button', className: 'cl-search-clear', 'aria-label': t('clearSearch'),
                    onClick: () => { setQuery(''); setInsertError(''); if (searchRef.current) searchRef.current.focus() },
                  }, h(Icon, { name: 'x', size: 13 })) : null),
                h('div', { className: 'cl-select' },
                  h('select', {
                    value: category, 'aria-label': t('categoryLabel'),
                    onChange: (event) => { setCategory(event.target.value); setInsertError('') },
                  }, options.map((option) => h('option', { key: option.value, value: option.value }, option.label))),
                  h('span', { className: 'cl-select-chevron' }, h(Icon, { name: 'chevron', size: 14 })))),
              captureError || insertError || state.error
                ? h(Notice, {
                  type: 'error',
                  action: state.error && !captureError && !insertError
                    ? h('button', { type: 'button', className: 'cl-btn cl-btn--sm', onClick: retry }, t('retry'))
                    : null,
                }, captureError || insertError || t('loadErrorInline', { message: state.error }))
                : null,
              h('div', { className: 'cl-picker-body' },
                snippets.length === 0
                  ? h('div', { className: 'cl-picker-state' },
                    h('span', { className: 'cl-picker-state-mark' }, h(Icon, { name: 'library', size: 21 })),
                    h('h3', null, t('pickerEmptyTitle')),
                    h('p', null, t('pickerEmptyHint')),
                    h('button', { type: 'button', className: 'cl-btn cl-btn--sm', onClick: onManage }, t('pickerGoManage')))
                  : filtered.length === 0
                    ? h('div', { className: 'cl-picker-state' },
                      h('span', { className: 'cl-picker-state-mark' }, h(Icon, { name: 'search', size: 21 })),
                      h('h3', null, t('pickerNoMatch')),
                      h('p', null, t('pickerNoMatchHint')),
                      hasFilters ? h('button', { type: 'button', className: 'cl-btn cl-btn--sm', onClick: clearFilters }, t('pickerClear')) : null)
                    : h('div', { id: 'cl-picker-list', role: 'listbox', 'aria-label': t('pickerTitle') },
                      filtered.map((snippet, index) => h('div', {
                        key: snippet.id,
                        id: 'cl-picker-option-' + index,
                        ref: (element) => { optionRefs.current[index] = element },
                        className: 'cl-option' + (index === activeIndex ? ' is-active' : ''),
                        role: 'option', 'aria-selected': index === activeIndex ? 'true' : 'false',
                        onMouseEnter: () => setActiveIndex(index),
                        onMouseDown: (event) => event.preventDefault(),
                        onClick: () => insertSelected(snippet),
                      },
                        h('div', { className: 'cl-option-main' },
                          h('div', { className: 'cl-option-titleline' },
                            h('span', { className: 'cl-option-title' }, snippet.title),
                            snippet.pinned ? h('span', { className: 'cl-badge cl-badge--pin' }, h(Icon, { name: 'star', size: 10, filled: true }), t('pinnedBadge')) : null,
                            snippet.category ? h('span', { className: 'cl-badge' }, snippet.category) : null),
                          h('div', { className: 'cl-option-excerpt' }, summarizeContent(snippet.content, 150) || '—')),
                        h('span', { className: 'cl-option-enter' }, h(Icon, { name: 'enter', size: 15 })))))),
              h('div', { className: 'cl-picker-foot' },
                h('div', { className: 'cl-hints' },
                  h('span', { className: 'cl-hint' }, h('span', { className: 'cl-kbd' }, '↑'), h('span', { className: 'cl-kbd' }, '↓'), t('pickerHintsNav')),
                  h('span', { className: 'cl-hint' }, h('span', { className: 'cl-kbd' }, 'Enter'), t('pickerHintsEnter')),
                  h('span', { className: 'cl-hint' }, h('span', { className: 'cl-kbd' }, 'Esc'), t('pickerHintsEsc'))),
                h('span', null, hasFilters
                  ? t('pickerResults', { n: filtered.length })
                  : t('pickerTotal', { n: snippets.length }))))
            : null))
    }

    function useNoPortal() { return null }

    let pluginContext = null
    function openLibraryPanel() {
      try {
        const layout = (pluginContext && typeof pluginContext.get === 'function' ? pluginContext.get('layout') : null) ||
          (pluginContext ? pluginContext.layout : null)
        if (layout && typeof layout.selectPanel === 'function') {
          layout.selectPanel('copy-library')
          return true
        }
      } catch { /* 由调用方决定是否保持面板打开 */ }
      return false
    }

    function focusComposer(sessionId) {
      try {
        if (!pluginContext || !sessionId) return false
        const sessions = typeof pluginContext.get === 'function' ? pluginContext.get('sessions') : null
        const binding = sessions && typeof sessions.binding === 'function' ? sessions.binding(sessionId) : undefined
        const conversation = binding && binding.ctx && typeof binding.ctx.get === 'function'
          ? binding.ctx.get('conversation')
          : null
        if (conversation && conversation.input && typeof conversation.input.for === 'function') {
          const input = conversation.input.for(binding.ctx)
          if (input && typeof input.focus === 'function') {
            input.focus()
            return true
          }
        }
      } catch { /* 聚焦失败时交由 ModalFrame 的默认焦点归还 */ }
      return false
    }

    function CopyLibraryPage(props) {
      const usePortal = (props && props.useDocumentPortal) || useNoPortal
      const Portal = usePortal()
      const state = useLibraryStore()
      const [query, setQuery] = useState('')
      const [category, setCategory] = useState(ALL)
      const [notice, setNotice] = useState(null)
      const [editor, setEditor] = useState(null)
      const [importOpen, setImportOpen] = useState(false)
      const [deleting, setDeleting] = useState(null)
      const [pinBusyId, setPinBusyId] = useState(null)
      const [exporting, setExporting] = useState(false)
      const [refreshBusy, setRefreshBusy] = useState(false)

      useEffect(() => {
        // 每次进入文案库页面都刷新，保证其他窗口/导入产生的变更及时可见。
        store.reload().catch(() => {})
      }, [])

      useEffect(() => {
        if (!notice || notice.type !== 'success') return undefined
        const timer = setTimeout(() => setNotice(null), 5000)
        return () => clearTimeout(timer)
      }, [notice])

      const snippets = state.data ? state.data.snippets : []
      const options = useMemo(() => categoryOptions(snippets), [snippets])
      const filtered = useMemo(() => filterSnippets(snippets, query, category), [snippets, query, category])
      const hasFilters = query.trim() !== '' || category !== ALL
      const hasData = Boolean(state.data)
      const loading = state.status === 'idle' || (state.status === 'loading' && !state.data)
      const fatalError = state.status === 'error' && !state.data

      useEffect(() => {
        if (category !== ALL && !options.some((option) => option.value === category)) setCategory(ALL)
      }, [options, category])

      function retry() {
        if (refreshBusy) return
        setRefreshBusy(true)
        store.reload().catch(() => {}).finally(() => setRefreshBusy(false))
      }

      function clearFilters() {
        setQuery('')
        setCategory(ALL)
      }

      async function handleExport() {
        if (exporting) return
        setExporting(true)
        setNotice(null)
        try {
          const snapshot = await callApi('snapshot', {})
          store.applySnapshot(snapshot)
          if (!snapshot.snippets || snapshot.snippets.length === 0) {
            setNotice({ type: 'error', text: t('exportEmpty') })
            return
          }
          const filename = downloadSnapshot(snapshot)
          setNotice({ type: 'success', text: t('exportDone') + ' · ' + filename })
        } catch (err) {
          setNotice({ type: 'error', text: t('exportFailed', { message: errorText(err) }) })
        } finally {
          setExporting(false)
        }
      }

      async function togglePin(snippet) {
        if (pinBusyId) return
        setPinBusyId(snippet.id)
        setNotice(null)
        try {
          const data = await callApi('set_pinned', { id: snippet.id, pinned: !snippet.pinned })
          store.applySnapshot(data)
          setNotice({ type: 'success', text: t(snippet.pinned ? 'unpinnedNotice' : 'pinnedNotice', { title: snippet.title }) })
        } catch (err) {
          setNotice({ type: 'error', text: t('actionFailed', { message: errorText(err) }) })
        } finally {
          setPinBusyId(null)
        }
      }

      async function confirmDelete() {
        if (!deleting || deleting.busy) return
        const snippet = deleting.snippet
        setDeleting({ snippet, busy: true, error: '' })
        try {
          const data = await callApi('delete', { id: snippet.id })
          store.applySnapshot(data)
          setDeleting(null)
          setNotice({ type: 'success', text: t('deletedNotice', { title: snippet.title }) })
        } catch (err) {
          setDeleting({ snippet, busy: false, error: t('deleteFailed', { message: errorText(err) }) })
        }
      }

      function handleSaved(data, savedTitle, wasEdit) {
        setEditor(null)
        setNotice({
          type: 'success',
          text: wasEdit ? t('savedUpdated', { title: savedTitle }) : t('savedCreated', { title: savedTitle }),
        })
      }

      function handleImported(result, next, mode) {
        const text = mode === 'replace'
          ? t('importSuccessReplace', { total: next ? next.snippets.length : 0 })
          : (result.added > 0
            ? t('importSuccessMerge', { added: result.added, skipped: result.skipped })
            : t('importSuccessMergeNone', { skipped: result.skipped }))
        setNotice({ type: 'success', text })
      }

      function renderList() {
        if (filtered.length === 0) {
          if (snippets.length === 0) {
            return h('div', { className: 'cl-empty' },
              h('span', { className: 'cl-empty-mark' }, h(Icon, { name: 'library', size: 26 })),
              h('h2', null, t('emptyTitle')),
              h('p', null, t('emptyHint')),
              h('div', { className: 'cl-empty-actions' },
                h('button', { type: 'button', className: 'cl-btn cl-btn--primary', onClick: () => setEditor({ mode: 'create' }) },
                  h(Icon, { name: 'plus', size: 15 }), t('emptyAdd'))))
          }
          return h('div', { className: 'cl-empty' },
            h('span', { className: 'cl-empty-mark' }, h(Icon, { name: 'search', size: 26 })),
            h('h2', null, t('noMatchTitle')),
            h('p', null, t('noMatchHint')),
            h('div', { className: 'cl-empty-actions' },
              h('button', { type: 'button', className: 'cl-btn', onClick: clearFilters }, t('clearFilters'))))
        }
        return h('div', { className: 'cl-list', role: 'list' },
          filtered.map((snippet) => h('article', { key: snippet.id, className: 'cl-item', role: 'listitem' },
            h('div', { className: 'cl-item-main' },
              h('div', { className: 'cl-item-head' },
                h('h2', { className: 'cl-item-title' }, snippet.title),
                snippet.pinned ? h('span', { className: 'cl-badge cl-badge--pin' },
                  h(Icon, { name: 'star', size: 11, filled: true }), t('pinnedBadge')) : null,
                snippet.category ? h('span', { className: 'cl-badge' }, snippet.category) : null),
              h('p', { className: 'cl-item-excerpt' }, summarizeContent(snippet.content, 160) || '—'),
              h('div', { className: 'cl-item-meta' },
                h('span', null, t('charCountInline', { n: charLength(snippet.content) })),
                h('span', null, t('updatedAt', { time: formatShortTime(snippet.updatedAt) })))),
            h('div', { className: 'cl-item-actions', role: 'group', 'aria-label': t('actionsLabel') },
              h('button', {
                type: 'button', className: 'cl-btn cl-btn--sm', disabled: pinBusyId === snippet.id,
                title: snippet.pinned ? t('unpin') : t('pin'), 'aria-label': (snippet.pinned ? t('unpin') : t('pin')) + ' ' + snippet.title,
                onClick: () => togglePin(snippet),
              }, h(Icon, { name: 'star', size: 14, filled: Boolean(snippet.pinned) }), snippet.pinned ? t('unpin') : t('pin')),
              h('button', {
                type: 'button', className: 'cl-btn cl-btn--sm', title: t('edit'), 'aria-label': t('edit') + ' ' + snippet.title,
                onClick: () => setEditor({ mode: 'edit', snippet }),
              }, h(Icon, { name: 'edit', size: 14 }), t('edit')),
              h('button', {
                type: 'button', className: 'cl-btn cl-btn--sm cl-action-delete', title: t('delete'), 'aria-label': t('delete') + ' ' + snippet.title,
                onClick: () => setDeleting({ snippet, busy: false, error: '' }),
              }, h(Icon, { name: 'trash', size: 14 }), t('delete'))))))
      }

      let content = null
      if (loading) {
        content = h('div', { className: 'cl-state' },
          h('div', { className: 'cl-loading-line' }, h('span', { className: 'cl-spinner', 'aria-hidden': 'true' }), t('loadingLibrary')))
      } else if (fatalError) {
        content = h('div', { className: 'cl-state' },
          h('span', { className: 'cl-empty-mark' }, h(Icon, { name: 'alert', size: 26 })),
          h('h2', null, t('loadErrorTitle')),
          h('p', null, state.error || t('unknownError')),
          h('p', null, t('loadErrorHint')),
          h('button', { type: 'button', className: 'cl-btn cl-btn--primary', disabled: refreshBusy, onClick: retry },
            refreshBusy ? t('loadingLibrary') : t('retry')))
      } else {
        content = h(React.Fragment, null,
          h('div', { className: 'cl-resultbar' },
            h('span', null, hasFilters
              ? t('summaryFiltered', { shown: filtered.length, total: snippets.length })
              : t('summaryAll', { total: snippets.length })),
            hasFilters ? h('button', { type: 'button', className: 'cl-link-btn', onClick: clearFilters }, t('clearFilters')) : null),
          renderList())
      }

      return h('div', { className: 'cl-page' },
        h('div', { className: 'cl-shell' },
          h('header', { className: 'cl-hero' },
            h('span', { className: 'cl-hero-mark' }, h(Icon, { name: 'library', size: 23 })),
            h('div', { className: 'cl-hero-copy' },
              h('div', { className: 'cl-eyebrow' }, t('eyebrow')),
              h('h1', null, t('appTitle')),
              h('p', null, t('tagline'))),
            hasData ? h('span', { className: 'cl-hero-count' },
              h('strong', null, snippets.length), h('span', null, t('countUnit'))) : null),
          notice ? h('div', { style: { marginTop: '12px' } },
            h(Notice, { type: notice.type, onClose: () => setNotice(null) }, notice.text)) : null,
          state.error && hasData ? h('div', { style: { marginTop: '12px' } },
            h(Notice, {
              type: 'error',
              action: h('button', { type: 'button', className: 'cl-btn cl-btn--sm', disabled: refreshBusy, onClick: retry }, t('retry')),
            }, t('loadErrorInline', { message: state.error }))) : null,
          h('div', { className: 'cl-toolbar' },
            h('div', { className: 'cl-search' },
              h('span', { className: 'cl-search-icon' }, h(Icon, { name: 'search', size: 16 })),
              h('input', {
                className: 'cl-search-input', type: 'search', value: query, placeholder: t('searchPlaceholder'),
                'aria-label': t('searchLabel'), onChange: (event) => setQuery(event.target.value), autoComplete: 'off',
              }),
              query ? h('button', {
                type: 'button', className: 'cl-search-clear', 'aria-label': t('clearSearch'), onClick: () => setQuery(''),
              }, h(Icon, { name: 'x', size: 14 })) : null),
            h('div', { className: 'cl-select' },
              h('select', {
                value: category, 'aria-label': t('categoryLabel'), disabled: !hasData,
                onChange: (event) => setCategory(event.target.value),
              }, options.map((option) => h('option', { key: option.value, value: option.value }, option.label))),
              h('span', { className: 'cl-select-chevron' }, h(Icon, { name: 'chevron', size: 15 }))),
            h('div', { className: 'cl-actions' },
              h('button', {
                type: 'button', className: 'cl-btn', disabled: !hasData || exporting || importOpen || Boolean(editor),
                onClick: () => { setNotice(null); setImportOpen(true) },
              }, h(Icon, { name: 'upload', size: 15 }), t('import')),
              h('button', {
                type: 'button', className: 'cl-btn', disabled: !hasData || exporting || importOpen || Boolean(editor),
                onClick: handleExport,
              }, h(Icon, { name: 'download', size: 15 }), exporting ? t('exporting') : t('export')),
              h('button', {
                type: 'button', className: 'cl-btn cl-btn--primary', disabled: !hasData || Boolean(editor) || importOpen,
                onClick: () => { setNotice(null); setEditor({ mode: 'create' }) },
              }, h(Icon, { name: 'plus', size: 15 }), t('addSnippet')))),
          h('main', null, content)),
        editor ? h(SnippetEditorDialog, {
          portal: Portal,
          mode: editor.mode,
          snippet: editor.snippet,
          snippets,
          onClose: () => setEditor(null),
          onSaved: handleSaved,
        }) : null,
        importOpen ? h(ImportDialog, {
          portal: Portal,
          onClose: () => setImportOpen(false),
          onImported: handleImported,
        }) : null,
        deleting ? h(ConfirmDialog, {
          portal: Portal,
          title: t('deleteConfirmTitle'),
          message: t('deleteConfirmMessage', { title: deleting.snippet.title }),
          confirmLabel: t('delete'),
          cancelLabel: t('cancel'),
          danger: true,
          busy: deleting.busy,
          error: deleting.error,
          onConfirm: confirmDelete,
          onCancel: () => { if (!deleting.busy) setDeleting(null) },
        }) : null)
    }

    function InputCopyButton(props) {
      const usePortal = (props && props.useDocumentPortal) || useNoPortal
      const Portal = usePortal()
      const [open, setOpen] = useState(false)
      const returnFocusRef = useRef(true)
      const pendingFocusRef = useRef(false)
      const inputActions = props && (props.inputActions || (props.session && props.session.inputActions))

      useEffect(() => {
        if (open || !pendingFocusRef.current) return
        pendingFocusRef.current = false
        focusComposer(props && props.sessionId)
      }, [open])

      function openPicker() {
        returnFocusRef.current = true
        pendingFocusRef.current = false
        setOpen(true)
      }

      function closePicker(inserted) {
        if (inserted) pendingFocusRef.current = true
        setOpen(false)
      }

      function manage() {
        if (openLibraryPanel()) {
          returnFocusRef.current = false
          setOpen(false)
        }
      }

      return h(React.Fragment, null,
        h('button', {
          type: 'button', className: 'cl-input-btn', title: t('copyButtonTitle'), 'aria-label': t('copyButtonAria'),
          'aria-haspopup': 'dialog', 'aria-expanded': open ? 'true' : 'false', onClick: openPicker,
          onMouseDown: (event) => { event.preventDefault() },
        }, h(Icon, { name: 'library', size: 15 }), h('span', null, t('copyButton'))),
        open ? h(PickerDialog, {
          portal: Portal,
          inputActions,
          onClose: closePicker,
          onManage: manage,
          returnFocusRef,
        }) : null)
    }

    function CopyLibraryIcon({ size = 18, className } = {}) {
      return h(Icon, { name: 'library', size, className })
    }

    return {
      name: '@sanqianyu/dsh-copy-library',
      CopyLibraryPage,
      CopyLibraryIcon,
      InputCopyButton,
      inject: ['slots'],
      apply(ctx) {
        pluginContext = ctx
        injectStyles()
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'copy-library' }, CopyLibraryPage))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: 'copy-library', order: 35, label: () => t('sidebarLabel'),
        }, CopyLibraryIcon))
        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'copy-library', order: 20,
        }, InputCopyButton))
        ctx.inject(['inputTriggers'], (scope) => {
          const source = {
            trigger: '/',
            name: 'copy-library',
            order: 3,
            showGroupTitle: false,
            async candidates(_session, request) {
              try { await store.ensureLoaded() } catch { /* 无数据时返回空候选，不占用菜单 */ }
              if (request.signal.aborted) return []
              const state = store.getState()
              const snippets = state.data && Array.isArray(state.data.snippets) ? state.data.snippets : []
              const query = String(request.query || '').trim()
              const matched = searchSnippets(snippets, query)
              return matched.slice(0, query ? 8 : 6).map((snippet) => ({
                name: snippet.title,
                description: summarizeContent(snippet.content, 72),
                section: snippet.pinned ? t('slashPinned') : t('slashSection'),
                value: snippet.content,
              }))
            },
            onPick({ candidate }) {
              return { text: typeof candidate.value === 'string' ? candidate.value : '' }
            },
          }
          scope.effect(() => scope.inputTriggers.registerSource(source), 'dsh-copy-library: slash source')
        })
        return () => {
          if (pluginContext === ctx) pluginContext = null
        }
      },
    }
  },
})
