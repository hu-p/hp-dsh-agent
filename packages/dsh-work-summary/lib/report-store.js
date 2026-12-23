import fs from 'node:fs';
import path from 'node:path';
import { WorkSummaryError, validDateKey, pad2 } from './common.js';
import { buildXlsx, readXlsx } from './xlsx.js';
import { ITEM_HEADERS, OPERATION_HEADERS, itemToRow, operationToRow, parseItemsSheet, parseOperationsSheet, countStats } from './model.js';

export const REPORT_DIR_PREFIX = '工作纪要-';
export const FILE_NAMES = { overview: '总览.xlsx', summary: '总结.md', detail: '明细.md' };

export function reportDirName(dateKey) {
  if (!validDateKey(dateKey)) throw new WorkSummaryError('INVALID_DATE', `日期格式应为 YYYY-MM-DD：${dateKey || '空'}`);
  return `${REPORT_DIR_PREFIX}${dateKey}`;
}

export function reportDirPath(root, dateKey) {
  return path.join(root, reportDirName(dateKey));
}

export function assertWritableRoot(root) {
  if (!root || typeof root !== 'string') throw new WorkSummaryError('SETTINGS_INVALID', '请先选择存储根目录');
  let resolved;
  let stat;
  try { resolved = fs.realpathSync(root); stat = fs.statSync(resolved); } catch { throw new WorkSummaryError('SETTINGS_INVALID', `存储目录不存在：${root}`); }
  if (!stat.isDirectory()) throw new WorkSummaryError('SETTINGS_INVALID', `存储路径不是文件夹：${root}`);
  try { fs.accessSync(resolved, fs.constants.W_OK | fs.constants.R_OK); } catch { throw new WorkSummaryError('SETTINGS_INVALID', `存储目录不可读写：${root}`); }
  return resolved;
}

function atomicWrite(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const temp = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(temp, data);
  fs.renameSync(temp, filePath);
}

export function buildStatsRows(dateKey, stats = {}) {
  const items = Array.isArray(stats.items) ? stats.items : [];
  const computed = countStats(items);
  const meetings = items.filter((x) => x.category === '会议');
  const privateItems = items.filter((x) => x.category === '私聊');
  const groupItems = items.filter((x) => x.category === '群聊');
  const distinctSources = (list) => new Set(list.map((x) => String(x.source || x.people || ''))).size;
  const latestUpdated = items.map((x) => String(x.updatedAt || '')).sort().pop() || '';
  const value = (specific, fallback) => specific !== undefined && specific !== null && specific !== '' ? specific : fallback;
  const pick = (english, chinese, fallback = '') => {
    if (stats[english] !== undefined && stats[english] !== null && stats[english] !== '') return stats[english];
    if (stats[chinese] !== undefined && stats[chinese] !== null && stats[chinese] !== '') return stats[chinese];
    return fallback;
  };
  const rows = [
    ['指标', '数值'],
    ['报告日期', dateKey],
    ['时间范围', pick('timeRange', '时间范围')],
    ['生成时间', pick('generatedAt', '生成时间')],
    ['生成状态', pick('generationStatus', '生成状态', '正常')],
    ['会议数', String(distinctSources(meetings))],
    ['要点数', String(meetings.filter((x) => x.itemType !== '待办').length)],
    ['行动项数', String(meetings.filter((x) => x.itemType === '待办').length)],
    ['私聊会话数', String(pick('privateSessionCount', '私聊会话数', distinctSources(privateItems)))],
    ['群聊数', String(pick('groupSessionCount', '群聊数', distinctSources(groupItems)))],
    ['群内待回复数', String(groupItems.filter((x) => x.itemType === '待办').length)],
    ['群内待关注数', String(groupItems.filter((x) => x.itemType === '关注').length)],
    ['新增事项数', pick('newCount', '新增事项数', String(computed.total || 0))],
    ['未完成数', String(computed.unfinished)],
    ['事项总数', String(computed.total)],
    ['待处理', String(computed.pending)],
    ['进行中', String(computed.inProgress)],
    ['已完成', String(computed.completed)],
    ['已忽略', String(computed.ignored)],
    ['当日概览', pick('overview', '当日概览')],
    ['生成方式', pick('generationMode', '生成方式')],
    ['模型', pick('model', '模型')],
    ['数据来源', pick('dataNotice', '数据来源', 'DWS AI 听记 / 钉钉单聊 / 钉钉群聊')],
    ['最近更新', latestUpdated],
    ['备注', pick('note', '备注')],
  ];
  const byLabel = new Map(stats.labelValues || []);
  for (const row of rows) if (byLabel.has(row[0])) row[1] = byLabel.get(row[0]);
  return rows;
}

export function statsMapFromRows(rows = []) {
  const out = {};
  for (const row of rows.slice(1)) if (row && row[0]) out[String(row[0])] = row[1] === undefined ? '' : String(row[1]);
  return out;
}

export function buildReportWorkbook(dateKey, { items = [], ops = [], stats = {} } = {}) {
  const itemRows = [ITEM_HEADERS, ...items.map(itemToRow)];
  const operationRows = [OPERATION_HEADERS, ...ops.map(operationToRow)];
  return buildXlsx([
    { name: '事项总览', rows: itemRows, widths: [18, 12, 10, 10, 30, 48, 18, 24, 20, 8, 10, 16, 14, 20, 24, 20, 28, 60] },
    { name: '统计', rows: buildStatsRows(dateKey, { ...stats, items }), widths: [16, 80], autoFilter: false },
    { name: '操作记录', rows: operationRows, widths: [20, 14, 14, 14, 18, 70, 10] },
  ], { title: `工作纪要-${dateKey}` });
}

