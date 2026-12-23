import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WorkSummaryError, reportWindow, toRfc3339InZone } from './common.js';

const MAX_BUFFER = 128 * 1024 * 1024;

export function resolveDwsBin(configured = '') {
  const candidates = [];
  if (configured) candidates.push(configured);
  if (process.env.DWS_BIN) candidates.push(process.env.DWS_BIN);
  candidates.push(path.join(os.homedir(), '.local', 'bin', 'dws'));
  candidates.push(path.join(os.homedir(), '.dsh', 'cache', 'dingtalk', 'desktop', 'dws-1.0.71-darwin-arm64', 'dws'));
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return configured || 'dws';
}

function run(cmd, args, timeout = 120000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: 'utf8', timeout, maxBuffer: MAX_BUFFER, windowsHide: true }, (error, stdout, stderr) => {
      if (error) {
        if (error.code === 'ENOENT') {
          reject(new WorkSummaryError('DWS_NOT_FOUND', `找不到 dws 可执行文件：${cmd}。请在设置中填写 dws 路径。`));
          return;
        }
        const detail = String(stderr || stdout || error.message || '').trim().slice(0, 2000);
        reject(new WorkSummaryError('DWS_COMMAND_FAILED', `dws 命令执行失败：${detail || error.message}`));
        return;
      }
      resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

function extractJson(stdout) {
  const text = String(stdout || '').trim();
  try { return JSON.parse(text); } catch {}
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { return JSON.parse(text.slice(first, last + 1)); } catch {}
  }
  throw new WorkSummaryError('DWS_BAD_OUTPUT', `dws 返回内容不是有效 JSON：${text.slice(0, 500)}`);
}

export async function dwsJson(bin, args, timeout = 120000) {
  const { stdout, stderr } = await run(bin, [...args, '--format', 'json'], timeout);
  try {
    return extractJson(stdout);
  } catch (error) {
    if (error instanceof WorkSummaryError) throw error;
    throw new WorkSummaryError('DWS_BAD_OUTPUT', `dws 返回内容不是有效 JSON：${(stdout || stderr || '').slice(0, 500)}`);
  }
}

export async function getDwsAuthStatus(bin) {
  const data = await dwsJson(bin, ['auth', 'status', '--readonly']);
  return {
    authenticated: Boolean(data && data.authenticated !== false && data.success !== false),
    tokenValid: Boolean(data?.token_valid),
    userName: data?.user_name || '',
    corpName: data?.corp_name || '',
    expiresAt: data?.expires_at || '',
    message: data?.message || data?.error || '',
  };
}

export async function getDwsSelf(bin) {
  const data = await dwsJson(bin, ['contact', 'user', 'get-self']);
  const employee = data?.result?.[0]?.orgEmployeeModel || data?.result?.orgEmployeeModel || data?.result?.[0] || {};
  return {
    userId: employee.userId || '',
    openDingTalkId: employee.openDingTalkId || '',
    name: employee.orgUserName || employee.name || '',
    orgName: employee.orgName || '',
    deptName: employee.depts?.[0]?.deptName || '',
    email: employee.orgEmail || '',
  };
}

export async function listWindowMessages(bin, startText, endText) {
  const data = await dwsJson(bin, [
    'chat', 'message', 'list-all', '--start', startText, '--end', endText,
    '--page-all', '--limit', '100', '--page-limit', '50', '--no-reactions',
  ], 300000);
  if (data?.success === false) {
    throw new WorkSummaryError('DWS_MESSAGE_FAILED', `读取钉钉消息失败：${data?.message || data?.error || '未知错误'}`);
  }
  const list = data?.result?.conversationMessagesList;
  if (!Array.isArray(list)) throw new WorkSummaryError('DWS_BAD_OUTPUT', 'dws 消息返回缺少 result.conversationMessagesList');
  return {
    groups: list,
    paging: data?.paging || {},
    total: Number(data?.paging?.total ?? list.reduce((n, g) => n + (g.messages?.length || 0), 0)),
  };
}

export async function searchWindowMinutes(bin, start, end) {
  const data = await dwsJson(bin, [
    'minutes', '+search', '--start', toRfc3339InZone(start), '--end', toRfc3339InZone(end),
    '--scope', 'all', '--page-all',
  ], 300000);
  if (data?.ok === false) {
    return { minutes: [], complete: Boolean(data?.data?.complete), warning: String(data?.error || data?.outcome || 'AI 听记检索失败') };
  }
  const minutes = Array.isArray(data?.data?.minutes) ? data.data.minutes : [];
  return { minutes, complete: data?.data?.complete !== false, warning: '' };
}

function parseActionText(action) {
  if (typeof action === 'string') {
    try {
      const parsed = JSON.parse(action);
      return parsed?.value || parsed?.text || parsed?.content || action;
    } catch { return action; }
  }
  return action?.value || action?.text || action?.content || JSON.stringify(action || '');
}

