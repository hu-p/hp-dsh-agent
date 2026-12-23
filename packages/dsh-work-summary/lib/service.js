import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  WorkSummaryError, addDays, dateKeyAt, formatDateTimeAt, reportWindow, validDateKey, clone, truncateText,
  zonedParts, zonedDateTimeToDate,
} from './common.js';
import { collectWindowData, getDwsAuthStatus, resolveDwsBin } from './dws.js';
import { buildAnalysisPrompt, buildFallbackAnalysis, extractJsonObject, normalizeAnalysis } from './analysis.js';
import {
  CATEGORIES, ITEM_TYPES, PRIORITIES, STATUSES, blankItem, countStats, fingerprintOf, nextItemId,
  normalizeTitle,
} from './model.js';
import {
  FILE_NAMES, appendDetailSupplement, appendSummaryChange, assertWritableRoot, listReportDates, listReportSummaries, readMarkdownFile,
  readReportFiles, reportDirPath, writeMarkdownFile, writeReportFiles, writeReportBundle,
} from './report-store.js';
import { renderDetailMarkdown, renderSummaryMarkdown, changeSummaryText } from './markdown.js';

function isBlank(value) { return value === undefined || value === null || value === ''; }
function containsInvalid(value) { return typeof value === 'string' && value.trim().length === 0; }
function str(value) { return value === undefined || value === null ? '' : String(value).trim(); }

function daysBetween(fromKey, toKey) {
  if (!validDateKey(fromKey) || !validDateKey(toKey)) return 0;
  const a = Date.UTC(...fromKey.split('-').map((x, i) => i === 1 ? Number(x) - 1 : Number(x)));
  const b = Date.UTC(...toKey.split('-').map((x, i) => i === 1 ? Number(x) - 1 : Number(x)));
  return Math.round((b - a) / 86400000);
}

function parseDueTimestamp(due, timeZone) {
  const text = str(due);
  if (!text) return null;
  const m = text.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}):(\d{2}))?$/);
  if (m && validDateKey(m[1])) return zonedDateTimeToDate(m[1], Number(m[2] ?? '23'), Number(m[3] ?? '59'), timeZone).getTime();
  const time = Date.parse(text);
  return Number.isNaN(time) ? null : time;
}

function decorateItem(item, selectedDate, now, timeZone) {
  const baseDate = item.firstDate || item.date || selectedDate;
  const alive = item.status === '待处理' || item.status === '进行中';
  const dueTs = parseDueTimestamp(item.due, timeZone);
  return {
    ...item,
    firstDate: baseDate,
    carryDays: Math.max(0, daysBetween(baseDate, selectedDate)),
    isCarried: alive && baseDate < selectedDate,
    isOverdue: alive && dueTs !== null && dueTs < now.getTime(),
    isDueToday: alive && dueTs !== null && dateKeyAt(new Date(dueTs), timeZone) === selectedDate,
  };
}

function sortBoardItems(items) {
  const pri = { 高: 0, 中: 1, 低: 2 };
  const st = { 待处理: 0, 进行中: 1, 已完成: 2, 已忽略: 3 };
  return [...items].sort((a, b) => (st[a.status] ?? 9) - (st[b.status] ?? 9)
    || (pri[a.priority] ?? 9) - (pri[b.priority] ?? 9)
    || String(a.due || '9999').localeCompare(String(b.due || '9999'))
    || String(a.firstDate || '').localeCompare(String(b.firstDate || ''))
    || String(a.id || '').localeCompare(String(b.id || '')));
}

export class WorkSummaryService {
  constructor({ store, ctx, now, config } = {}) {
    this.store = store;
    this.ctx = ctx;
    this.now = typeof now === 'function' ? now : () => (now ? new Date(now) : new Date());
    this.config = config || {};
    this._generationQueue = Promise.resolve();
    this._schedulerRunning = false;
  }

  _get(name) {
    if (!this.ctx) return undefined;
    try { return typeof this.ctx.get === 'function' ? this.ctx.get(name) : this.ctx[name]; } catch { return undefined; }
  }

  _now() { return this.now(); }

  _nowText(date) {
    return formatDateTimeAt(date || this._now(), this.store.state.settings.timeZone || 'Asia/Shanghai');
  }

  _settings() { return this.store.state.settings; }

