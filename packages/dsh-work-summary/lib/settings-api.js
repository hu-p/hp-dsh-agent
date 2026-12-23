import { WorkSummaryError, isWorkSummaryError } from './common.js';
import { buildWorkSummaryBrowserPage, buildWorkSummaryBrowserError } from './browser-page.js';

export const API_PREFIX = '/dsh-work-summary/api';
export const APP_PREFIX = '/dsh-work-summary/app';
const REQUEST_HEADER = 'x-dsh-work-summary-request';
const MAX_BODY_BYTES = 32 * 1024 * 1024;
const ACTIONS = new Set(['snapshot', 'settings', 'generate', 'board', 'item_add', 'item_update', 'item_status', 'supplement', 'status', 'open_report_file', 'app_url']);

function writeJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function writeHtml(res, status, html) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(html);
}

async function readJsonBody(req) {
  const chunks = []; let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_BODY_BYTES) throw new WorkSummaryError('BODY_TOO_LARGE', '请求体过大');
    chunks.push(buffer);
  }
  if (total === 0) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new WorkSummaryError('INVALID_JSON', '请求体不是合法 JSON'); }
}

function isTrustedRequest(req) {
  if (req.headers[REQUEST_HEADER] !== '1') return false;
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    if (url.protocol === 'dsh-app:') return true;
    return url.hostname === '127.0.0.1' || url.hostname === 'localhost' || url.hostname === '::1';
  } catch { return false; }
}

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  writeJson(res, status, { ok: false, error });
}

export function registerSettingsApi(ctx, service) {
  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : ctx.webServer;
  if (!webServer) return () => {};
  const disposeApi = ctx.effect(
    () => webServer.register({
      auth: 'anonymous', kind: 'prefix', path: API_PREFIX,
      handler: async (req, res) => {
        try {
          if (!isTrustedRequest(req)) { fail(res, 403, 'FORBIDDEN', '请求来源不可信'); return; }
          if (req.method !== 'POST') { fail(res, 405, 'METHOD_NOT_ALLOWED', '只支持 POST 请求'); return; }
          const pathname = new URL(req.url || '/', 'http://dsh.internal').pathname;
          const action = pathname.startsWith(`${API_PREFIX}/`) ? pathname.slice(API_PREFIX.length + 1) : '';
          if (!ACTIONS.has(action)) { fail(res, 404, 'UNKNOWN_ACTION', '未知的工作纪要操作'); return; }
          const body = await readJsonBody(req);
          if (body === null || typeof body !== 'object' || Array.isArray(body)) { fail(res, 400, 'INVALID_JSON', '请求体必须是 JSON 对象'); return; }
          if (action === 'app_url') {
            const origin = typeof webServer.getOrigin === 'function' ? webServer.getOrigin() : '';
            if (!origin) throw new WorkSummaryError('APP_URL_UNAVAILABLE', '当前环境无法生成浏览器页面地址');
            const url = new URL(APP_PREFIX, origin);
            if (body.date) url.searchParams.set('date', String(body.date));
            writeJson(res, 200, { ok: true, data: { url: url.toString(), date: body.date || '' } });
            return;
          }
          const data = await service.request(action, body);
          writeJson(res, 200, { ok: true, data });
        } catch (error) {
          if (isWorkSummaryError(error)) {
            const status = error.code === 'BODY_TOO_LARGE' ? 413 : error.code === 'INVALID_JSON' ? 400 : error.code === 'UNKNOWN_ACTION' ? 404 : 400;
            fail(res, status, error.code, error.message, error.details); return;
          }
          console.error('[dsh-work-summary] API error:', error);
          fail(res, 500, 'INTERNAL_ERROR', '工作纪要服务内部错误，请稍后重试');
        }
      },
    }),
    'dsh-work-summary: settings API',
  );
  const disposeApp = ctx.effect(
    () => webServer.register({
      auth: 'anonymous', kind: 'prefix', path: APP_PREFIX,
      handler: async (req, res) => {
        try {
          if (req.method !== 'GET' && req.method !== 'HEAD') { writeHtml(res, 405, buildWorkSummaryBrowserError('仅支持 GET 请求')); return; }
          const url = new URL(req.url || '/', 'http://dsh.internal');
          const query = url.searchParams.get('date') || '';
          const snapshot = await service.request('snapshot', query ? { date: query } : {});
          writeHtml(res, 200, buildWorkSummaryBrowserPage(snapshot));
        } catch (error) {
          const message = isWorkSummaryError(error) ? error.message : '工作纪要浏览器页面加载失败';
          writeHtml(res, isWorkSummaryError(error) ? 400 : 500, buildWorkSummaryBrowserError(message));
        }
      },
    }),
    'dsh-work-summary: browser page',
  );
  return () => { disposeApi(); disposeApp(); };
}
