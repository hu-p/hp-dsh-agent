import { ReleaseError } from './release-client.js';

const API_PREFIX = '/django-release/api';
const MAX_BODY_BYTES = 256 * 1024;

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
      throw new ReleaseError('BODY_TOO_LARGE', '请求体过大');
    }
    chunks.push(buffer);
  }
  if (total === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ReleaseError('INVALID_JSON', '请求体不是合法 JSON');
  }
}

function isTrustedRequest(req) {
  if (req.headers['x-django-release-request'] !== '1') return false;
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

async function buildStatus(client, deps, options = {}) {
  const stored = await deps.readStoredCredentials();
  let loggedIn = client.loggedIn;
  let checkError = '';
  let checkedAt = null;
  const credentialConfigured =
    Boolean(stored.username && stored.password) ||
    Boolean(process.env.RELEASE_USERNAME && process.env.RELEASE_PASSWORD);

  if (options.check !== false && loggedIn) {
    try {
      loggedIn = await client.checkSession();
      checkedAt = new Date().toISOString();
    } catch (error) {
      checkError = error?.message || String(error);
    }
  }

  return {
    baseUrl: client.baseUrl,
    loggedIn,
    username: client.username || stored.username || deps.defaultUsername || '',
    cookieCount: client.cookieCount,
    lastLoginAt: client.lastLoginAt,
    checkedAt,
    checkError,
    credentialConfigured,
    credentialUsername: stored.username || process.env.RELEASE_USERNAME || '',
  };
}

async function resolveClient(deps, explicitBaseUrl) {
  const stored = await deps.readStoredCredentials();
  return deps.getClient(explicitBaseUrl || stored.baseUrl || deps.defaultBaseUrl || '');
}

async function handleLogin(req, deps) {
  const body = await readJsonBody(req);
  const stored = await deps.readStoredCredentials();
  const client = deps.getClient(
    String(body.baseUrl || stored.baseUrl || deps.defaultBaseUrl || '').trim(),
  );
  const username = String(body.username || '').trim();
  const providedPassword = typeof body.password === 'string' ? body.password : '';
  const password =
    providedPassword ||
    stored.password ||
    process.env.RELEASE_PASSWORD ||
    '';

  if (!username) {
    throw new ReleaseError('USERNAME_REQUIRED', '请输入 Watchdog 账号');
  }
  if (!password) {
    throw new ReleaseError('PASSWORD_REQUIRED', '请输入 Watchdog 密码');
  }

  const previous = client.exportSession();
  try {
    await client.login({ username, password });
  } catch (error) {
    client.importSession(previous);
    throw error;
  }

  const baseUrlToSave = String(body.baseUrl || '').trim();
  let credentialSaved = false;
  if (baseUrlToSave || (body.remember !== false && providedPassword)) {
    credentialSaved = await deps.saveCredentials({
      baseUrl: baseUrlToSave,
      username,
      password: body.remember === false ? '' : providedPassword,
    });
  }

  return {
    ok: true,
    status: await buildStatus(client, deps, { check: false }),
    credentialSaved,
    message: '登录成功',
  };
}

export function registerSettingsApi(ctx, deps) {
  const webServer = ctx.get('webServer');
  if (webServer === undefined) return () => {};

  return ctx.effect(
    () =>
      webServer.register({
        auth: 'anonymous',
        kind: 'prefix',
        path: API_PREFIX,
        handler: async (req, res) => {
          try {
            if (!isTrustedRequest(req)) {
              writeJson(res, 403, {
                ok: false,
                error: { code: 'FORBIDDEN', message: '请求来源不可信' },
              });
              return;
            }
            if (req.method !== 'POST') {
              writeJson(res, 405, {
                ok: false,
                error: { code: 'METHOD_NOT_ALLOWED', message: '只支持 POST 请求' },
              });
              return;
            }

            const pathname = new URL(req.url || '/', 'http://dsh.internal').pathname;
            const action = pathname.startsWith(`${API_PREFIX}/`)
              ? pathname.slice(API_PREFIX.length + 1)
              : '';

            if (action === 'status') {
              const body = await readJsonBody(req);
              const client = await resolveClient(deps, body.baseUrl);
              writeJson(res, 200, {
                ok: true,
                status: await buildStatus(client, deps),
              });
              return;
            }

            if (action === 'login') {
              writeJson(res, 200, await handleLogin(req, deps));
              return;
            }

            if (action === 'logout') {
              const body = await readJsonBody(req);
              const client = await resolveClient(deps, body.baseUrl);
              client.clearSession();
              writeJson(res, 200, {
                ok: true,
                status: await buildStatus(client, deps, { check: false }),
                message: '已退出登录',
              });
              return;
            }

            if (action === 'forget') {
              const body = await readJsonBody(req);
              const client = await resolveClient(deps, body.baseUrl);
              await deps.clearStoredCredentials();
              writeJson(res, 200, {
                ok: true,
                status: await buildStatus(client, deps, { check: false }),
                message: '已清除保存的密码',
              });
              return;
            }

            writeJson(res, 404, {
              ok: false,
              error: { code: 'NOT_FOUND', message: '未知的设置接口' },
            });
          } catch (error) {
            const status = error?.code === 'NETWORK_ERROR' ? 502 : 400;
            writeJson(res, status, {
              ok: false,
              error: {
                code: error?.code || 'INTERNAL',
                message: error?.message || String(error),
              },
            });
          }
        },
      }),
    'django-release: settings API',
  );
}