export function readReportFiles(root, dateKey) {
  const dir = reportDirPath(root, dateKey);
  const file = path.join(dir, FILE_NAMES.overview);
  if (!fs.existsSync(file)) return null;
  const workbook = readXlsx(fs.readFileSync(file));
  const sheets = workbook.sheets || {};
  return {
    date: dateKey,
    dir,
    items: parseItemsSheet(sheets['事项总览'] || []),
    ops: parseOperationsSheet(sheets['操作记录'] || []),
    stats: statsMapFromRows(sheets['统计'] || []),
    sheetNames: workbook.sheetNames,
  };
}

export function writeReportFiles(root, dateKey, payload) {
  const dir = reportDirPath(root, dateKey);
  fs.mkdirSync(dir, { recursive: true });
  atomicWrite(path.join(dir, FILE_NAMES.overview), buildReportWorkbook(dateKey, payload));
  return dir;
}

export function writeReportBundle(root, dateKey, { detailMd, summaryMd, payload } = {}) {
  const dir = reportDirPath(root, dateKey);
  fs.mkdirSync(dir, { recursive: true });
  const targets = [FILE_NAMES.detail, FILE_NAMES.summary, FILE_NAMES.overview].map((name) => path.join(dir, name));
  const backups = new Map(targets.map((file) => [file, fs.existsSync(file) ? fs.readFileSync(file) : null]));
  try {
    if (detailMd !== undefined) writeMarkdownFile(root, dateKey, 'detail', detailMd);
    if (summaryMd !== undefined) writeMarkdownFile(root, dateKey, 'summary', summaryMd);
    if (payload !== undefined) writeReportFiles(root, dateKey, payload);
  } catch (error) {
    for (const [file, data] of backups) {
      try { if (data === null) fs.rmSync(file, { force: true }); else fs.writeFileSync(file, data); } catch {}
    }
    throw error;
  }
  return dir;
}

export function writeMarkdownFile(root, dateKey, kind, content) {
  const dir = reportDirPath(root, dateKey);
  fs.mkdirSync(dir, { recursive: true });
  atomicWrite(path.join(dir, FILE_NAMES[kind]), content);
}

export function readMarkdownFile(root, dateKey, kind) {
  try { return fs.readFileSync(path.join(reportDirPath(root, dateKey), FILE_NAMES[kind]), 'utf8'); } catch { return null; }
}

export function listReportDates(root) {
  let names = [];
  try { names = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name.startsWith(REPORT_DIR_PREFIX)).map((d) => d.name.slice(REPORT_DIR_PREFIX.length)); } catch { return []; }
  return names.filter(validDateKey).sort().reverse();
}

export function listReportSummaries(root) {
  const out = [];
  for (const date of listReportDates(root)) {
    try {
      const report = readReportFiles(root, date);
      if (!report) continue;
      const stats = report.stats;
      out.push({
        date,
        total: report.items.length,
        unfinished: report.items.filter((x) => x.status === '待处理' || x.status === '进行中').length,
        pending: report.items.filter((x) => x.status === '待处理').length,
        completed: report.items.filter((x) => x.status === '已完成').length,
        generatedAt: stats['生成时间'] || '',
        generationStatus: stats['生成状态'] || '',
        overview: stats['当日概览'] || '',
        lastUpdated: report.stats['最近更新'] || '',
        dir: report.dir,
      });
    } catch (error) {
      out.push({ date, error: error?.message || String(error), total: 0, unfinished: 0 });
    }
  }
  return out;
}

export function appendSummaryChange(root, dateKey, change) {
  // change: {time, op, targetDate, summary}
  const file = path.join(reportDirPath(root, dateKey), FILE_NAMES.summary);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch {}
  const row = `| ${String(change.time || '').replace(/\|/g, '\\|')} | ${String(change.op || '').replace(/\|/g, '\\|')} | ${String(change.targetDate || dateKey).replace(/\|/g, '\\|')} | ${String(change.summary || '').replace(/\|/g, '\\|').replace(/\n/g, ' ')} |\n`;
  if (!text) {
    text = `# 工作纪要-${dateKey} 总结\n\n> 时间范围：${dateKey} 前一日 18:30 — ${dateKey} 18:30\n\n## 当日概览\n暂无\n\n## 今日重点\n- 暂无\n\n## 待办摘要\n- 暂无\n\n## 变更记录\n| 时间 | 操作 | 涉及日期 | 摘要 |\n| --- | --- | --- | --- |\n${row}`;
  } else if (text.includes('## 变更记录')) {
    text = text.replace(/\s*$/, '\n') + row;
  } else {
    text += `\n\n## 变更记录\n| 时间 | 操作 | 涉及日期 | 摘要 |\n| --- | --- | --- | --- |\n${row}`;
  }
  atomicWrite(file, text);
  return file;
}

export function appendDetailSupplement(root, dateKey, line) {
  const file = path.join(reportDirPath(root, dateKey), FILE_NAMES.detail);
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { text = `# 工作纪要-${dateKey}\n\n## 补充记录\n`; }
  if (!text.includes('## 补充记录')) text = `${text.replace(/\s*$/, '')}\n\n## 补充记录\n`;
  text = `${text.replace(/\s*$/, '')}\n${line}\n`;
  atomicWrite(file, text);
  return file;
}

export function replaceFileContent(file, content) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  atomicWrite(file, content);
  return old;
}

export function ensureReportDir(root, dateKey) {
  fs.mkdirSync(reportDirPath(root, dateKey), { recursive: true });
}

export function epochStamp(date = new Date()) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}
