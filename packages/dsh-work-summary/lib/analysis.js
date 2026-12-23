import { formatDateTimeAt, truncateText, WorkSummaryError, zonedParts } from './common.js';

export const ANALYSIS_SYSTEM = `你是严谨的中文办公纪要分析助手。你只能依据用户提供的 DWS 原始数据归纳，不得虚构人名、时间、结论或行动项。请只输出一个 JSON 对象，不要输出 Markdown 代码块或其他说明。`;

function selectMessages(messages = [], myName = '', cap = 120) {
  if (messages.length <= cap) return messages;
  const chosen = new Set();
  for (let i = 0; i < messages.length; i += 1) {
    const m = messages[i];
    if (m.atMe || m.quotedMe || m.fromMe || (myName && String(m.text || m.content || '').includes(myName))) chosen.add(i);
  }
  for (let i = messages.length - 1; i >= 0 && chosen.size < cap; i -= 1) chosen.add(i);
  return [...chosen].sort((a, b) => a - b).map((i) => messages[i]);
}

export function buildAnalysisPrompt(collection) {
  const { date, timeZone, startText, endText, stats, minutes = [], messages = [], groups = [] } = collection;
  const myName = String(collection?.self?.name || '我').replaceAll('`', '');
  const privateGroups = (groups || []).filter((g) => g.singleChat).map((g) => ({
    conversation: g.title || '未命名私聊',
    count: g.messages?.length || 0,
    messages: selectMessages(g.messages || [], myName).map((m) => ({
      sourceId: m.messageId || m.openMessageId || '',
      time: m.createTime || '',
      sender: m.sender || '',
      text: truncateText(m.text || m.content || '', 500),
    })),
  }));
  const groupGroups = (groups || []).filter((g) => !g.singleChat).map((g) => ({
    conversation: g.title || '未命名群聊',
    count: g.messages?.length || 0,
    messages: selectMessages(g.messages || [], myName).map((m) => ({
      sourceId: m.messageId || m.openMessageId || '',
      time: m.createTime || '',
      sender: m.sender || '',
      text: truncateText(m.text || m.content || '', 500),
      atMe: Boolean(m.atMe),
      quotedMe: Boolean(m.quotedMe),
      atAll: Boolean(m.atAll),
      fromMe: Boolean(m.fromMe),
    })),
  }));
  const minutesView = (minutes || []).map((m) => ({
    taskUuid: m.taskUuid || m.detail?.taskUuid || '',
    title: m.detail?.title || m.title || '',
    startTime: m.detail?.startTime || m.startTime || '',
    endTime: m.detail?.endTime || m.endTime || '',
    url: m.detail?.url || m.url || '',
    fullSummary: truncateText(m.detail?.fullSummary || '', 12000),
    actions: m.detail?.actions || [],
    keywords: m.detail?.keywords || [],
  }));
  const user = `请把以下钉钉窗口数据整理成结构化工作纪要，返回严格 JSON。

报告日期：${date}
时间窗口：${startText} 至 ${endText}（${timeZone}）
我的姓名：${myName}；统计：总消息 ${stats?.total || 0}，单聊 ${stats?.singleChatCount || 0}，群聊 ${stats?.groupCount || 0}，@我 ${stats?.atMeCount || 0}，回复我 ${stats?.quoteMeCount || 0}，AI 听记 ${minutes.length} 场。

【AI 听记】${JSON.stringify(minutesView)}
【私聊】${JSON.stringify(privateGroups)}
【群聊】${JSON.stringify(groupGroups)}

请输出 JSON 结构（所有文字用简体中文）：
{
  "overview": "2-4 句当日概览，覆盖主要工作、重要私聊、群内 @我待回复重点和会议要点；无数据的方面不要编造",
  "highlights": ["今日重点（最多 6 条）"],
  "items": [
    {
      "category": "会议|私聊|群聊",
      "itemType": "待办|关注|知悉",
      "title": "≤60字短标题",
      "detail": "有依据的原文要点/上下文，可多行",
      "people": "相关人，用中文逗号分隔，可空",
      "source": "会议用『AI 听记《会议名》』；私聊用『私聊·对方名』；群聊用群名",
      "sourceTime": "YYYY-MM-DD HH:mm:ss",
      "priority": "高|中|低",
      "due": "可空，YYYY-MM-DD HH:mm",
      "sourceLink": "只能填给定 url，可空",
      "sourceIds": ["必须来自给定 sourceId 或 taskUuid，至少 1 个"]
    }
  ],
  "topicGroups": [{"theme": "主题", "summary": "概述", "timeRange": "", "sourceIds": []}],
  "missing": ["数据缺口或无法判断的说明"]
}

整理要求：
1）会议：每场 AI 听记都要输出会议要点条目（category=会议, itemType=关注/知悉）；其中的行动项必须单独输出 category=会议, itemType=待办，detail 写清负责人/事项/截止；source 用 AI 听记《标题》，sourceTime 用会议开始时间，sourceLink 用 url，sourceIds 用 taskUuid。无听记时 items 中不得出现会议类，missing 写“本时段无 AI 听记记录”。
2）私聊：逐会话结合前后文提炼真正重要的事项（要归纳上下文、诉求和结论，不要逐条搬运闲聊，也不要只摘录原话），category=私聊；人数多时按会话合并 1-3 条；source 用“私聊·对方名”。
3）群聊：所有 atMe=true 的消息都要覆盖（category=群聊, itemType=待办 表示待我回复，detail 必须含发送人和原文），quotedMe=true 或文本提到${myName}的算关注；与我相关讨论用 itemType=知悉；不能把 atAll=true 当作 @我。source 用群名。不要遗漏任何 @我 的消息，sourceIds 填其 sourceId。
4）所有 sourceIds 必须是输入里真实出现的 id，不能编造。sourceTime 必须是输入里给的时间。detail 不能超出原文依据。每条都要给出依据，没有依据的不写。
5）优先级：明确要我今天回复/处理的为高，普通跟进为中，知悉为低。没有明确截止就留空，不要猜测。
6）只输出 JSON 对象，不要任何其他字符。`;

  return { system: ANALYSIS_SYSTEM, user };
}

