import { truncateText } from './common.js';

function esc(value) {
  return String(value ?? '').replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim();
}

function minutesText(value) {
  const m = String(value || '').match(/(\d{2}:\d{2})/);
  return m ? m[1] : (value || '时间未知');
}

function sourceShort(source) {
  return String(source || '未知来源').replace(/^私聊·/, '');
}

export function renderDetailMarkdown({ date, windowText, generatedAt, overview, items = [], context = {} }) {
  const lines = [];
  lines.push(`# 工作纪要-${date}`, '');
  lines.push(`> 时间范围：${windowText}`);
  lines.push(`> 生成时间：${generatedAt}${context.early ? '（提前版）' : ''}`, '');
  lines.push('## 当日概览', '');
  lines.push(overview ? String(overview) : '暂无', '');
  const all = items || [];
  lines.push('## 会议要点（含行动项）', '');
  const meetings = all.filter((x) => x.category === '会议');
  if (!meetings.length) lines.push('本时段无 AI 听记记录', '');
  else {
    meetings.filter((x) => x.itemType !== '待办').forEach((item, i) => {
      lines.push(`### ${i + 1}. ${item.title}｜${item.sourceTime || '时间未知'}`, '');
      lines.push(`- 要点：${item.detail || '无'}`, '');
      if (item.people) lines.push(`- 相关人：${item.people}`, '');
      if (item.sourceLink) lines.push(`- 来源：${item.sourceLink}`, '');
      lines.push('');
    });
    const actions = meetings.filter((x) => x.itemType === '待办');
    lines.push('### 行动项', '');
    if (!actions.length) lines.push('- 无', '');
    else for (const item of actions) lines.push(`- [ ] 负责人：${item.people || '未明确'}｜事项：${item.title}｜截止：${item.due || '未明确'}（事项ID：${item.id}）`);
    lines.push('');
  }
  lines.push('## 重要私聊事项', '');
  const privates = all.filter((x) => x.category === '私聊');
  if (!privates.length) lines.push('无', '');
  else {
    const groups = new Map();
    for (const item of privates) {
      const key = sourceShort(item.source || '私聊');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    for (const [name, group] of groups) {
      const count = context.privateCounts?.[name] ?? context.privateCounts?.[`私聊·${name}`];
      lines.push(`### 与 ${name} 的私聊${count !== undefined ? `（${count} 条）` : ''}`, '');
      for (const item of group) {
        lines.push(`- 重要事项：${item.title}${item.detail ? `——${truncateText(item.detail, 400)}` : ''}`);
        if (item.sourceTime) lines.push(`  - 时间：${item.sourceTime}；相关人：${item.people || '无'}`);
      }
      lines.push('');
    }
  }
  lines.push('## 群内待关注 / 待回复事项', '');
  const groups = all.filter((x) => x.category === '群聊');
  if (!groups.length) lines.push('无', '');
  else {
    const buckets = [['待我回复', '待办'], ['待我关注 / 跟进', '关注'], ['与我相关的讨论', '知悉']];
    let any = false;
    for (const [label, type] of buckets) {
      const bucket = groups.filter((x) => x.itemType === type);
      if (!bucket.length) continue;
      any = true;
      lines.push(`### ${label}`, '');
      for (const item of bucket) lines.push(`- ${minutesText(item.sourceTime)} · ${item.source || '群聊'} · ${item.people || '相关人未明'}：${item.title}${item.detail ? ` —— ${truncateText(item.detail, 500)}` : ''}${item.sourceIds ? `（消息ID：${item.sourceIds.split(',')[0]}）` : ''}`);
      lines.push('');
    }
    if (!any) lines.push('无', '');
  }
  if (!all.some((x) => x.category === '会议' || x.category === '私聊' || x.category === '群聊')) lines.push('本时段无相关记录', '');
  lines.push('## 补充记录', '');
  if (context.supplementBlock) lines.push(context.supplementBlock.replace(/\s*$/, ''), '');
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

export function renderSummaryMarkdown({ date, windowText, overview, items = [], ops = [], stats = {} }) {
  const lines = [];
  const total = items.length;
  const unfinished = items.filter((x) => x.status === '待处理' || x.status === '进行中');
  const done = items.filter((x) => x.status === '已完成');
  lines.push(`# 工作纪要-${date} 总结`, '');
  lines.push(`> 时间范围：${windowText}`, '');
  lines.push('## 当日概览', '');
  lines.push(overview || '暂无', '');
  lines.push('## 今日重点', '');
  if (!items.length) lines.push('- 暂无');
  else for (const item of items.slice(0, 12)) lines.push(`- ${item.title}（${item.category}·${item.itemType}）`);
  lines.push('', '## 待办摘要', '');
  lines.push(`- 新增：${stats.newCount ?? total} 项`);
  lines.push(`- 顺延未完成：${unfinished.length} 项`);
  lines.push(`- 已完成：${done.length} 项`);
  if (unfinished.length) lines.push('', ...unfinished.slice(0, 20).map((x) => `- [ ] ${x.title}（${x.date || x.firstDate}）`));
  lines.push('', '## 变更记录', '', '| 时间 | 操作 | 涉及日期 | 摘要 |', '| --- | --- | --- | --- |');
  for (const op of ops) lines.push(`| ${esc(op.time)} | ${esc(op.type)} | ${esc(op.targetDate)} | ${esc(op.content)} |`);
  lines.push('');
  return lines.join('\n');
}

export function changeSummaryText(type, targetDate, summary) {
  return `${type} | 涉及日期 ${targetDate || ''} | ${truncateText(summary || '', 300)}`;
}