  _requireRoot() {
    const root = str(this._settings().storageRoot);
    if (!root) throw new WorkSummaryError('ROOT_NOT_SET', '请先在设置中选择存储目录。');
    try { return assertWritableRoot(root); } catch (error) {
      if (error instanceof WorkSummaryError && error.code === 'SETTINGS_INVALID') {
        const message = String(error.message || '').replace('存储目录不存在：', '').replace('存储路径不是文件夹：', '').replace('存储目录不可读写：', '');
        throw new WorkSummaryError('ROOT_UNWRITABLE', `存储目录不可用（${message}）。请在设置中重新选择可读写目录。`);
      }
      throw error;
    }
  }

  async updateSettings(patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new WorkSummaryError('SETTINGS_INVALID', '设置参数格式无效');
    return this.store.transact((state) => {
      const next = { ...state.settings };
      if ('storageRoot' in patch) {
        let root = str(patch.storageRoot);
        if (root.startsWith('~/')) root = path.join(os.homedir(), root.slice(2));
        if (root) {
          root = path.resolve(root);
          try { assertWritableRoot(root); } catch (error) { throw error; }
        }
        next.storageRoot = root;
      }
      if ('timeZone' in patch) {
        const tz = str(patch.timeZone) || 'Asia/Shanghai';
        try { new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date()); } catch { throw new WorkSummaryError('SETTINGS_INVALID', `无效的时区：${tz}`); }
        next.timeZone = tz;
      }
      if ('scheduleEnabled' in patch) {
        if (typeof patch.scheduleEnabled !== 'boolean') throw new WorkSummaryError('SETTINGS_INVALID', 'scheduleEnabled 必须是布尔值');
        next.scheduleEnabled = patch.scheduleEnabled;
      }
      if ('scheduleTime' in patch) {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(str(patch.scheduleTime))) throw new WorkSummaryError('SETTINGS_INVALID', '自动生成时间格式应为 HH:mm');
        next.scheduleTime = str(patch.scheduleTime);
      }
      for (const key of ['llmProvider', 'llmModel', 'dwsPath']) if (key in patch) next[key] = str(patch[key]);
      state.settings = next;
      return clone(next);
    });
  }

  async _getLlmChoices() {
    const llm = this._get('llm');
    if (!llm) return { available: false, providers: [], selected: null, error: 'DSH llm 服务不可用' };
    let raw;
    try { raw = await llm.listProviders(); } catch (error) { return { available: false, providers: [], selected: null, error: `读取模型提供方失败：${error?.message || error}` }; }
    const providers = [];
    for (const entry of Array.isArray(raw) ? raw : []) {
      const id = typeof entry === 'string' ? entry : String(entry?.id ?? entry?.provider ?? entry?.name ?? '');
      if (!id) continue;
      let modelsRaw = [];
      try { modelsRaw = typeof llm.listModels === 'function' ? await llm.listModels(id) : (entry.models || []); }
      catch (error) { providers.push({ id, label: String(entry?.displayName ?? entry?.name ?? id), models: [], error: String(error?.message || error) }); continue; }
      const models = (Array.isArray(modelsRaw) ? modelsRaw : []).map((model) => {
        if (typeof model === 'string') return { id: model, label: model };
        const mid = String(model?.id ?? model?.model ?? model?.name ?? '');
        return { id: mid, label: String(model?.displayName ?? model?.label ?? model?.name ?? model?.id ?? mid) };
      }).filter((m) => m.id);
      providers.push({ id, label: String(entry?.displayName ?? entry?.label ?? entry?.name ?? id), models });
    }
    const settings = this._settings();
    const chosenProvider = providers.find((p) => p.id === settings.llmProvider) || providers.find((p) => p.models.length > 0) || providers[0] || null;
    const chosenModel = chosenProvider?.models.find((m) => m.id === settings.llmModel) || chosenProvider?.models[0] || null;
    return { available: Boolean(chosenProvider && chosenModel), providers, selected: chosenProvider && chosenModel ? { provider: chosenProvider.id, model: chosenModel.id } : null };
  }

  async _llmText({ system, user }) {
    const llm = this._get('llm');
    if (!llm) throw new WorkSummaryError('LLM_UNAVAILABLE', 'DSH 的 llm 服务不可用，无法调用模型生成汇总。');
    const choices = await this._getLlmChoices();
    if (!choices.available || !choices.selected) throw new WorkSummaryError('LLM_UNAVAILABLE', '没有可用的模型提供方或模型。请在 DSH 中配置可用的 llm provider/model。');
    const { provider, model } = choices.selected;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.llmTimeoutMs || 180000);
    let text = '';
    let finishReason = null;
    try {
      const stream = llm.stream({
        provider, model, system,
        messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
        temperature: 0.2, maxTokens: 8000, signal: controller.signal,
      });
      for await (const chunk of stream) {
        if (!chunk) continue;
        if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text;
        if (chunk.type === 'error') throw new WorkSummaryError('LLM_CALL_FAILED', `模型调用失败：${chunk.error?.message || chunk.message || '未知错误'}`);
        if (chunk.type === 'finish') finishReason = chunk.reason || null;
      }
    } catch (error) {
      if (error instanceof WorkSummaryError) throw error;
      if (error?.name === 'AbortError' || error?.code === 'ABORT_ERR') throw new WorkSummaryError('LLM_TIMEOUT', '模型调用超时，请稍后重试。');
      throw new WorkSummaryError('LLM_CALL_FAILED', `模型调用失败：${error?.message || error}`);
    } finally { clearTimeout(timer); }
    if (finishReason && (finishReason.kind === 'error' || finishReason.kind === 'aborted')) throw new WorkSummaryError('LLM_CALL_FAILED', `模型调用失败：${finishReason.failure?.message || '未知错误'}`);
    if (!text.trim()) throw new WorkSummaryError('LLM_OUTPUT_INVALID', '模型没有返回任何文本内容。');
    return text;
  }

  async _analyzeCollection(collection, date, nowText) {
    const prompt = buildAnalysisPrompt(collection);
    let lastError = null;
    if (collection.stats.total === 0 && collection.minutes.length === 0) {
      return { analysis: { mode: 'empty', overview: '本时段无相关记录。', highlights: [], items: [], topicGroups: [], missing: [] }, llmError: '', attempts: 0 };
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const text = await this._llmText(prompt);
        const normalized = normalizeAnalysis(extractJsonObject(text), collection, date, nowText);
        if (!normalized.overview && normalized.items.length === 0) throw new WorkSummaryError('LLM_OUTPUT_INVALID', '模型输出为空');
        return { analysis: { ...normalized, mode: 'llm' }, llmError: '', attempts: attempt + 1 };
      } catch (error) { lastError = error; }
    }
    const fallback = buildFallbackAnalysis(collection, date, nowText);
    return { analysis: fallback, llmError: lastError ? String(lastError?.message || lastError) : '', attempts: 2 };
  }

  _windowText(date, timeZone, early = false, now = null) {
    if (early && now) {
      return `${addDays(date, -1)} 18:30 — ${formatDateTimeAt(now, timeZone).slice(0, 16)}（${timeZone}，提前版）`;
    }
    return `${addDays(date, -1)} 18:30 — ${date} 18:30（${timeZone}）`;
  }

  generate(input = {}) {
    const args = typeof input === 'string' ? { date: input } : (input || {});
    const run = this._generationQueue.then(() => this._generateOnce(args));
    this._generationQueue = run.then(() => undefined, () => undefined);
    return run;
  }

  async _generateOnce(args = {}) {
    const settings = this._settings();
    const root = this._requireRoot();
    const tz = settings.timeZone || 'Asia/Shanghai';
    const now = this._now();
    const date = str(args.date) || dateKeyAt(now, tz);
    if (!validDateKey(date)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${date}`);
    if (date > dateKeyAt(now, tz)) throw new WorkSummaryError('INVALID_DATE', `不能生成未来日期的纪要：${date}`);
    const windowInfo = reportWindow(date, tz, now);
    const early = windowInfo.early;
    const nowText = formatDateTimeAt(now, tz);
    const bin = resolveDwsBin(settings.dwsPath || '');
    let collection;
    try { collection = await collectWindowData({ bin, dateKey: date, timeZone: tz, now }); }
    catch (error) { await this._recordFailure(date, error); throw error; }
    const analyzed = await this._analyzeCollection(collection, date, nowText);
    const analysis = analyzed.analysis;
    const old = readReportFiles(root, date) || { items: [], ops: [], stats: {} };
    const oldItems = Array.isArray(old.items) ? old.items : [];
    const oldOps = Array.isArray(old.ops) ? old.ops : [];
    const existingPrint = new Set(oldItems.map((x) => x.dedupeKey || fingerprintOf(x)));
    const generatedItems = [];
    let duplicateCount = 0;
    for (const raw of analysis.items || []) {
      const candidate = {
        ...blankItem(),
        ...raw,
        date, firstDate: date, updatedAt: nowText, status: '待处理', remark: raw.remark || '',
      };
      const key = fingerprintOf(candidate);
      if (existingPrint.has(key)) { duplicateCount += 1; continue; }
      existingPrint.add(key);
      candidate.dedupeKey = key;
      candidate.id = nextItemId(date, [...oldItems, ...generatedItems]);
      generatedItems.push(candidate);
    }
    const allItems = [...oldItems, ...generatedItems];
    const newCount = generatedItems.length;
    const first = oldOps.length === 0 && oldItems.length === 0;
    const meetingCount = collection.minutes.length;
    const actionCount = allItems.filter((x) => x.category === '会议' && x.itemType === '待办').length;
    const pointCount = allItems.filter((x) => x.category === '会议' && x.itemType !== '待办').length;
    const groupItems = allItems.filter((x) => x.category === '群聊');
    const stats = {
      timeRange: this._windowText(date, tz, early, now),
      generatedAt: nowText,
      generationStatus: early ? '提前版' : (collection.warnings?.length ? '部分失败' : '正常'),
      meetingCount: String(meetingCount),
      meetingPointCount: String(pointCount),
      actionCount: String(actionCount),
      privateSessionCount: String((collection.groups || []).filter((g) => g.singleChat && (g.messages || []).length).length),
      groupSessionCount: String((collection.groups || []).filter((g) => !g.singleChat && (g.messages || []).length).length),
      groupPendingCount: String(groupItems.filter((x) => x.itemType === '待办').length),
      groupFollowCount: String(groupItems.filter((x) => x.itemType === '关注').length),
      newCount: String(newCount),
      overview: analysis.overview || '',
      generationMode: analysis.mode === 'llm' ? 'LLM' : (analysis.mode === 'empty' ? '空数据' : '规则摘要'),
      model: analysis.mode === 'llm' ? (() => { const s = this._settings(); return s.llmProvider || '自动选择'; })() : '',
      dataNotice: `DWS 消息 ${collection.stats.total} 条（私聊 ${collection.stats.singleChatCount} 条，群聊 ${collection.stats.groupCount} 条，@我 ${collection.stats.atMeCount} 条）；AI 听记 ${meetingCount} 场`,
      note: [...(collection.warnings || []), analyzed.llmError ? `LLM 未使用：${analyzed.llmError}` : ''].filter(Boolean).join('；'),
    };
    const opContent = first
      ? `初版：会议 ${meetingCount}，私聊 ${stats.privateSessionCount}，群聊 ${stats.groupSessionCount}，事项 ${allItems.length}`
      : `再次生成：新增 ${newCount} 项，去重 ${duplicateCount} 项，共 ${allItems.length} 项`;
    const ops = [...oldOps, { time: nowText, type: '生成', opDate: date, targetDate: date, itemId: '', content: opContent, operator: '系统' }];
    const detailOld = readMarkdownFile(root, date, 'detail');
    let supplementBlock = '';
    if (detailOld) {
      const match = detailOld.match(/## 补充记录\s*\n?([\s\S]*)$/);
      if (match) supplementBlock = match[1].trim();
    }
    const privateCounts = {};
    for (const g of collection.groups || []) if (g.singleChat) privateCounts[g.title || '未命名私聊'] = g.messages?.length || 0;
    const detailMd = renderDetailMarkdown({
      date, windowText: stats.timeRange, generatedAt: nowText, overview: analysis.overview || '',
      items: allItems, context: { early, privateCounts, supplementBlock },
    });
    const summaryMd = renderSummaryMarkdown({
      date, windowText: stats.timeRange, overview: analysis.overview || '', items: allItems, ops,
      stats: { newCount },
    });
    writeReportBundle(root, date, { detailMd, summaryMd, payload: { items: allItems, ops, stats } });
    const result = {
      ok: true, date, early, generatedAt: nowText,
      files: { dir: reportDirPath(root, date), overview: path.join(reportDirPath(root, date), '总览.xlsx'), summary: path.join(reportDirPath(root, date), '总结.md'), detail: path.join(reportDirPath(root, date), '明细.md') },
      stats: { total: allItems.length, newCount, duplicateCount, meetingCount, actionCount, privateSessionCount: Number(stats.privateSessionCount), groupSessionCount: Number(stats.groupSessionCount), groupPendingCount: Number(stats.groupPendingCount) },
      generationMode: stats.generationMode, warnings: collection.warnings || [], llmError: analyzed.llmError || '',
    };
    try { await this.store.transact((state) => { state.lastResult = { ok: true, date, at: nowText, newCount, total: allItems.length, mode: stats.generationMode }; return true; }); } catch {}
    return result;
  }

  async _recordFailure(date, error) {
    try { await this.store.transact((state) => { state.lastResult = { ok: false, date, at: this._nowText(), error: String(error?.message || error), code: error?.code || '' }; return true; }); } catch {}
  }

  _loadAll() {
    const root = this._requireRoot();
    const dates = listReportDates(root);
    const items = []; const errors = [];
    for (const date of dates) {
      try { const report = readReportFiles(root, date); if (report) for (const it of report.items) items.push({ ...it, _date: date }); }
      catch (error) { errors.push({ date, error: `此日期的 总览.xlsx 无法读取：${error?.message || error}` }); }
    }
    return { root, dates, items, errors };
  }

  getBoard(filter = {}) {
    const settings = this._settings(); const tz = settings.timeZone || 'Asia/Shanghai'; const now = this._now();
    const selectedDate = str(filter.date) || dateKeyAt(now, tz);
    if (!validDateKey(selectedDate)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${selectedDate}`);
    let loaded;
    try { loaded = this._loadAll(); } catch (error) {
      return { date: selectedDate, items: [], allItems: [], counts: emptyCounts(), dates: [], errors: [{ date: '', error: String(error?.message || error) }], notice: String(error?.message || error) };
    }
    const asOf = selectedDate === dateKeyAt(now, tz) ? now : zonedDateTimeToDate(selectedDate, 23, 59, tz, 59);
    const allItems = loaded.items
      .filter((it) => String(it.firstDate || it.date || '') <= selectedDate)
      .map((it) => {
        const base = { ...it }; delete base._date;
        return decorateItem(base, selectedDate, asOf, tz);
      });
    const counts = {
      total: allItems.length,
      unfinished: allItems.filter((x) => x.status === '待处理' || x.status === '进行中').length,
      pending: allItems.filter((x) => x.status === '待处理').length,
      inProgress: allItems.filter((x) => x.status === '进行中').length,
      overdue: allItems.filter((x) => x.isOverdue).length,
      todayNew: allItems.filter((x) => x.date === selectedDate).length,
      completed: allItems.filter((x) => x.status === '已完成').length,
      ignored: allItems.filter((x) => x.status === '已忽略').length,
      carried: allItems.filter((x) => x.isCarried).length,
    };
    let visible = allItems;
    if (filter.status && filter.status !== '全部') {
      if (filter.status === '未完成') visible = visible.filter((x) => x.status === '待处理' || x.status === '进行中');
      else if (filter.status === '已逾期') visible = visible.filter((x) => x.isOverdue);
      else visible = visible.filter((x) => x.status === filter.status);
    }
    if (filter.category) visible = visible.filter((x) => x.category === filter.category);
    if (filter.itemType) visible = visible.filter((x) => x.itemType === filter.itemType);
    if (filter.priority) visible = visible.filter((x) => x.priority === filter.priority);
    const q = str(filter.q || filter.keyword).toLowerCase();
    if (q) visible = visible.filter((x) => [x.title, x.detail, x.people, x.source, x.remark].some((v) => String(v || '').toLowerCase().includes(q)));
    if (filter.onlyAccumulatedToday) visible = visible.filter((x) => (x.status === '待处理' || x.status === '进行中') && (x.firstDate || x.date) <= selectedDate);
    const opMap = {};
    for (const date of loaded.dates) {
      try { const report = readReportFiles(loaded.root, date); for (const op of report?.ops || []) if (op.itemId) (opMap[op.itemId] ||= []).push(op); } catch {}
    }
    const out = sortBoardItems(visible).map((x) => ({ ...x, operations: opMap[x.id] || [] }));
    return { date: selectedDate, items: out, allItems, counts, dates: listReportSummaries(loaded.root), errors: loaded.errors, notice: '' };
  }

  _locateItem(id) {
    if (!id) throw new WorkSummaryError('ITEM_NOT_FOUND', '缺少事项ID');
    const root = this._requireRoot();
    for (const date of listReportDates(root)) {
      const report = readReportFiles(root, date);
      if (!report) continue;
      const index = report.items.findIndex((x) => x.id === id);
      if (index >= 0) return { root, date, report, index };
    }
    throw new WorkSummaryError('ITEM_NOT_FOUND', `找不到事项：${id}`);
  }

  _writeAfterMutation({ root, date, report, mutation }) {
    const overview = report.stats?.['当日概览'] || '';
    const oldDetail = readMarkdownFile(root, date, 'detail') || '';
    const match = oldDetail.match(/## 补充记录\s*\n?([\s\S]*)$/);
    const privateCounts = {};
    for (const line of oldDetail.split('\n')) {
      const hit = line.match(/^### 与 (.+) 的私聊（(\d+) 条）$/);
      if (hit) privateCounts[hit[1]] = Number(hit[2]);
    }
    const detailMd = renderDetailMarkdown({
      date,
      windowText: report.stats?.['时间范围'] || this._windowText(date, this._settings().timeZone || 'Asia/Shanghai'),
      generatedAt: report.stats?.['生成时间'] || '',
      overview, items: report.items,
      context: { early: report.stats?.['生成状态'] === '提前版', privateCounts, supplementBlock: match ? match[1].trim() : '' },
    });
    const summaryMd = renderSummaryMarkdown({ date, windowText: report.stats?.['时间范围'] || this._windowText(date, this._settings().timeZone || 'Asia/Shanghai'), overview, items: report.items, ops: report.ops, stats: { newCount: report.stats?.['新增事项数'] || report.items.length } });
    writeReportBundle(root, date, { detailMd, summaryMd, payload: { items: report.items, ops: report.ops, stats: report.stats } });
    void mutation;
  }

  async itemUpdate(id, patch = {}) {
    const now = this._now(); const tz = this._settings().timeZone || 'Asia/Shanghai'; const nowText = formatDateTimeAt(now, tz); const today = dateKeyAt(now, tz);
    const loc = this._locateItem(id); const { root, date, report, index } = loc; const before = { ...report.items[index] };
    const next = { ...before };
    const allowed = ['title', 'detail', 'itemType', 'priority', 'due', 'people', 'remark', 'status'];
    const changes = [];
    const labels = { title: '标题', detail: '详情', itemType: '类型', priority: '优先级', due: '截止', people: '相关人', remark: '备注', status: '状态' };
    for (const field of allowed) {
      if (!(field in patch)) continue;
      const val = patch[field] === undefined || patch[field] === null ? '' : String(patch[field]);
      if (field === 'itemType' && !ITEM_TYPES.includes(val)) throw new WorkSummaryError('VALIDATION_ERROR', `事项类型无效：${val}`);
      if (field === 'priority' && !PRIORITIES.includes(val)) throw new WorkSummaryError('VALIDATION_ERROR', `优先级无效：${val}`);
      if (field === 'status' && !STATUSES.includes(val)) throw new WorkSummaryError('VALIDATION_ERROR', `状态无效：${val}`);
      if ((field === 'title') && !val.trim()) throw new WorkSummaryError('VALIDATION_ERROR', '事项标题不能为空');
      if (String(before[field] ?? '') !== val) { changes.push(`${labels[field]}：${String(before[field] ?? '无')} → ${val || '无'}`); next[field] = val; }
    }
    if (!changes.length) return { ok: true, id, item: before, unchanged: true };
    next.updatedAt = nowText;
    report.items[index] = next;
    let opType = '编辑';
    if ('status' in patch && String(before.status) !== String(next.status)) {
      if (next.status === '已完成' || next.status === '已忽略') opType = next.status === '已忽略' ? '忽略' : '状态变更';
      else if (['已完成', '已忽略'].includes(before.status) && next.status === '待处理') opType = '重开';
      else opType = '状态变更';
    }
    const op = { time: nowText, type: opType, opDate: today, targetDate: date, itemId: id, content: changes.join('；'), operator: String(patch.operator || '用户') };
    report.ops.push(op);
    this._writeAfterMutation({ root, date, report });
    if (today !== date) this._appendSummaryOnly(root, today, op);
    return { ok: true, id, item: next, operation: op };
  }

  async setStatus(id, status, operator = '用户') { return this.itemUpdate(id, { status, operator }); }

  async itemAdd(input = {}) {
    const now = this._now(); const tz = this._settings().timeZone || 'Asia/Shanghai'; const nowText = formatDateTimeAt(now, tz); const today = dateKeyAt(now, tz);
    const root = this._requireRoot();
    const date = str(input.date) || today; if (!validDateKey(date)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${date}`);
    const title = str(input.title || input['事项标题']); if (!title) throw new WorkSummaryError('VALIDATION_ERROR', '事项标题不能为空');
    if (title.length > 120) throw new WorkSummaryError('VALIDATION_ERROR', '事项标题不能超过 120 字');
    const old = readReportFiles(root, date) || { items: [], ops: [], stats: {} };
    const item = blankItem({
      id: nextItemId(date, old.items), date, firstDate: date, category: '手动',
      itemType: ITEM_TYPES.includes(input.itemType || input.type) ? (input.itemType || input.type) : '待办',
      priority: PRIORITIES.includes(input.priority) ? input.priority : '中', status: '待处理',
      title, detail: str(input.detail), people: str(input.people), source: '手动新增', sourceTime: nowText, due: str(input.due), remark: str(input.remark), updatedAt: nowText,
    });
    old.items.push(item);
    const op = { time: nowText, type: '新增', opDate: today, targetDate: date, itemId: item.id, content: `新增「${title}」（来源：手动）`, operator: String(input.operator || '用户') };
    old.ops.push(op);
    if (!old.stats || !old.stats['当日概览']) old.stats = { ...(old.stats || {}), timeRange: this._windowText(date, tz), generatedAt: nowText, generationStatus: '正常', ['当日概览']: old.stats?.['当日概览'] || '手动新增事项' };
    writeReportFiles(root, date, old);
    this._writeAfterMutation({ root, date, report: old });
    if (!readMarkdownFile(root, date, 'detail')) writeMarkdownFile(root, date, 'detail', renderDetailMarkdown({ date, windowText: this._windowText(date, tz), generatedAt: nowText, overview: old.stats?.['当日概览'] || '', items: old.items, context: {} }));
    if (today !== date) this._appendSummaryOnly(root, today, op);
    return { ok: true, id: item.id, item };
  }

  _appendSummaryOnly(root, date, op) {
    const report = readReportFiles(root, date);
    if (report) {
      report.ops.push(op);
      this._writeAfterMutation({ root, date, report });
    }
    appendSummaryChange(root, date, { time: op.time, op: op.type, targetDate: op.targetDate, summary: op.content });
  }

  async supplement(input = {}) {
    const now = this._now(); const tz = this._settings().timeZone || 'Asia/Shanghai'; const nowText = formatDateTimeAt(now, tz); const today = dateKeyAt(now, tz);
    const root = this._requireRoot();
    const date = str(input.date); if (!validDateKey(date)) throw new WorkSummaryError('INVALID_DATE', '补充必须指定目标日期 date（YYYY-MM-DD）');
    const text = str(input.text || input.content); if (!text) throw new WorkSummaryError('VALIDATION_ERROR', '补充内容 text 不能为空');
    const target = readReportFiles(root, date); if (!target) throw new WorkSummaryError('REPORT_NOT_FOUND', `目标日期没有纪要：${date}`);
    let itemId = str(input.itemId);
    if (itemId) {
      const ix = target.items.findIndex((x) => x.id === itemId); if (ix < 0) throw new WorkSummaryError('ITEM_NOT_FOUND', `目标日期中找不到事项：${itemId}`);
      target.items[ix] = { ...target.items[ix], detail: `${target.items[ix].detail ? target.items[ix].detail + '\n' : ''}补充：${text}`, updatedAt: nowText };
    }
    const block = `### ${nowText} · 用户补充\n- ${text}${itemId ? `（事项ID：${itemId}）` : ''}\n`;
    appendDetailSupplement(root, date, block);
    const targetOp = { time: nowText, type: '补充', opDate: today, targetDate: date, itemId, content: `${text}${input.summary ? `｜${input.summary}` : ''}`, operator: '用户' };
    target.ops.push(targetOp);
    this._writeAfterMutation({ root, date, report: target });
    if (today !== date) {
      this._appendSummaryOnly(root, today, { ...targetOp, content: `补充到 ${date}：${text}` });
    } else {
      // same-day: ops included in rewrite; nothing else needed
    }
    return { ok: true, date, itemId, text, block };
  }

  async listReports() { return listReportSummaries(this._requireRoot()); }

  async getSnapshot(date) {
    const state = this.store.state; const tz = state.settings.timeZone || 'Asia/Shanghai'; const now = this._now();
    let llm = { available: false, providers: [], selected: null, error: '' };
    try { llm = await this._getLlmChoices(); } catch (error) { llm = { ...llm, error: String(error?.message || error) }; }
    let dws = { authenticated: false, error: '' };
    try { dws = await getDwsAuthStatus(resolveDwsBin(state.settings.dwsPath || '')); } catch (error) { dws = { authenticated: false, error: String(error?.message || error) }; }
    let reports = []; let board = null; let boardError = '';
    if (state.settings.storageRoot) {
      try { reports = listReportSummaries(state.settings.storageRoot); board = this.getBoard({ date }); } catch (error) { boardError = String(error?.message || error); }
    }
    return { settings: clone(state.settings), scheduler: clone(state.scheduler), lastResult: state.lastResult ? clone(state.lastResult) : null, llm, dws, reports, board, boardError, today: dateKeyAt(now, tz), now: formatDateTimeAt(now, tz), scheduleEnabled: Boolean(state.settings.scheduleEnabled) };
  }

  async getStatus() {
    const state = this.store.state;
    let reports = [];
    try { if (state.settings.storageRoot) reports = listReportSummaries(state.settings.storageRoot); } catch {}
    return { ok: true, settings: clone(state.settings), scheduler: clone(state.scheduler), lastResult: state.lastResult || null, reports };
  }

  async openReportFile(payload = {}) {
    const date = str(payload.date) || dateKeyAt(this._now(), this._settings().timeZone || 'Asia/Shanghai');
    if (!validDateKey(date)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${date}`);
    const kind = str(payload.kind);
    if (!Object.prototype.hasOwnProperty.call(FILE_NAMES, kind)) throw new WorkSummaryError('INVALID_FILE_KIND', '文件类型只能是 overview、summary 或 detail');
    const root = this._requireRoot();
    const filePath = path.join(reportDirPath(root, date), FILE_NAMES[kind]);
    let stat;
    try { stat = fs.statSync(filePath); } catch { stat = null; }
    if (!stat || !stat.isFile()) throw new WorkSummaryError('REPORT_FILE_NOT_FOUND', `没有找到 ${date} 的${FILE_NAMES[kind]}，请先生成该日期的工作纪要`);
    const desktopFiles = this._get('desktopFiles');
    if (!desktopFiles || typeof desktopFiles.open !== 'function') throw new WorkSummaryError('OPEN_UNAVAILABLE', '当前环境不支持从工作纪要打开本地文件，请到存储目录手动查看');
    try { if (typeof desktopFiles.canOpen === 'function' && !desktopFiles.canOpen()) throw new Error('Host desktop is not available'); } catch (error) { throw new WorkSummaryError('OPEN_UNAVAILABLE', `当前环境不支持从工作纪要打开本地文件：${error?.message || error}`); }
    try { await desktopFiles.open({ path: filePath }, AbortSignal.timeout(15000)); }
    catch (error) { throw new WorkSummaryError('OPEN_FAILED', `无法打开 ${FILE_NAMES[kind]}：${error?.message || error}`); }
    return { ok: true, date, kind, file: FILE_NAMES[kind], path: filePath };
  }

  async request(action, payload = {}) {
    switch (action) {
      case 'snapshot': return this.getSnapshot(payload.date);
      case 'settings': return this.updateSettings(payload);
      case 'generate': return this.generate(payload);
      case 'board': return this.getBoard(payload);
      case 'item_add': return this.itemAdd(payload);
      case 'item_update': return this.itemUpdate(payload.id, payload.patch || payload);
      case 'item_status': return this.setStatus(payload.id, payload.status, payload.operator || '用户');
      case 'supplement': return this.supplement(payload);
      case 'status': return this.getStatus();
      case 'open_report_file': return this.openReportFile(payload);
      default: throw new WorkSummaryError('UNKNOWN_ACTION', `未知操作：${action}`);
    }
  }

  async tickScheduler() {
    const s = this._settings(); if (!s.scheduleEnabled || !s.storageRoot) return { ran: false };
    const tz = s.timeZone || 'Asia/Shanghai'; const now = this._now(); const today = dateKeyAt(now, tz); const p = zonedParts(now, tz);
    const [hh, mm] = String(s.scheduleTime || '18:30').split(':').map(Number);
    if (p.hour * 60 + p.minute < hh * 60 + mm) return { ran: false };
    const st = this.store.state.scheduler || {};
    if (st.lastRunDate === today) return { ran: false };
    const lastAttemptMs = st.lastAttemptAt ? Date.parse(st.lastAttemptAt) : 0;
    if (st.lastAttemptDate === today && lastAttemptMs && now.getTime() - lastAttemptMs < 10 * 60 * 1000) return { ran: false, retryLater: true };
    if (this._schedulerRunning) return { ran: false };
    this._schedulerRunning = true;
    try {
      await this.store.transact((state) => { state.scheduler.lastAttemptDate = today; state.scheduler.lastAttemptAt = now.toISOString(); return true; });
      await this.generate({ date: today });
      await this.store.transact((state) => { state.scheduler.lastRunDate = today; state.scheduler.lastRunAt = formatDateTimeAt(now, tz); state.scheduler.lastError = ''; return true; });
      return { ran: true, ok: true };
    } catch (error) {
      await this.store.transact((state) => { state.scheduler.lastError = String(error?.message || error); return true; }).catch(() => {});
      return { ran: true, ok: false, error: String(error?.message || error) };
    } finally { this._schedulerRunning = false; }
  }
}

function emptyCounts() { return { total: 0, unfinished: 0, pending: 0, inProgress: 0, overdue: 0, todayNew: 0, completed: 0, ignored: 0, carried: 0 }; }