export function extractJsonObject(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  try { return JSON.parse(candidate); } catch {}
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { return JSON.parse(candidate.slice(first, last + 1)); } catch {}
  }
  throw new WorkSummaryError('LLM_OUTPUT_INVALID', '模型输出不是有效 JSON');
}

export function normalizeAnalysis(raw, collection, date, nowText) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items = [];
  for (const source of rawItems) {
    if (!source || typeof source !== 'object') continue;
    const category = ['会议', '私聊', '群聊'].includes(source.category) ? source.category : '';
    if (!category) continue;
    const itemType = ['待办', '关注', '知悉'].includes(source.itemType) ? source.itemType : '关注';
    const title = String(source.title || '').trim().slice(0, 120);
    if (!title) continue;
    const sourceIds = Array.isArray(source.sourceIds) ? source.sourceIds.map(String).filter(Boolean) : String(source.sourceIds || '').split(',').map((x) => x.trim()).filter(Boolean);
    const sourceTime = String(source.sourceTime || '').trim();
    items.push({
      category, itemType, title,
      detail: String(source.detail || '').trim(),
      people: String(source.people || '').trim(),
      source: String(source.source || '').trim(),
      sourceTime,
      priority: ['高', '中', '低'].includes(source.priority) ? source.priority : '中',
      due: String(source.due || '').trim(),
      sourceLink: String(source.sourceLink || '').trim(),
      sourceIds: sourceIds.join(','),
      date, firstDate: date, updatedAt: nowText, status: '待处理', remark: '',
    });
  }
  return {
    mode: 'llm',
    overview: String(obj.overview || '').trim(),
    highlights: Array.isArray(obj.highlights) ? obj.highlights.map(String).filter(Boolean).slice(0, 20) : [],
    items,
    topicGroups: Array.isArray(obj.topicGroups) ? obj.topicGroups : [],
    missing: Array.isArray(obj.missing) ? obj.missing.map(String).filter(Boolean) : [],
  };
}

function timeText(ms, timeZone) {
  if (ms === null || ms === undefined || ms === '') return '';
  if (typeof ms === 'number' || /^\d+$/.test(String(ms))) {
    const number = Number(ms);
    if (Number.isFinite(number)) return formatDateTimeAt(new Date(number > 1e12 ? number : number * 1000), timeZone);
  }
  const date = new Date(ms);
  if (!Number.isNaN(date.getTime())) return formatDateTimeAt(date, timeZone);
  return String(ms);
}