export async function getMinuteDetail(bin, taskUuid) {
  const data = await dwsJson(bin, [
    'minutes', '+detail', '--id', String(taskUuid), '--artifacts', 'basic,summary,keywords,todos',
  ], 300000);
  const summary = data?.summary?.result?.fullSummary || data?.summary?.result?.summary || '';
  const rawActions = data?.todos?.result?.actions;
  const actions = Array.isArray(rawActions) ? rawActions.map(parseActionText).filter(Boolean) : [];
  const todoList = data?.todos?.result?.dingtalkTodoList || [];
  const basic = data?.basic?.result || {};
  return {
    taskUuid: String(taskUuid),
    title: basic.title || data?.title || '',
    startTime: basic.startTime || data?.startTime || '',
    endTime: basic.endTime || data?.endTime || '',
    url: basic.url || data?.url || '',
    fullSummary: String(summary || ''),
    keywords: Array.isArray(data?.keywords?.result?.keywords) ? data.keywords.result.keywords : [],
    actions,
    todoList: Array.isArray(todoList) ? todoList.map((item) => ({ title: item.title || item.minutesTodoId || '', executorList: item.executorList || [] })) : [],
    complete: data?.complete !== false,
  };
}

function messageText(message) {
  if (typeof message.text === 'string' && message.text.trim()) return message.text.trim();
  if (typeof message.content === 'string' && message.content.trim()) return message.content.trim();
  return '';
}

export function buildMessageViews(groups, myOpenDingTalkId, myName = '') {
  const out = [];
  for (const group of groups || []) {
    const conversation = group.title || group.openConversationId || '未命名会话';
    for (const message of group.messages || []) {
      const atIds = Array.isArray(message.atOpenDingTalkIds) ? message.atOpenDingTalkIds : [];
      const quoted = message.quotedMessage || null;
      const text = messageText(message);
        const view = {
          ...message,
          conversation,
          text,
          atMe: atIds.includes(myOpenDingTalkId),
          atAll: Boolean(message.atAll),
          quotedMe: Boolean(quoted && ((quoted.senderOpenDingTalkId && quoted.senderOpenDingTalkId === myOpenDingTalkId) || (myName && quoted.sender === myName))),
          fromMe: Boolean(message.senderOpenDingTalkId && message.senderOpenDingTalkId === myOpenDingTalkId),
        };
        Object.assign(message, view);
        out.push(view);
    }
  }
  return out;
}

export function countMessageViewStats(groups, views) {
  let singleChatCount = 0;
  for (const group of groups || []) if (group.singleChat) singleChatCount += group.messages?.length || 0;
  return {
    total: views.length,
    conversations: (groups || []).length,
    singleChatCount,
    groupCount: views.length - singleChatCount,
    atMeCount: views.filter((m) => m.atMe).length,
    quoteMeCount: views.filter((m) => m.quotedMe).length,
  };
}

export async function collectWindowData({ bin, dateKey, timeZone, now = new Date() }) {
  const window = reportWindow(dateKey, timeZone, now);
  const startText = formatDwsText(window.start, timeZone);
  const endText = formatDwsText(window.end, timeZone);
  const auth = await getDwsAuthStatus(bin);
  if (!auth.authenticated || auth.tokenValid === false) {
    throw new WorkSummaryError('DWS_AUTH_REQUIRED', `DWS 未登录或登录已过期，请先在终端执行 dws auth login 后重试（${auth.message || auth.userName || 'auth status'}）。`);
  }
  const self = await getDwsSelf(bin);
  if (!self.openDingTalkId) throw new WorkSummaryError('DWS_SELF_FAILED', '无法从 dws contact user get-self 获取当前用户 openDingTalkId');
  const messageData = await listWindowMessages(bin, startText, endText);
  const views = buildMessageViews(messageData.groups, self.openDingTalkId, self.name);
  const minutesSearch = await searchWindowMinutes(bin, window.start, window.end);
  const minutes = [];
  for (const item of minutesSearch.minutes) {
    try {
      const detail = await getMinuteDetail(bin, item.taskUuid);
      minutes.push({ ...item, detail });
    } catch (error) {
      minutes.push({ ...item, detail: null, detailError: error?.message || String(error) });
    }
  }
  return {
    date: dateKey,
    timeZone,
    window,
    startText,
    endText,
    self,
    groups: messageData.groups,
    messages: views,
    messagePaging: messageData.paging,
    stats: countMessageViewStats(messageData.groups, views),
    minutes,
    minutesComplete: minutesSearch.complete,
    minutesWarning: minutesSearch.warning || '',
    warnings: [
      minutesSearch.warning,
      ...minutes.filter((m) => m.detailError).map((m) => `AI 听记 ${m.title || m.taskUuid} 详情读取失败：${m.detailError}`),
    ].filter(Boolean),
  };
}

export function formatDwsText(date, timeZone = 'Asia/Shanghai') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const p = Object.fromEntries(parts.filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}`;
}
