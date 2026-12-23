window.__ModuleLoader__.load({
  id: '@sanqianyu/dsh-work-summary',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useState } = React
    const h = React.createElement

    const API_BASE = '/dsh-work-summary/api'
    const API_HEADER = 'x-dsh-work-summary-request'
    let clientCtx = null

    const TYPE_CLASS = { 待办: 'ws-type--todo', 关注: 'ws-type--watch', 知悉: 'ws-type--info' }
    const STATUS_CLASS = { 待处理: 'ws-status--pending', 进行中: 'ws-status--progress', 已完成: 'ws-status--done', 已忽略: 'ws-status--muted' }
    const PRIORITY_CLASS = { 高: 'ws-priority--high', 中: 'ws-priority--mid', 低: 'ws-priority--low' }

    async function api(action, body = {}) {
      let res
      try {
        res = await fetch(`${API_BASE}/${action}`, {
          method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'content-type': 'application/json', [API_HEADER]: '1' },
          body: JSON.stringify(body || {}),
        })
      } catch (error) {
        throw new Error(`无法连接工作纪要服务：${error?.message || error}`)
      }
      let json = null
      try { json = await res.json() } catch {}
      if (!res.ok || !json || json.ok !== true) {
        const err = new Error((json && json.error && json.error.message) || `请求失败（HTTP ${res.status}）`)
        if (json && json.error && json.error.code) err.code = json.error.code
        throw err
      }
      return json.data
    }

    function ensureStyles() {
      if (typeof document === 'undefined') return
      const existing = document.getElementById('dsh-work-summary-style')
      if (existing) {
        if (existing.textContent !== STYLES) existing.textContent = STYLES
        return
      }
      const style = document.createElement('style')
      style.id = 'dsh-work-summary-style'
      style.textContent = STYLES
      document.head.appendChild(style)
    }

    async function pickStorageDirectory() {
      let svc = null
      try { svc = clientCtx && (clientCtx.uiWorkspace || (typeof clientCtx.get === 'function' ? clientCtx.get('uiWorkspace') : null)) } catch {}
      if (!svc || typeof svc.pickDirectory !== 'function') throw new Error('当前环境不支持目录选择器，请直接填写绝对路径')
      return await svc.pickDirectory()
    }

    function Notice({ notice, onClose }) {
      if (!notice) return null
      const tone = notice.tone || 'info'
      return h('div', { className: `ws-notice ws-notice--${tone}`, role: 'status' },
        h('span', { className: 'ws-notice-text' }, notice.text),
        onClose ? h('button', { type: 'button', className: 'ws-linkbtn', onClick: onClose, 'aria-label': '关闭提示' }, '关闭') : null)
    }

    function Modal({ title, onClose, children, footer }) {
      useEffect(() => {
        const onKey = (event) => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      return h('div', { className: 'ws-modal-backdrop', role: 'presentation', onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() } },
        h('div', { className: 'ws-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
          h('div', { className: 'ws-modal-head' }, h('h3', null, title), h('button', { type: 'button', className: 'ws-iconbtn', onClick: onClose, 'aria-label': '关闭' }, '✕')),
          h('div', { className: 'ws-modal-body' }, children),
          footer ? h('div', { className: 'ws-modal-foot' }, footer) : null))
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'ws-field' },
        h('span', { className: 'ws-field-label' }, label),
        children,
        hint ? h('span', { className: 'ws-field-hint' }, hint) : null)
    }

    function StatCard({ label, value, hint, tone }) {
      return h('div', { className: `ws-stat${tone ? ` ws-stat--${tone}` : ''}` },
        h('div', { className: 'ws-stat-value' }, String(value)),
        h('div', { className: 'ws-stat-label' }, label),
        hint ? h('div', { className: 'ws-stat-hint' }, hint) : null)
    }

    function ItemFormModal({ item, defaultDate, onClose, onDone }) {
      const editing = Boolean(item && item.id)
      const [form, setForm] = useState(editing ? {
        title: item.title || '', detail: item.detail || '', itemType: item.itemType || '待办', priority: item.priority || '中',
        due: item.due || '', people: item.people || '', remark: item.remark || '', status: item.status || '待处理',
      } : { title: '', detail: '', itemType: '待办', priority: '中', due: '', people: '', remark: '', status: '待处理' })
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const set = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }))

      const submit = async () => {
        if (!String(form.title || '').trim()) { setError('请填写事项标题'); return }
        setBusy(true); setError('')
        try {
          if (editing) {
            const patch = { title: form.title, detail: form.detail, itemType: form.itemType, priority: form.priority, due: form.due, people: form.people, remark: form.remark }
            if (form.status !== item.status) patch.status = form.status
            await api('item_update', { id: item.id, patch })
            await onDone(`已保存「${form.title}」的修改`)
          } else {
            await api('item_add', { ...form, date: defaultDate })
            await onDone(`已新增事项「${form.title}」`)
          }
          onClose()
        } catch (err) { setError(err.message || String(err)) } finally { setBusy(false) }
      }

      return h(Modal, { title: editing ? `编辑事项 ${item.id}` : '新增事项', onClose },
        h('div', { className: 'ws-formgrid' },
          h(Field, { label: '事项标题 *' }, h('input', { className: 'ws-input', value: form.title, onChange: set('title'), placeholder: '一句话说清要处理什么', autoFocus: true })),
          h('div', { className: 'ws-formrow' },
            h(Field, { label: '事项类型' }, h('select', { className: 'ws-select', value: form.itemType, onChange: set('itemType') }, ['待办', '关注', '知悉'].map((x) => h('option', { key: x, value: x }, x)))),
            h(Field, { label: '优先级' }, h('select', { className: 'ws-select', value: form.priority, onChange: set('priority') }, ['高', '中', '低'].map((x) => h('option', { key: x, value: x }, x)))),
            editing ? h(Field, { label: '状态' }, h('select', { className: 'ws-select', value: form.status, onChange: set('status') }, ['待处理', '进行中', '已完成', '已忽略'].map((x) => h('option', { key: x, value: x }, x)))) : null),
          h(Field, { label: '事项详情' }, h('textarea', { className: 'ws-textarea', rows: 5, value: form.detail, onChange: set('detail'), placeholder: '上下文、要求、依据……' })),
          h('div', { className: 'ws-formrow' },
            h(Field, { label: '相关人' }, h('input', { className: 'ws-input', value: form.people, onChange: set('people'), placeholder: '如：张翔、汤品红' })),
            h(Field, { label: '截止时间' }, h('input', { className: 'ws-input', value: form.due, onChange: set('due'), placeholder: 'YYYY-MM-DD HH:mm' }))),
          h(Field, { label: '备注' }, h('input', { className: 'ws-input', value: form.remark, onChange: set('remark'), placeholder: '可选' })),
          error ? h('div', { className: 'ws-notice ws-notice--bad' }, error) : null),
        h('div', { className: 'ws-modal-actions' },
          h('button', { type: 'button', className: 'ws-btn', onClick: onClose }, '取消'),
          h('button', { type: 'button', className: 'ws-btn ws-btn--primary', onClick: submit, disabled: busy }, busy ? '保存中…' : (editing ? '保存修改' : '新增事项'))))
    }

    function SupplementModal({ item, onClose, onDone }) {
      const [text, setText] = useState('')
      const [summary, setSummary] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const submit = async () => {
        if (!text.trim()) { setError('请填写补充内容'); return }
        setBusy(true); setError('')
        try { await api('supplement', { date: item.date, text, itemId: item.id, summary }); await onDone('补充已写入目标日期的明细与变更记录'); onClose() }
        catch (err) { setError(err.message || String(err)) } finally { setBusy(false) }
      }
      return h(Modal, { title: `补充事项 ${item.id}`, onClose },
        h('div', { className: 'ws-formgrid' },
          h('div', { className: 'ws-muted' }, `目标日期：${item.date} · ${item.title}`),
          h(Field, { label: '补充内容 *' }, h('textarea', { className: 'ws-textarea', rows: 5, value: text, onChange: (e) => setText(e.target.value), placeholder: '例如：补充进展、催办结果、后续处理记录……', autoFocus: true })),
          h(Field, { label: '总结摘要', hint: '可选，写进当日总结的变更记录' }, h('input', { className: 'ws-input', value: summary, onChange: (e) => setSummary(e.target.value) })),
          error ? h('div', { className: 'ws-notice ws-notice--bad' }, error) : null),
        h('div', { className: 'ws-modal-actions' },
          h('button', { type: 'button', className: 'ws-btn', onClick: onClose }, '取消'),
          h('button', { type: 'button', className: 'ws-btn ws-btn--primary', onClick: submit, disabled: busy }, busy ? '保存中…' : '写入补充记录')))
    }

    function SettingsPanel({ snap, onReload, onNotice }) {
      const [form, setForm] = useState({ ...(snap.settings || {}) })
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      useEffect(() => { setForm({ ...(snap.settings || {}) }) }, [snap.settings])
      const set = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }))
      const providers = (snap.llm && snap.llm.providers) || []
      const currentProvider = providers.find((p) => p.id === form.llmProvider) || null
      const models = currentProvider ? (currentProvider.models || []) : []

      const save = async () => {
        setBusy(true); setError('')
        try {
          await api('settings', {
            storageRoot: form.storageRoot, timeZone: form.timeZone, scheduleEnabled: Boolean(form.scheduleEnabled),
            scheduleTime: form.scheduleTime, llmProvider: form.llmProvider || '', llmModel: form.llmModel || '', dwsPath: form.dwsPath || '',
          })
          await onReload()
          onNotice({ tone: 'ok', text: '设置已保存。' })
        } catch (err) { setError(err.message || String(err)) } finally { setBusy(false) }
      }
      const chooseDirectory = async () => {
        try { const picked = await pickStorageDirectory(); if (picked) setForm((old) => ({ ...old, storageRoot: picked })) }
        catch (err) { setError(err.message || String(err)) }
      }

      return h('div', { className: 'ws-settings' },
        h('div', { className: 'ws-panel ws-panel--pad' },
          h('h2', { className: 'ws-section-title' }, '存储与生成设置'),
          h('p', { className: 'ws-muted' }, '工作纪要文件会保存在你选择的本地目录下的「工作纪要-YYYY-MM-DD」文件夹里。'),
          h('div', { className: 'ws-formgrid' },
            h(Field, { label: '存储根目录 *', hint: '必填；填本机已有且可读写的目录，支持 ~/ 开头。可在下方点击选择。' },
              h('div', { className: 'ws-inputrow' },
                h('input', { className: 'ws-input', value: form.storageRoot || '', onChange: set('storageRoot'), placeholder: '/Users/hupeng/Documents/工作纪要', spellCheck: false }),
                h('button', { type: 'button', className: 'ws-btn', onClick: chooseDirectory }, '选择目录…'))),
            h('div', { className: 'ws-formrow' },
              h(Field, { label: '时区' }, h('input', { className: 'ws-input', value: form.timeZone || '', onChange: set('timeZone'), placeholder: 'Asia/Shanghai' })),
              h(Field, { label: '自动生成时间' }, h('input', { className: 'ws-input', value: form.scheduleTime || '', onChange: set('scheduleTime'), placeholder: '18:30' }))),
            h('label', { className: 'ws-checkline' },
              h('input', { type: 'checkbox', checked: Boolean(form.scheduleEnabled), onChange: (e) => setForm((old) => ({ ...old, scheduleEnabled: e.target.checked })) }),
              h('span', null, '开启每日定时生成（到点后若当天尚未生成，则自动生成当天工作纪要）')),
            h('div', { className: 'ws-formrow' },
              h(Field, { label: '模型提供方', hint: '留空则使用 DSH 当前可用模型' },
                h('select', { className: 'ws-select', value: form.llmProvider || '', onChange: (e) => setForm((old) => ({ ...old, llmProvider: e.target.value, llmModel: '' })) },
                  h('option', { value: '' }, '自动选择（默认）'),
                  providers.map((p) => h('option', { key: p.id, value: p.id }, p.label || p.id)))),
              h(Field, { label: '模型' },
                h('select', { className: 'ws-select', value: form.llmModel || '', onChange: set('llmModel'), disabled: !models.length },
                  h('option', { value: '' }, models.length ? '自动使用该提供方的第一个模型' : '请先选择提供方'),
                  models.map((m) => h('option', { key: m.id, value: m.id }, m.label || m.id))))),
            h(Field, { label: 'DWS 命令路径', hint: '可选；留空自动查找 ~/.local/bin/dws' },
              h('input', { className: 'ws-input', value: form.dwsPath || '', onChange: set('dwsPath'), placeholder: '留空自动查找' })),
            error ? h('div', { className: 'ws-notice ws-notice--bad' }, error) : null,
            h('div', { className: 'ws-modal-actions ws-modal-actions--left' },
              h('button', { type: 'button', className: 'ws-btn ws-btn--primary', onClick: save, disabled: busy }, busy ? '保存中…' : '保存设置')))),

        h('div', { className: 'ws-panel ws-panel--pad' },
          h('h2', { className: 'ws-section-title' }, '运行状态'),
          h('div', { className: 'ws-kv' },
            h('div', null, h('span', { className: 'ws-kv-k' }, 'DWS 连接'), h('span', { className: `ws-dot ${snap.dws && snap.dws.authenticated ? 'ws-dot--ok' : 'ws-dot--bad'}` }), snap.dws && snap.dws.authenticated ? `已连接 · ${snap.dws.userName || ''} ${snap.dws.corpName || ''}` : `未连接${snap.dws && snap.dws.error ? '：' + snap.dws.error : (snap.dws && snap.dws.message ? '：' + snap.dws.message : '')}`),
            h('div', null, h('span', { className: 'ws-kv-k' }, '模型服务'), h('span', { className: `ws-dot ${snap.llm && snap.llm.available ? 'ws-dot--ok' : 'ws-dot--bad'}` }), snap.llm && snap.llm.available ? `可用 · ${snap.llm.selected?.provider || ''} / ${snap.llm.selected?.model || ''}` : `不可用${snap.llm && snap.llm.error ? '：' + snap.llm.error : ''}`),
            h('div', null, h('span', { className: 'ws-kv-k' }, '自动生成'), snap.scheduleEnabled ? `已开启 · 每日 ${snap.settings.scheduleTime}` : '已关闭'),
            h('div', null, h('span', { className: 'ws-kv-k' }, '当前时间'), snap.now || '')),
          h('div', { className: 'ws-help' },
            h('h3', null, '使用步骤'),
            h('ol', null,
              h('li', null, '在此设置存储根目录并保存，确认 DWS 已登录。'),
              h('li', null, '到「事项看板」点击「生成今日纪要」，或开启每日定时生成。'),
              h('li', null, '生成同一天时，旧事项会保留并去重合并；未完成事项后续会一直顺延出现在看板里。'),
              h('li', null, '看板里可手动关闭、重开、新增、编辑事项，所有改动都会写回总览.xlsx 与总结.md 的变更记录。')))))
    }

    function WorkSummaryPage() {
      const [date, setDate] = useState('')
      const [snap, setSnap] = useState(null)
      const [loading, setLoading] = useState(true)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState(null)
      const [tab, setTab] = useState('board')
      const [filters, setFilters] = useState({ q: '', status: '未完成', itemType: '', category: '', priority: '', accumulated: true })
      const [formItem, setFormItem] = useState(null)
      const [supplementItem, setSupplementItem] = useState(null)
      const [addOpen, setAddOpen] = useState(false)

      const reload = useCallback(async (day) => {
        try {
          setError('')
          const s = await api('snapshot', day ? { date: day } : {})
          setSnap(s)
          setDate((old) => old || s.today || '')
          if (!s.settings.storageRoot) setTab('settings')
          return s
        } catch (err) { setError(err.message || String(err)) } finally { setLoading(false) }
      }, [])

      useEffect(() => { ensureStyles(); reload('') }, [reload])

      const board = snap && snap.board ? snap.board : null
      const counts = (board && board.counts) || { total: 0, unfinished: 0, pending: 0, inProgress: 0, overdue: 0, todayNew: 0, completed: 0, ignored: 0, carried: 0 }
      const reports = (snap && snap.reports) || []
      const hasReport = reports.some((r) => r.date === date && !r.error)

      const visibleItems = useMemo(() => {
        const list = (board && board.items) || []
        const q = String(filters.q || '').trim().toLowerCase()
        return list.filter((item) => {
          if (filters.status === '未完成') { if (!(item.status === '待处理' || item.status === '进行中')) return false }
          else if (filters.status === '已逾期') { if (!item.isOverdue) return false }
          else if (filters.status && filters.status !== '全部' && item.status !== filters.status) return false
          if (filters.itemType && item.itemType !== filters.itemType) return false
          if (filters.category && item.category !== filters.category) return false
          if (filters.priority && item.priority !== filters.priority) return false
          if (filters.accumulated) { if (!(item.status === '待处理' || item.status === '进行中')) return false; if (String(item.firstDate || item.date || '') > date) return false }
          if (q && ![item.title, item.detail, item.people, item.source, item.remark].some((v) => String(v || '').toLowerCase().includes(q))) return false
          return true
        })
      }, [board, filters, date])

      const changeDate = async (value) => { setDate(value); await reload(value) }
      const shiftDate = async (delta) => {
        if (!date) return
        const t = new Date(`${date}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + delta)
        const next = t.toISOString().slice(0, 10); setDate(next); await reload(next)
      }

      const generate = async () => {
        setBusy('generate'); setError(''); setNotice(null)
        try {
          const result = await api('generate', { date })
          await reload(date)
          const extras = []
          if (result.stats && result.stats.newCount !== undefined) extras.push(`共 ${result.stats.total} 条事项，新增 ${result.stats.newCount} 条，重复 ${result.stats.duplicateCount} 条`)
          if (result.generationMode) extras.push(result.generationMode === 'LLM' ? '模型整理' : result.generationMode === '规则摘要' ? '规则整理（模型不可用）' : result.generationMode === '空数据' ? '空数据' : result.generationMode)
          setNotice({ tone: result.generationMode === '规则摘要' ? 'warn' : 'ok', text: `已生成 ${result.date} 工作纪要：${extras.join('；')}。${result.early ? '（当前早于 18:30，按已到达时间提前生成）' : ''}${result.warnings && result.warnings.length ? ' ' + result.warnings.join('；') : ''}` })
        } catch (err) { setError(err.message || String(err)) } finally { setBusy('') }
      }

      const changeStatus = async (item, status) => {
        setBusy(`status:${item.id}`); setError(''); setNotice(null)
        try { await api('item_status', { id: item.id, status, operator: '看板' }); await reload(date); setNotice({ tone: 'ok', text: `「${item.title}」已设为${status}` }) }
        catch (err) { setError(err.message || String(err)) } finally { setBusy('') }
      }

      const openReportFile = async (kind, label) => {
        setBusy(`open:${kind}`); setError(''); setNotice(null)
        try { await api('open_report_file', { date, kind }); setNotice({ tone: 'ok', text: `已打开 ${date} 的${label}` }) }
        catch (err) { setError(err.message || String(err)) } finally { setBusy('') }
      }

      const openBrowserPage = async () => {
        setBusy('browser-page'); setError(''); setNotice(null)
        try { const data = await api('app_url', { date }); window.open(data.url, '_blank', 'noopener,noreferrer'); setNotice({ tone: 'ok', text: '已在电脑浏览器中打开工作纪要页面' }) }
        catch (err) { setError(err.message || String(err)) } finally { setBusy('') }
      }

      const afterDone = async (text) => { await reload(date); setNotice({ tone: 'ok', text }) }
      const clearFilters = () => setFilters({ q: '', status: '全部', itemType: '', category: '', priority: '', accumulated: false })

      if (loading) return h('div', { className: 'ws-page' }, h('div', { className: 'ws-loading' }, '正在加载工作纪要…'))
      if (!snap) return h('div', { className: 'ws-page' }, h('div', { className: 'ws-notice ws-notice--bad' }, error || '无法加载工作纪要'), h('button', { className: 'ws-btn', onClick: () => reload() }, '重试'))

      return h('div', { className: tab === 'board' ? 'ws-page ws-page--board' : 'ws-page' },
        h('header', { className: 'ws-hero' },
          h('div', { className: 'ws-brand' },
            h('div', { className: 'ws-brand-mark' }, h(WorkSummaryIcon, { size: 22 })),
            h('div', null, h('div', { className: 'ws-eyebrow' }, 'WORK SUMMARY'), h('h1', { className: 'ws-title' }, '工作纪要'), h('p', { className: 'ws-sub' }, '过去 24 小时的钉钉记录，自动整理成可回顾、可跟进、可沉淀的每日工作纪要。'))),
          h('div', { className: 'ws-hero-right' },
            h('span', { className: `ws-pill ${snap.dws && snap.dws.authenticated ? 'ws-pill--ok' : 'ws-pill--bad'}`, title: (snap.dws && snap.dws.error) || '' }, snap.dws && snap.dws.authenticated ? 'DWS 已连接' : 'DWS 未连接'),
            h('span', { className: `ws-pill ${snap.llm && snap.llm.available ? 'ws-pill--ok' : 'ws-pill--bad'}` }, snap.llm && snap.llm.available ? '模型可用' : '模型不可用'),
            h('span', { className: 'ws-pill ws-pill--muted' }, `当前 ${snap.now || ''}`))),
        h('div', { className: 'ws-tabs', role: 'tablist' },
          h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'board', className: `ws-tab ${tab === 'board' ? 'ws-tab--active' : ''}`, onClick: () => setTab('board') }, '事项看板'),
          h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'settings', className: `ws-tab ${tab === 'settings' ? 'ws-tab--active' : ''}`, onClick: () => setTab('settings') }, '设置')),
        error ? h(Notice, { notice: { tone: 'bad', text: error }, onClose: () => setError('') }) : null,
        notice ? h(Notice, { notice, onClose: () => setNotice(null) }) : null,

        tab === 'settings' ? h(SettingsPanel, { snap, onReload: () => reload(date), onNotice: setNotice }) : (
          h('div', { className: 'ws-board' },
            h('div', { className: 'ws-toolbar' },
              h('div', { className: 'ws-toolbar-left' },
                h('button', { type: 'button', className: 'ws-btn', onClick: () => shiftDate(-1), title: '前一天' }, '‹'),
                h('input', { type: 'date', className: 'ws-dateinput', value: date, onChange: (e) => changeDate(e.target.value), 'aria-label': '看板日期' }),
                h('button', { type: 'button', className: 'ws-btn', onClick: () => shiftDate(1), title: '后一天' }, '›'),
                h('button', { type: 'button', className: 'ws-btn', onClick: () => changeDate(snap.today) }, '今天'),
                h('button', { type: 'button', className: 'ws-btn', onClick: () => reload(date) }, '刷新')),
              h('div', { className: 'ws-toolbar-right' },
                h('button', { type: 'button', className: 'ws-btn ws-btn--page', onClick: openBrowserPage, disabled: busy === 'browser-page', title: '在电脑的浏览器中打开完整的工作纪要页面' }, busy === 'browser-page' ? '正在打开…' : '在电脑浏览器打开'),
                h('button', { type: 'button', className: 'ws-btn', onClick: () => setAddOpen(true) }, '＋ 新增事项'),
                h('button', { type: 'button', className: 'ws-btn ws-btn--primary', onClick: generate, disabled: busy === 'generate' }, busy === 'generate' ? '正在生成…' : '生成今日纪要'))),

            snap.settings.storageRoot ? h('div', { className: 'ws-files', role: 'group', 'aria-label': '当日总结文件' },
              h('span', { className: 'ws-files-title' }, '当日总结文件'),
              [['overview', '总览.xlsx'], ['summary', '总结.md'], ['detail', '明细.md']].map(([kind, label]) => h('button', {
                type: 'button', className: 'ws-filebtn', key: kind,
                disabled: !hasReport || busy === `open:${kind}`,
                title: hasReport ? `用默认应用打开 ${date} 的${label}` : `${date} 尚未生成工作纪要`,
                onClick: () => openReportFile(kind, label),
              }, busy === `open:${kind}` ? '正在打开…' : label)),
              hasReport ? null : h('span', { className: 'ws-files-hint' }, '当日纪要尚未生成')) : null,

            !snap.settings.storageRoot ? h('div', { className: 'ws-empty ws-empty--big' },
              h('div', { className: 'ws-empty-icon' }, '📁'), h('div', { className: 'ws-empty-title' }, '还没有选择存储目录'),
              h('p', null, '请先到「设置」里选择一个你指定的本地文件夹，工作纪要的三份文件会保存在那里。'),
              h('button', { type: 'button', className: 'ws-btn ws-btn--primary', onClick: () => setTab('settings') }, '去设置存储目录')) : null,

            snap.settings.storageRoot ? h('div', { className: 'ws-stats' },
              h(StatCard, { label: '未完成（历史累计）', value: counts.unfinished, tone: 'primary', hint: counts.carried ? `其中顺延 ${counts.carried} 条` : '' }),
              h(StatCard, { label: '待处理', value: counts.pending }),
              h(StatCard, { label: '进行中', value: counts.inProgress }),
              h(StatCard, { label: '已逾期', value: counts.overdue, tone: counts.overdue ? 'danger' : '' }),
              h(StatCard, { label: '今日新增', value: counts.todayNew }),
              h(StatCard, { label: '已完成', value: counts.completed, tone: 'ok' }),
              h(StatCard, { label: '事项总数', value: counts.total }),
              h(StatCard, { label: '已忽略', value: counts.ignored })) : null,

            snap.settings.storageRoot ? h('div', { className: 'ws-layout' },
              h('main', { className: 'ws-maincol' },
                h('section', { className: 'ws-panel' },
                  h('div', { className: 'ws-panel-head' },
                    h('div', null, h('h2', { className: 'ws-section-title' }, `我的事项 · ${date}`), h('p', { className: 'ws-muted' }, '这里是与你相关的所有事项（待办 / 关注 / 知悉）。历史未完成会一直顺延显示，可手动关闭、重开或新增。')),
                    h('div', { className: 'ws-resultcount' }, `显示 ${visibleItems.length} / ${counts.total}`)),
                  h('div', { className: 'ws-filters' },
                    h('input', { className: 'ws-input ws-search', value: filters.q, onChange: (e) => setFilters((f) => ({ ...f, q: e.target.value })), placeholder: '搜索标题、详情、相关人、来源…', 'aria-label': '搜索事项' }),
                    h('select', { className: 'ws-select', value: filters.status, onChange: (e) => setFilters((f) => ({ ...f, status: e.target.value, accumulated: e.target.value === '未完成' ? f.accumulated : false })), 'aria-label': '状态' },
                      ['未完成', '全部', '待处理', '进行中', '已完成', '已忽略', '已逾期'].map((v) => h('option', { key: v, value: v }, v))),
                    h('select', { className: 'ws-select', value: filters.itemType, onChange: (e) => setFilters((f) => ({ ...f, itemType: e.target.value })), 'aria-label': '事项类型' },
                      h('option', { value: '' }, '全部类型'), ['待办', '关注', '知悉'].map((v) => h('option', { key: v, value: v }, v))),
                    h('select', { className: 'ws-select', value: filters.category, onChange: (e) => setFilters((f) => ({ ...f, category: e.target.value })), 'aria-label': '来源类别' },
                      h('option', { value: '' }, '全部来源'), ['会议', '私聊', '群聊', '手动'].map((v) => h('option', { key: v, value: v }, v))),
                    h('select', { className: 'ws-select', value: filters.priority, onChange: (e) => setFilters((f) => ({ ...f, priority: e.target.value })), 'aria-label': '优先级' },
                      h('option', { value: '' }, '全部优先级'), ['高', '中', '低'].map((v) => h('option', { key: v, value: v }, v))),
                    h('label', { className: 'ws-checkline ws-checkline--small' }, h('input', { type: 'checkbox', checked: filters.accumulated, onChange: (e) => setFilters((f) => ({ ...f, accumulated: e.target.checked })) }), '只看截至当日未完成'),
                    h('button', { type: 'button', className: 'ws-linkbtn', onClick: clearFilters }, '重置筛选')),
                  (board && board.errors && board.errors.length) ? h('div', { className: 'ws-notice ws-notice--warn' }, board.errors.map((e) => `读取 ${e.date || '档案'} 失败：${e.error}`).join('；')) : null,
                  visisbleEmpty(visibleItems.length, counts.total) ? h('div', { className: 'ws-empty' }, h('div', { className: 'ws-empty-title' }, counts.total ? '没有符合筛选条件的事项' : '还没有事项'), h('p', null, counts.total ? '试试清空搜索或选择「全部」。' : '点击右上角「生成今日纪要」整理过去 24 小时的记录，或点「新增事项」手动记录。')) : null,
                  visibleItems.length ? h('div', { className: 'ws-table', role: 'region', 'aria-label': '事项列表，可左右滑动查看全部列', tabIndex: 0 },
                    h('div', { className: 'ws-scrollhint' }, '← 左右滑动查看完整表格 →'),
                    h('div', { className: 'ws-thead' }, ['类型', '事项', '相关人 · 来源', '所属日期', '状态', '优先级', '截止', '操作'].map((label) => h('div', { key: label, className: label === '操作' ? 'ws-th ws-th--ops' : 'ws-th' }, label))),
                    visibleItems.map((item) => h('div', { className: 'ws-row', key: item.id },
                      h('div', { className: 'ws-cell' }, h('span', { className: `ws-type ${TYPE_CLASS[item.itemType] || ''}` }, item.itemType || '—')),
                      h('div', { className: 'ws-cell ws-cell--main' },
                        h('div', { className: 'ws-rowtitle' }, item.title || '（无标题）', item.isCarried ? h('span', { className: 'ws-tag ws-tag--carry' }, `顺延 ${item.carryDays} 天`) : null, item.isOverdue ? h('span', { className: 'ws-tag ws-tag--overdue' }, '已逾期') : null, item.date === date ? h('span', { className: 'ws-tag ws-tag--new' }, '当日') : null),
                        item.detail ? h('details', { className: 'ws-detail' }, h('summary', null, item.detail.length > 70 ? item.detail.slice(0, 70) + '…' : item.detail), h('div', { className: 'ws-detail-full' }, item.detail)) : null,
                        item.sourceLink ? h('a', { className: 'ws-srclink', href: item.sourceLink, target: '_blank', rel: 'noopener noreferrer' }, '查看来源 ↗') : null,
                        item.operations && item.operations.length ? h('details', { className: 'ws-ops' }, h('summary', null, `操作记录 ${item.operations.length} 条`), h('ul', null, item.operations.slice(-6).map((op, i) => h('li', { key: i }, `${op.time || ''} · ${op.type || ''} · ${op.content || ''}`)))) : null),
                      h('div', { className: 'ws-cell ws-cell--small' }, h('div', null, item.people || '—'), h('div', { className: 'ws-muted' }, item.source || '')),
                      h('div', { className: 'ws-cell ws-cell--small' }, item.firstDate || item.date || '—'),
                      h('div', { className: 'ws-cell' }, h('span', { className: `ws-status ${STATUS_CLASS[item.status] || ''}` }, item.status || '—')),
                      h('div', { className: 'ws-cell' }, h('span', { className: `ws-priority ${PRIORITY_CLASS[item.priority] || ''}` }, item.priority || '—')),
                      h('div', { className: 'ws-cell ws-cell--small' }, item.due || '—'),
                      h('div', { className: 'ws-cell ws-actions ws-cell--ops' },
                        h('button', { type: 'button', className: 'ws-smallbtn', onClick: () => setFormItem(item) }, '编辑'),
                        (item.status === '待处理' || item.status === '进行中') ? h('button', { type: 'button', className: 'ws-smallbtn', disabled: busy === `status:${item.id}`, onClick: () => changeStatus(item, '已完成') }, '完成') : null,
                        (item.status === '待处理' || item.status === '进行中') ? h('button', { type: 'button', className: 'ws-smallbtn', disabled: busy === `status:${item.id}`, onClick: () => changeStatus(item, '已忽略') }, '忽略') : null,
                        (item.status === '已完成' || item.status === '已忽略') ? h('button', { type: 'button', className: 'ws-smallbtn', disabled: busy === `status:${item.id}`, onClick: () => changeStatus(item, '待处理') }, '重开') : null,
                        h('button', { type: 'button', className: 'ws-smallbtn', onClick: () => setSupplementItem(item) }, '补充')))
                    )) : null,
                  h('div', { className: 'ws-footnote' }, '说明：操作记录会写入对应日期的 总览.xlsx 与 总结.md；跨日操作还会追加到今天的变更记录。状态：待处理 / 进行中 / 已完成 / 已忽略。'))),
              h('aside', { className: 'ws-aside' },
                h('section', { className: 'ws-panel ws-panel--pad' },
                  h('h2', { className: 'ws-section-title' }, '历史纪要'),
                  reports.length ? reports.map((r) => h('button', { type: 'button', key: r.date, className: `ws-dateitem ${r.date === date ? 'ws-dateitem--active' : ''}`, onClick: () => changeDate(r.date) },
                    h('span', { className: 'ws-dateitem-date' }, r.date),
                    h('span', { className: 'ws-dateitem-meta' }, r.error ? `读取失败：${r.error}` : `未完成 ${r.unfinished} · 共 ${r.total} 条`),
                    h('span', { className: 'ws-dateitem-sub' }, r.generatedAt ? `生成于 ${r.generatedAt} · ${r.generationStatus || ''}` : ''))) : h('p', { className: 'ws-muted' }, '还没有历史纪要。'),
                  h('p', { className: 'ws-muted' }, snap.settings.storageRoot ? `存储根目录：${snap.settings.storageRoot}` : '尚未设置存储目录')),
                h('section', { className: 'ws-panel ws-panel--pad' },
                  h('h2', { className: 'ws-section-title' }, '最近生成'),
                  snap.lastResult ? h('div', { className: 'ws-lastresult' },
                    h('div', null, snap.lastResult.ok ? '✓ 成功' : '✕ 失败', ` · ${snap.lastResult.date || ''}`),
                    h('div', { className: 'ws-muted' }, snap.lastResult.at || snap.lastResult.error || ''),
                    snap.lastResult.ok ? h('div', { className: 'ws-muted' }, `新增 ${snap.lastResult.newCount || 0} · 共 ${snap.lastResult.total || 0} 条 · ${snap.lastResult.mode || ''}`) : null) : h('p', { className: 'ws-muted' }, '本次会话还没有生成记录。'),
                  h('button', { type: 'button', className: 'ws-linkbtn', onClick: generate, disabled: busy === 'generate' }, '重新生成今日纪要') ))) : null,

            addOpen ? h(ItemFormModal, { item: null, defaultDate: date, onClose: () => setAddOpen(false), onDone: afterDone }) : null,
            formItem ? h(ItemFormModal, { item: formItem, defaultDate: date, onClose: () => setFormItem(null), onDone: afterDone }) : null,
            supplementItem ? h(SupplementModal, { item: supplementItem, onClose: () => setSupplementItem(null), onDone: afterDone }) : null)
      ))
    }

    function visisbleEmpty(visibleCount, totalCount) { return visibleCount === 0 && totalCount >= 0 }

    const STYLES = `
.ws-page { width: 100%; max-width: 1440px; margin: 0 auto; box-sizing: border-box; color: var(--dsw-alias-label-primary, #1f2329); font-size: 13px; line-height: 1.55; padding: 28px 32px 56px; flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; scrollbar-width: thin; container-type: inline-size; container-name: ws-page; }
.ws-page--board { display: flex; flex-direction: column; overflow-y: hidden; }
.ws-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; padding: 6px 2px 16px; }
.ws-brand { display: flex; gap: 12px; align-items: flex-start; }
.ws-brand-mark { width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex: 0 0 auto; font-size: 21px; font-weight: 700; color: #fff; background: #2563eb; box-shadow: 0 2px 10px rgba(37,99,235,.28); }
.ws-eyebrow { font-size: 10px; letter-spacing: .14em; font-weight: 700; color: #64748b; }
.ws-title { margin: 1px 0 3px; font-size: 24px; font-weight: 700; letter-spacing: -.01em; }
.ws-sub { margin: 0; color: #64748b; font-size: 13px; }
.ws-hero-right { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.ws-pill { display: inline-flex; align-items: center; font-size: 11px; padding: 3px 9px; border-radius: 999px; background: #eef2f7; color: #475569; white-space: nowrap; }
.ws-pill--ok { color: #166534; background: #dcfce7; } .ws-pill--bad { color: #991b1b; background: #fee2e2; } .ws-pill--muted { color: #64748b; }
.ws-tabs { display: flex; gap: 4px; border-bottom: 1px solid rgba(100,116,139,.22); margin-bottom: 16px; }
.ws-tab { border: 0; background: transparent; padding: 8px 15px 9px; cursor: pointer; font-size: 13px; color: #64748b; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.ws-tab--active { color: #2563eb; border-bottom-color: #2563eb; font-weight: 600; }
.ws-board { display: flex; flex-direction: column; gap: 16px; flex: 1 1 auto; min-height: 0; }
.ws-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 10px 12px; border: 1px solid rgba(100,116,139,.16); border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 2%, transparent); }
.ws-toolbar-left, .ws-toolbar-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ws-files { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 12px; border: 1px solid rgba(37,99,235,.16); border-radius: 12px; background: color-mix(in srgb, #2563eb 4%, transparent); }
.ws-files-title { font-size: 12px; font-weight: 600; color: #475569; margin-right: 2px; }
.ws-filebtn { border: 1px solid rgba(37,99,235,.3); background: var(--dsw-alias-bg-base, #fff); color: #1d4ed8; border-radius: 8px; padding: 5px 11px; min-height: 28px; box-sizing: border-box; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.ws-filebtn:hover:not(:disabled) { background: #2563eb; border-color: #2563eb; color: #fff; }
.ws-filebtn:focus-visible { outline: 2px solid rgba(37,99,235,.55); outline-offset: 2px; }
.ws-filebtn:disabled { opacity: .45; cursor: default; }
.ws-files-hint { color: #64748b; font-size: 11px; }
.ws-dateinput { border: 1px solid rgba(100,116,139,.3); border-radius: 8px; padding: 6px 9px; font-size: 13px; background: transparent; color: inherit; min-height: 30px; box-sizing: border-box; }
.ws-btn { border: 1px solid rgba(100,116,139,.32); background: transparent; color: inherit; border-radius: 8px; padding: 6px 12px; min-height: 30px; box-sizing: border-box; font-size: 12px; cursor: pointer; white-space: nowrap; }
.ws-btn:hover { background: rgba(100,116,139,.08); } .ws-btn:disabled { opacity: .5; cursor: default; }
.ws-btn--primary { background: #2563eb; border-color: #2563eb; color: #fff; font-weight: 600; } .ws-btn--primary:hover { background: #1d4ed8; }
.ws-btn:focus-visible, .ws-linkbtn:focus-visible, .ws-smallbtn:focus-visible, .ws-dateitem:focus-visible { outline: 2px solid rgba(37,99,235,.55); outline-offset: 2px; }
.ws-linkbtn { border: 0; background: none; padding: 0; cursor: pointer; color: #2563eb; font-size: 12px; }
.ws-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 10px; }
.ws-stat { border: 1px solid rgba(100,116,139,.2); border-radius: 12px; padding: 12px 14px 10px; background: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 3%, transparent); min-width: 0; }
.ws-stat-value { font-size: 24px; font-weight: 700; line-height: 1.15; font-variant-numeric: tabular-nums; }
.ws-stat-label { color: #64748b; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ws-stat-hint { font-size: 11px; color: #64748b; margin-top: 2px; }
.ws-stat--primary .ws-stat-value { color: #2563eb; } .ws-stat--danger .ws-stat-value { color: #dc2626; } .ws-stat--ok .ws-stat-value { color: #16a34a; }
.ws-layout { display: grid; grid-template-columns: minmax(0, 1fr) 252px; gap: 16px; align-items: stretch; flex: 1 1 auto; min-height: 0; }
.ws-maincol, .ws-aside { min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.ws-maincol { min-height: 0; }
.ws-maincol > .ws-panel { display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; }
.ws-panel { border: 1px solid rgba(100,116,139,.22); border-radius: 14px; background: var(--dsw-alias-bg-base, #fff); overflow: hidden; box-shadow: 0 1px 2px rgba(15,23,42,.04), 0 4px 16px rgba(15,23,42,.03); }
.ws-panel--pad { padding: 16px 18px; } .ws-panel-head { display: flex; justify-content: space-between; align-items: flex-start; padding: 16px 18px 6px; gap: 10px; }
.ws-section-title { margin: 0 0 4px; font-size: 14px; font-weight: 700; }
.ws-muted { color: #64748b; font-size: 11px; margin: 0; }
.ws-resultcount { font-size: 11px; color: #64748b; white-space: nowrap; padding-top: 4px; }
.ws-filters { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 10px 18px 14px; }
.ws-input, .ws-select, .ws-textarea { border: 1px solid rgba(100,116,139,.32); border-radius: 7px; padding: 5px 8px; font: inherit; color: inherit; background: var(--dsw-alias-bg-base, #fff); box-sizing: border-box; }
.ws-input:focus, .ws-select:focus, .ws-textarea:focus { outline: 2px solid rgba(37,99,235,.22); border-color: #2563eb; }
.ws-search { min-width: 240px; flex: 1 1 220px; }
.ws-checkline { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.ws-checkline--small { font-size: 11px; margin: 0 2px; }
.ws-table { border-top: 1px solid rgba(100,116,139,.18); flex: 1 1 auto; min-height: 0; max-height: calc(100vh - 560px); overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(100,116,139,.35) transparent; }
.ws-table::-webkit-scrollbar { height: 10px; } .ws-table::-webkit-scrollbar-thumb { background: rgba(100,116,139,.3); border-radius: 999px; border: 2px solid transparent; background-clip: padding-box; }
.ws-table:focus-visible { outline: 2px solid rgba(37,99,235,.35); outline-offset: -2px; }
.ws-scrollhint { display: none; position: sticky; left: 0; padding: 8px 18px 0; color: #64748b; font-size: 11px; }
.ws-thead, .ws-row { display: grid; grid-template-columns: 48px minmax(300px, 1fr) 120px 86px 62px 58px 96px 156px; gap: 8px; align-items: start; padding: 10px 18px; min-width: 1000px; box-sizing: border-box; }
.ws-thead { position: sticky; top: 0; z-index: 3; background: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 4%, var(--dsw-alias-bg-base, #fff)); color: #64748b; font-size: 11px; font-weight: 600; }
.ws-row { border-top: 1px solid rgba(100,116,139,.12); font-size: 12px; } .ws-row:hover { background: color-mix(in srgb, #2563eb 3%, transparent); }
.ws-cell { min-width: 0; overflow-wrap: anywhere; } .ws-cell--main { min-width: 0; } .ws-cell--small { font-size: 11px; color: #475569; padding-top: 1px; }
.ws-cell--ops { position: sticky; right: 0; z-index: 1; background: var(--dsw-alias-bg-base, #fff); box-shadow: -10px 0 12px -12px rgba(15,23,42,.5); }
.ws-row:hover .ws-cell--ops { background: color-mix(in srgb, #2563eb 3%, var(--dsw-alias-bg-base, #fff)); }
.ws-thead .ws-th--ops { position: sticky; right: 0; z-index: 2; background: color-mix(in srgb, var(--dsw-alias-label-primary, #1f2329) 4%, var(--dsw-alias-bg-base, #fff)); }
.ws-rowtitle { font-size: 13px; font-weight: 600; line-height: 1.4; }
.ws-detail { margin-top: 3px; color: #475569; font-size: 11px; } .ws-detail summary { cursor: pointer; } .ws-detail-full { white-space: pre-wrap; margin-top: 5px; padding: 7px 9px; border-left: 3px solid #cbd5e1; background: #f8fafc; border-radius: 0 5px 5px 0; color: #334155; }
.ws-srclink { display: inline-block; font-size: 11px; color: #2563eb; text-decoration: none; margin-top: 3px; }
.ws-ops { font-size: 10px; color: #64748b; margin-top: 3px; } .ws-ops ul { margin: 4px 0 0; padding-left: 14px; }
.ws-type { display: inline-block; font-size: 11px; padding: 2px 6px; border-radius: 5px; font-weight: 600; white-space: nowrap; }
.ws-type--todo { background: #dbeafe; color: #1d4ed8; } .ws-type--watch { background: #ede9fe; color: #6d28d9; } .ws-type--info { background: #f1f5f9; color: #475569; }
.ws-status { font-size: 11px; white-space: nowrap; } .ws-status--pending { color: #b45309; } .ws-status--progress { color: #2563eb; } .ws-status--done { color: #16a34a; } .ws-status--muted { color: #94a3b8; }
.ws-priority { font-size: 11px; font-weight: 600; } .ws-priority--high { color: #dc2626; } .ws-priority--mid { color: #b45309; } .ws-priority--low { color: #64748b; }
.ws-tag { display: inline-block; margin-left: 5px; padding: 1px 5px; border-radius: 4px; font-size: 10px; font-weight: 500; vertical-align: 1px; }
.ws-tag--carry { background: #fef3c7; color: #92400e; } .ws-tag--overdue { background: #fee2e2; color: #b91c1c; } .ws-tag--new { background: #dcfce7; color: #166534; }
.ws-actions { display: flex; flex-wrap: nowrap; align-items: flex-start; gap: 4px; }
.ws-smallbtn { border: 1px solid rgba(100,116,139,.25); background: transparent; color: #475569; border-radius: 6px; padding: 3px 7px; min-height: 24px; font-size: 11px; cursor: pointer; white-space: nowrap; } .ws-smallbtn:hover { background: #2563eb; color: #fff; border-color: #2563eb; }
.ws-footnote { padding: 10px 18px 14px; color: #94a3b8; font-size: 10px; }
.ws-empty { padding: 30px 16px; text-align: center; color: #64748b; } .ws-empty--big { border: 1px dashed rgba(100,116,139,.35); border-radius: 12px; margin-top: 10px; } .ws-empty-icon { font-size: 28px; } .ws-empty-title { font-weight: 700; color: var(--dsw-alias-label-primary, #1f2329); font-size: 15px; margin: 4px 0; }
.ws-dateitem { display: block; width: 100%; text-align: left; border: 0; border-left: 3px solid transparent; background: transparent; padding: 7px 9px; cursor: pointer; border-radius: 0 6px 6px 0; color: inherit; } .ws-dateitem:hover { background: rgba(37,99,235,.06); } .ws-dateitem--active { border-left-color: #2563eb; background: rgba(37,99,235,.08); }
.ws-dateitem-date { display: block; font-weight: 600; font-size: 12px; } .ws-dateitem-meta { display: block; font-size: 11px; color: #64748b; } .ws-dateitem-sub { display: block; font-size: 10px; color: #94a3b8; }
.ws-lastresult { font-size: 12px; margin-bottom: 8px; }
.ws-notice { display: flex; gap: 8px; align-items: center; justify-content: space-between; padding: 7px 11px; border-radius: 8px; font-size: 12px; margin-bottom: 8px; }
.ws-notice--ok { background: #dcfce7; color: #166534; } .ws-notice--warn { background: #fef3c7; color: #92400e; } .ws-notice--bad { background: #fee2e2; color: #991b1b; } .ws-notice--info { background: #e0f2fe; color: #0369a1; }
.ws-loading { padding: 40px; text-align: center; color: #64748b; }
.ws-settings { display: flex; flex-direction: column; gap: 12px; }
.ws-formgrid { display: flex; flex-direction: column; gap: 10px; }
.ws-field { display: flex; flex-direction: column; gap: 3px; } .ws-field-label { font-size: 12px; font-weight: 600; } .ws-field-hint { font-size: 10px; color: #64748b; }
.ws-formrow { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.ws-inputrow { display: flex; gap: 6px; } .ws-inputrow .ws-input { flex: 1; min-width: 0; }
.ws-textarea { resize: vertical; }
.ws-help { margin-top: 14px; font-size: 12px; color: #475569; } .ws-help h3 { font-size: 12px; margin: 0 0 4px; } .ws-help ol { margin: 0; padding-left: 18px; }
.ws-kv { display: flex; flex-direction: column; gap: 7px; font-size: 12px; } .ws-kv-k { display: inline-block; width: 68px; color: #64748b; font-size: 11px; }
.ws-dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin: 0 4px 1px 0; } .ws-dot--ok { background: #16a34a; } .ws-dot--bad { background: #dc2626; }
.ws-modal-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.42); display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 20px; box-sizing: border-box; }
.ws-modal { width: min(660px, 96vw); max-height: 90vh; overflow: auto; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #1f2329); border-radius: 13px; box-shadow: 0 24px 70px rgba(15,23,42,.28); }
.ws-modal-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid rgba(100,116,139,.2); } .ws-modal-head h3 { margin: 0; font-size: 15px; }
.ws-iconbtn { border: 0; background: none; font-size: 16px; cursor: pointer; color: #64748b; } .ws-modal-body { padding: 14px 18px; } .ws-modal-foot { padding: 10px 18px; border-top: 1px solid rgba(100,116,139,.2); }
.ws-modal-actions { display: flex; justify-content: flex-end; gap: 7px; padding-top: 4px; } .ws-modal-actions--left { justify-content: flex-start; }
@container ws-page (max-width: 1310px) { .ws-scrollhint { display: block; } }
@container ws-page (max-width: 760px) { .ws-hero { flex-direction: column; } .ws-formrow { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 760px) { .ws-page { padding: 18px 16px 40px; } .ws-panel-head { padding: 14px 14px 4px; } .ws-filters { padding: 8px 14px 12px; } .ws-thead, .ws-row { padding-left: 14px; padding-right: 14px; } }
`

    return {
      name: 'dsh-work-summary-client',
      WorkSummaryPage,
      inject: ['slots', 'uiWorkspace'],
      apply(ctx) {
        clientCtx = ctx
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: 'work-summary' }, WorkSummaryPage))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: 'work-summary', order: 31, label: () => '工作纪要' }, WorkSummaryIcon))
        ctx.slots.inject('plugins.tab', () => ctx.slots.register({ name: 'plugins.tab', id: 'work-summary', order: 31, label: () => '工作纪要' }, WorkSummaryPage))
      },
    }

    function WorkSummaryIcon({ size = 20 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('rect', { x: 3, y: 4, width: 18, height: 17, rx: 3 }),
        h('path', { d: 'M8 3v3M16 3v3M3 9h18' }),
        h('path', { d: 'M8 13h8M8 17h5' }),
        h('path', { d: 'M16.5 15.5l1.5 1.5 3-3' }))
    }
  },
})