function compact(text, max = 500) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function keywordsHasRequest(text) {
  return /(请|麻烦|帮忙|确认|处理|回复|看下|看一下|能否|可以帮|需要你|抓紧|尽快|今天|明日|明天)/.test(String(text || ''));
}

const CONTEXT_TOPIC_TERMS = ['需求', '文档', '接口', '字段', '参数', '权限', '规则', '流程', '数据', '报错', '异常', '配置', '测试', '上线', '发版', '优化', '修复', '版本', '项目', '工单', '审批', '日志', '页面', '弹窗', '报表', '订单', '货主', '仓库', '结算', '入库', '出库', '指令', '字典', '排期', '评估', '评论', '返回值', '任务', '问题'];
const CONTEXT_STOPWORDS = new Set(['the', 'and', 'for', 'with', 'this', 'that', 'class', 'public', 'private', 'return', 'void', 'true', 'false', 'null', 'http', 'https', 'www', 'com', 'cn', 'html', 'dingtalk', 'aliyuncs', 'alicdn', 'value', 'type', 'text', 'action', 'mediaid', 'name', 'apimodelproperty', 'yyyy', 'ddd', 'json', 'model', 'string', 'boolean', 'integer', 'long', 'object', 'list', 'array', 'data', 'dto', 'description']);

