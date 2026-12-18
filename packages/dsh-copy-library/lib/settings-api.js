import { CopyLibraryError } from './library.js';

export const API_PREFIX = '/dsh-copy-library/api';
const REQUEST_HEADER = 'x-dsh-copy-library-request';
const MAX_BODY_BYTES = 32 * 1024 * 1024;
const ACTIONS = new Set([
  'snapshot',
  'create',
  'update',
  'delete',
  'set_pinned',
  'preview_import',
  'import',
]);

function writeJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_BODY_BYTES) {
      throw new CopyLibraryError('BODY_TOO_LARGE', '请求体过大');
    }
    chunks.push(buffer);
  }
  if (total === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new CopyLibraryError('INVALID_JSON', '请求体不是合法 JSON');
  }
}

function isTrustedRequest(req) {
  if (req.headers[REQUEST_HEADER] !== '1') return false;
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') {
    return false;
  }
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const url = new URL(origin);
    if (url.protocol === 'dsh-app:') return true;
    return (
      url.hostname === '127.0.0.1' ||
      url.hostname === 'localhost' ||
      url.hostname === '::1'
    );
  } catch {
    return false;
  }
}

function fail(res, status, code, message, details) {
  const error = { code, message };
  if (details !== undefined) error.details = details;
  writeJson(res, status, { ok: false, error });
}

async function dispatch(action, body, service) {
  switch (action) {
    case 'snapshot':
      return service.getSnapshot();
    case 'create':
      return service.createSnippet(body);
    case 'update':
      return service.updateSnippet(body.id, body);
    case 'delete':
      return service.deleteSnippet(body.id);
    case 'set_pinned':
      return service.setPinned(body.id, body.pinned);
    case 'preview_import':
      return service.previewImport(body.raw);
    case 'import':
      return service.importLibrary(body.raw, body.mode);
    default:
      throw new CopyLibraryError('UNKNOWN_ACTION', '未知的文案库操作');
  }
}

export function registerSettingsApi(ctx, service) {
  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : ctx.webServer;
  if (!webServer) return () => {};

  return ctx.effect(
    () =>
      webServer.register({
        auth: 'anonymous',
        kind: 'prefix',
        path: API_PREFIX,
        handler: async (req, res) => {
          try {
            if (!isTrustedRequest(req)) {
              fail(res, 403, 'FORBIDDEN', '请求来源不可信');
              return;
            }
            if (req.method !== 'POST') {
              fail(res, 405, 'METHOD_NOT_ALLOWED', '只支持 POST 请求');
              return;
            }

            const pathname = new URL(req.url || '/', 'http://dsh.internal').pathname;
            const action = pathname.startsWith(`${API_PREFIX}/`)
              ? pathname.slice(API_PREFIX.length + 1)
              : '';
            if (!ACTIONS.has(action)) {
              fail(res, 404, 'UNKNOWN_ACTION', '未知的文案库操作');
              return;
            }

            const body = await readJsonBody(req);
            if (body === null || typeof body !== 'object' || Array.isArray(body)) {
              fail(res, 400, 'INVALID_JSON', '请求体必须是 JSON 对象');
              return;
            }
            const data = await dispatch(action, body, service);
            writeJson(res, 200, { ok: true, data });
          } catch (error) {
            if (error instanceof CopyLibraryError) {
              const status =
                error.code === 'BODY_TOO_LARGE'
                  ? 413
                  : error.code === 'INVALID_JSON'
                    ? 400
                    : error.code === 'UNKNOWN_ACTION'
                      ? 404
                      : 400;
              fail(res, status, error.code, error.message, error.details);
              return;
            }
            console.error('[dsh-copy-library] API error:', error);
            fail(res, 500, 'INTERNAL_ERROR', '文案库服务内部错误，请稍后重试');
          }
        },
      }),
    'dsh-copy-library: settings API',
  );
}