function cleanChatText(message) {
  return String(message.text || message.content || '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[[^\]]{0,24}(?:图片|表情|语音|视频|文件)[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[(?:https?:|dingtalk:)\/\/[^\]]+\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]{1,30})\]\((?:https?:|dingtalk:)[^)]+\)/g, '$1')
    .replace(/(?:https?:|dingtalk:)\/\/\S+/g, ' ')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[凭据已隐藏]')
    .replace(/\s+/g, ' ')
    .trim();
}

function isChatterText(text) {
  const bare = text.replace(/[\s\p{P}\p{S}]/gu, '');
  if (bare.length < 2) return true;
  if (/^(哈+|嗯+|哦+|好+|行|可以|对|是|收到|明白|谢谢|晚安|早上好|在吗|在不在|不知道|没有|没事|ok)+$/i.test(bare)) return true;
  return /^\[?(图片|表情|语音|视频|文件)消息?\]?$/.test(text.replace(/\s+/g, ''));
}

function contextTerms(text) {
  const counts = new Map();
  for (const term of CONTEXT_TOPIC_TERMS) {
    let from = 0;
    let count = 0;
    while (true) {
      const at = text.indexOf(term, from);
      if (at < 0) break;
      count += 1;
      from = at + term.length;
    }
    if (count) counts.set(term, count * 3);
  }
  const latin = text.match(/[A-Za-z][A-Za-z0-9_.]{2,}/g) || [];
  for (const word of latin) {
    if (CONTEXT_STOPWORDS.has(word.toLowerCase()) || word.length > 40) continue;
    if (word.length < 3 && !/[A-Z_]/.test(word)) continue;
    counts.set(word, (counts.get(word) || 0) + (word.length <= 4 ? 0.5 : 1) * (/[A-Z]/.test(word) ? 1.5 : 1));
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map((x) => x[0]).slice(0, 4);
}

function clipSummaryText(text, max = 90) {
  return compact(text, max).replace(/^[\s，。；、]+|[\s，。；、]+$/g, '');
}

function summarizePrivateConversation(messages, myName = '') {
  const ordered = [...messages].sort((a, b) => String(a.createTime || '').localeCompare(String(b.createTime || '')));
  const lines = ordered.map((m) => ({ m, text: cleanChatText(m) })).filter((x) => x.text && !isChatterText(x.text));
  if (!lines.length) return null;
  const allText = lines.map((x) => x.text).join(' ');
  if (contextTerms(allText).length === 0) return null;

  // 按时间间隔切段，找信息量最高的讨论段作为上下文，而不是逐条罗列聊天记录。
  const blocks = [];
  let block = [];
  let previous = 0;
  for (const line of lines) {
    const at = Date.parse(String(line.m.createTime || '').replace(' ', 'T'));
    if (block.length && Number.isFinite(at) && Number.isFinite(previous) && at - previous > 120 * 60 * 1000) blocks.push(block), (block = []);
    block.push(line);
    previous = at;
  }
  if (block.length) blocks.push(block);
  const scoreOf = (b) => b.reduce((n, x) => n + contextTerms(x.text).length + (/(请|麻烦|帮忙|确认|处理|看下|看一下|调整|修改|支持|明天|今天|下午)/.test(x.text) ? 2 : 0), 0);
  const best = blocks.sort((a, b) => scoreOf(b) - scoreOf(a))[0] || lines;
  const bestText = best.map((x) => x.text).join(' ');
  const terms = contextTerms(bestText).slice(0, 3);
  const scored = (text) => (text.match(new RegExp(CONTEXT_TOPIC_TERMS.join('|'), 'g')) || []).length * 3
    + (/(请|麻烦|帮忙|确认|处理|看下|看一下|调整|修改|支持|需要|有没有|什么时候)/.test(text) ? 3 : 0)
    + Math.min(80, text.length) / 20;
  const ranked = [...best].sort((a, b) => scored(b.text) - scored(a.text));
  const anchorPool = ranked.filter((x) => x.text.length <= 500);
  const anchor = anchorPool[0] || ranked[0];
  const replies = best.filter((x) => /(改好了|好了|已完成|已处理|没问题|可以了|已发|发了|解决|同意|搞定)/.test(x.text) && x !== anchor);
  const otherCount = lines.length - best.length;
  let summary = `上下文总结：围绕${terms.map((t) => `「${t}」`).join('、')}展开沟通`;
  if (anchor) summary += `，${anchor.m.sender || '对方'}提到「${clipSummaryText(anchor.text)}」`;
  if (replies.length) summary += `，${replies[0].m.sender || '对方'}反馈「${clipSummaryText(replies[0].text, 50)}」`;
  summary += '。';
  if (otherCount > 0) summary += `其余 ${otherCount} 条为日常闲聊或媒体消息，无需跟进。`;
  return summary;
}

function summarizeGroupAtMe(messages, index, myName = '') {
  const m = messages[index];
  const own = cleanChatText(m).replace(/@[^\s]+/g, ' ').replace(/\s+/g, ' ').trim();
  const stamp = Date.parse(String(m.createTime || '').replace(' ', 'T'));
  const near = (messages || []).filter((x) => {
    if (x === m) return false;
    const text = cleanChatText(x);
    if (!text) return false;
    const at = Date.parse(String(x.createTime || '').replace(' ', 'T'));
    return Number.isFinite(stamp) && Number.isFinite(at) && Math.abs(at - stamp) <= 90 * 60 * 1000;
  });
  const terms = contextTerms([own, ...near.map((x) => cleanChatText(x))].join(' ')).slice(0, 3);
  const peers = near.filter((x) => x.sender !== myName && !isChatterText(cleanChatText(x)))
    .sort((a, b) => cleanChatText(b).length - cleanChatText(a).length);
  let summary = terms.length ? `上下文总结：围绕${terms.map((t) => `「${t}」`).join('、')}展开讨论，` : '上下文总结：';
  summary += `${m.sender || '群成员'}在群里 @ 我：「${clipSummaryText(own, 140)}」`;
  if (peers.length) summary += `；${peers[0].sender || '群成员'}提到「${clipSummaryText(cleanChatText(peers[0]), 70)}」`;
  return `${summary}。`;
}

export function buildFallbackAnalysis(collection, date, nowText) {
  const { timeZone, stats, minutes = [], groups = [] } = collection;
  const myName = String(collection?.self?.name || '');
  const items = [];
  const minutesList = minutes || [];
  for (const entry of minutesList) {
    const d = entry.detail || {};
    const title = d.title || entry.title || '未命名会议';
    const startTime = timeText(d.startTime ?? entry.startTime, timeZone);
    const source = `AI 听记《${title}》`;
    const sourceLink = d.url || entry.url || '';
    const sourceId = entry.taskUuid || d.taskUuid || '';
    items.push({
      category: '会议', itemType: '关注', title: `《${title}》会议要点`,
      detail: compact(d.fullSummary || '（无摘要）', 900), people: '', source, sourceTime: startTime,
      priority: '中', due: '', sourceLink, sourceIds: sourceId, date, firstDate: date, updatedAt: nowText, status: '待处理', remark: '',
    });
    for (const action of d.actions || []) {
      const text = typeof action === 'string' ? action : (action.text || action.title || String(action));
      if (!text) continue;
      items.push({
        category: '会议', itemType: '待办', title: compact(text, 60), detail: text, people: '',
        source, sourceTime: startTime, priority: '中', due: '', sourceLink,
        sourceIds: sourceId, date, firstDate: date, updatedAt: nowText, status: '待处理', remark: '',
      });
    }
  }
  for (const g of (groups || []).filter((x) => x.singleChat)) {
    const msgs = g.messages || [];
    if (!msgs.length) continue;
    const name = String(g.title || '未命名私聊').replace(/^私聊·/, '');
    const summary = summarizePrivateConversation(msgs, myName);
    if (!summary) continue;
    const ordered = [...msgs].sort((a, b) => String(a.createTime || '').localeCompare(String(b.createTime || '')));
    const last = ordered[ordered.length - 1];
    const allText = msgs.map((m) => m.text || m.content || '').join(' ');
    items.push({
      category: '私聊', itemType: keywordsHasRequest(allText) ? '待办' : '关注',
      title: `${name} 私聊上下文总结`, detail: summary,
      people: name, source: `私聊·${name}`, sourceTime: last.createTime || '',
      priority: keywordsHasRequest(allText) ? '高' : '中', due: '', sourceLink: '',
      sourceIds: msgs.slice(-5).map((m) => m.messageId || m.openMessageId || '').filter(Boolean).join(','),
      date, firstDate: date, updatedAt: nowText, status: '待处理', remark: '',
    });
  }
  for (const g of (groups || []).filter((x) => !x.singleChat)) {
    const name = g.title || '未命名群聊';
    const groupMsgs = g.messages || [];
    for (let mi = 0; mi < groupMsgs.length; mi += 1) {
      const m = groupMsgs[mi];
      if (!m.atMe) continue;
      const contextSummary = summarizeGroupAtMe(groupMsgs, mi, myName);
      const nearby = groupMsgs.slice(Math.max(0, mi - 2), Math.min(groupMsgs.length, mi + 3))
        .map((x) => `${x.sender || ''}：${compact(x.text || x.content || '', 180)}`).join('；');
      items.push({
        category: '群聊', itemType: '待办', title: `@我：${compact(cleanChatText(m) || m.text || m.content || '', 50)}`,
        detail: contextSummary || `${m.sender || ''}：${compact(m.text || m.content || '', 500)}\n上下文：${nearby}`,
        people: m.sender || '',
        source: name, sourceTime: m.createTime || '', priority: '高', due: '', sourceLink: '',
        sourceIds: m.messageId || m.openMessageId || '', date, firstDate: date, updatedAt: nowText, status: '待处理', remark: '',
      });
    }
    const related = (g.messages || []).filter((m) => !m.atMe && (m.quotedMe || (!m.fromMe && myName && String(m.text || '').includes(myName))));
    for (const m of related.slice(0, 10)) {
      items.push({
        category: '群聊', itemType: '关注', title: `相关讨论：${compact(m.text || m.content || '', 50)}`,
        detail: `${m.sender || ''}：${compact(m.text || m.content || '', 500)}`, people: m.sender || '',
        source: name, sourceTime: m.createTime || '', priority: '中', due: '', sourceLink: '',
        sourceIds: m.messageId || m.openMessageId || '', date, firstDate: date, updatedAt: nowText, status: '待处理', remark: '',
      });
    }
  }
  const n = stats || {};
  const overview = `本时段共收集 ${n.total || 0} 条消息（私聊 ${n.singleChatCount || 0} 条、群聊 ${n.groupCount || 0} 条），其中 @我 ${n.atMeCount || 0} 条、回复我 ${n.quoteMeCount || 0} 条；AI 听记 ${minutesList.length} 场。以上为规则摘要，建议补充 LLM 配置后重新生成以获得更完整的归纳。`;
  const highlights = items.filter((x) => x.itemType === '待办').slice(0, 6).map((x) => x.title);
  return { mode: 'fallback', overview, highlights, items, topicGroups: [], missing: minutesList.length ? [] : ['本时段无 AI 听记记录'] };
}

export function analysisToItems(analysis, date, nowText) {
  return (analysis.items || []).map((item) => ({
    ...item,
    detail: item.detail || '',
    sourceTime: item.sourceTime || nowText.slice(0, 19),
    date, firstDate: date, updatedAt: nowText, status: item.status || '待处理', remark: item.remark || '',
  }));
}
