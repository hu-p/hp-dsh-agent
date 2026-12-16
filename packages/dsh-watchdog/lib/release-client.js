const DEFAULT_TIMEOUT_MS = 30000;
const MAX_REDIRECTS = 5;

export class ReleaseError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ReleaseError';
    this.code = code;
    this.details = details;
  }
}

export function normalizeBaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new ReleaseError('INVALID_BASE_URL', `Watchdog 地址不合法：${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ReleaseError('INVALID_BASE_URL', 'Watchdog 地址只支持 http 或 https');
  }
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}

export function extractCsrfToken(html) {
  const patterns = [
    /<input[^>]*\bname=["']csrfmiddlewaretoken["'][^>]*\bvalue=["']([^"']+)["']/i,
    /<input[^>]*\bvalue=["']([^"']+)["'][^>]*\bname=["']csrfmiddlewaretoken["']/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }
  return '';
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeHtml(value) {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1]?.toLowerCase() === 'x';
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function stripHtml(value) {
  return decodeHtml(value.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseChangelist(html) {
  const totalMatch =
    html.match(/([\d,]+)\s*条结果/) ||
    html.match(/([\d,]+)\s+results?/i);
  const total = totalMatch ? Number(totalMatch[1].replace(/,/g, '')) : undefined;

  const tableMatch = html.match(/<table[^>]*\bid=["']result_list["'][^>]*>([\s\S]*?)<\/table>/i);
  if (!tableMatch) return { rows: [], total: total ?? 0 };

  const tbodyMatch = tableMatch[1].match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  const body = tbodyMatch ? tbodyMatch[1] : tableMatch[1];
  const rows = [];

  for (const rowMatch of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const rowHtml = rowMatch[1];
    if (!rowHtml.includes('field-app_env')) continue;

    const fields = {};
    for (const cell of rowHtml.matchAll(
      /<td[^>]*\bclass=["'][^"']*\bfield-([a-z0-9_]+)\b[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi,
    )) {
      fields[cell[1]] = stripHtml(cell[2]);
    }

    const idMatch =
      rowHtml.match(/\bname=["']_selected_action["'][^>]*\bvalue=["'](\d+)["']/i) ||
      rowHtml.match(/\bvalue=["'](\d+)["'][^>]*\bname=["']_selected_action["']/i);
    if (!idMatch) continue;

    rows.push({
      id: Number(idMatch[1]),
      env: fields.app_env || '',
      namespace: fields.app_namespace || '',
      type: fields.app_type || '',
      appNo: fields.app_no || '',
      description: fields.app_describe || '',
      manager: fields.app_manager || '',
      businessUnit: fields.business_unit || '',
      productLine: fields.product_line || '',
      image: fields.container_image || '',
      version: fields.container_version || '',
      replicas: fields.replicas || '',
      grayVersion: fields.gray_container_version || '',
      port: fields.app_port || '',
      enabled: fields.enable_flag || '',
      requestCount24h: fields.request_count_24h || '',
    });
  }

  return { rows, total: total ?? rows.length };
}

function extractAdminMessage(html) {
  const patterns = [
    /<ul[^>]*class=["'][^"']*messagelist[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i,
    /<div[^>]*class=["'][^"']*(?:alert|message)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
  ];
  for (const pattern of patterns) {
    const match = String(html || '').match(pattern);
    if (match) {
      const text = stripHtml(match[1]);
      if (text) return text.slice(0, 500);
    }
  }
  return '';
}

export class ReleaseClient {
  constructor({ baseUrl, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.timeoutMs = Number(timeoutMs) > 0 ? Number(timeoutMs) : DEFAULT_TIMEOUT_MS;
    this.cookies = new Map();
    this.username = '';
    this.lastLoginAt = null;
  }

  get cookieCount() {
    return this.cookies.size;
  }

  get loggedIn() {
    return this.cookies.has('sessionid') && Boolean(this.lastLoginAt);
  }

  requireBaseUrl() {
    if (!this.baseUrl) {
      throw new ReleaseError(
        'MISSING_BASE_URL',
        '请先在「设置 → Watchdog」中配置 Watchdog 地址',
      );
    }
  }

  clearSession() {
    this.cookies.clear();
    this.lastLoginAt = null;
    this.username = '';
  }

  /** Copy the live session values without exposing them to the browser. */
  exportSession() {
    return {
      cookies: [...this.cookies.entries()],
      username: this.username,
      lastLoginAt: this.lastLoginAt,
    };
  }

  /** Restore a session snapshot after a failed re-login attempt. */
  importSession(snapshot) {
    if (!snapshot) return;
    this.cookies = new Map(Array.isArray(snapshot.cookies) ? snapshot.cookies : []);
    this.username = typeof snapshot.username === 'string' ? snapshot.username : '';
    this.lastLoginAt = snapshot.lastLoginAt || null;
  }

  /** Verify the cookie session against a cheap admin page. */
  async checkSession() {
    this.requireBaseUrl();
    if (!this.loggedIn) return false;
    const url = new URL('/admin/', this.baseUrl).toString();
    const response = await this.request(url, {
      headers: {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    const html = await response.text();
    if (
      (response.url || '').includes('/admin/login/') ||
      /id=["']login-form["']/i.test(html)
    ) {
      this.clearSession();
      return false;
    }
    if (!response.ok) {
      throw new ReleaseError(
        'SESSION_CHECK_FAILED',
        `检查登录状态失败：HTTP ${response.status}`,
      );
    }
    return true;
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  captureCookies(response) {
    const values =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [];
    if (values.length === 0) {
      const single = response.headers.get('set-cookie');
      if (single) values.push(single);
    }
    for (const raw of values) {
      const pair = raw.split(';', 1)[0];
      const index = pair.indexOf('=');
      if (index <= 0) continue;
      this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }

  async request(url, options = {}, redirectCount = 0) {
    if (redirectCount > MAX_REDIRECTS) {
      throw new ReleaseError('TOO_MANY_REDIRECTS', '登录跳转次数过多，请检查 Watchdog 地址');
    }

    const headers = new Headers(options.headers || {});
    headers.set('user-agent', 'DSH-Watchdog-Plugin/0.2.1');
    if (this.cookies.size > 0) headers.set('cookie', this.cookieHeader());

    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
        redirect: 'manual',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const cause = error?.cause?.message ? `：${error.cause.message}` : '';
      throw new ReleaseError('NETWORK_ERROR', `无法连接 Watchdog ${this.baseUrl}${cause}`, {
        cause: error?.message,
      });
    }

    this.captureCookies(response);

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (location) {
        const nextUrl = new URL(location, url).toString();
        const currentMethod = String(options.method || 'GET').toUpperCase();
        const method =
          response.status === 303 ||
          ((response.status === 301 || response.status === 302) && currentMethod === 'POST')
            ? 'GET'
            : currentMethod;
        const nextOptions = { ...options, method };
        if (method === 'GET') delete nextOptions.body;
        return this.request(nextUrl, nextOptions, redirectCount + 1);
      }
    }

    return response;
  }

  async login({ username, password } = {}) {
    this.requireBaseUrl();
    if (!username || !password) {
      throw new ReleaseError('MISSING_CREDENTIALS', '缺少登录账号或密码');
    }

    this.clearSession();
    const loginUrl = new URL('/admin/login/', this.baseUrl).toString();
    const accept = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

    const loginPage = await this.request(loginUrl, { headers: { accept } });
    const loginHtml = await loginPage.text();
    if (!loginPage.ok) {
      throw new ReleaseError('LOGIN_PAGE_FAILED', `打开登录页失败：HTTP ${loginPage.status}`);
    }

    const token = extractCsrfToken(loginHtml);
    if (!token) {
      throw new ReleaseError(
        'CSRF_TOKEN_NOT_FOUND',
        '登录页未找到 csrfmiddlewaretoken，可能不是预期的 Django admin 登录页',
      );
    }

    const body = new URLSearchParams({
      csrfmiddlewaretoken: token,
      username,
      password,
      next: '/admin/',
    });

    const response = await this.request(loginUrl, {
      method: 'POST',
      headers: {
        accept,
        'content-type': 'application/x-www-form-urlencoded',
        referer: loginUrl,
        origin: this.baseUrl,
      },
      body: body.toString(),
    });
    const finalHtml = await response.text();
    const finalUrl = response.url || loginUrl;

    if (finalUrl.includes('/admin/login/') || /id=["']login-form["']/i.test(finalHtml)) {
      throw new ReleaseError('LOGIN_FAILED', '登录失败：账号或密码错误，或账号没有 admin 权限');
    }
    if (!response.ok) {
      throw new ReleaseError('LOGIN_FAILED', `登录请求失败：HTTP ${response.status}`);
    }

    this.username = username;
    this.lastLoginAt = new Date().toISOString();
    return {
      baseUrl: this.baseUrl,
      username,
      loggedIn: true,
      cookieCount: this.cookieCount,
      loggedInAt: this.lastLoginAt,
    };
  }

  async fetchChangelistPage(query, { page = 1 } = {}) {
    this.requireBaseUrl();
    const keyword = String(query || '').trim();
    if (!keyword) {
      throw new ReleaseError('MISSING_QUERY', '请提供应用关键字，例如 your-app');
    }
    if (!this.loggedIn) {
      throw new ReleaseError('LOGIN_REQUIRED', '尚未登录 Watchdog');
    }

    const url = new URL('/admin/mgmt_apps/k8sappdeployconfig/', this.baseUrl);
    url.searchParams.set('q', keyword);
    if (Number(page) > 1) url.searchParams.set('p', String(Number(page)));
    const response = await this.request(url.toString(), {
      headers: {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    const html = await response.text();
    if (
      /id=["']login-form["']/i.test(html) ||
      (response.url || '').includes('/admin/login/')
    ) {
      throw new ReleaseError('LOGIN_REQUIRED', '登录已失效，需要重新登录');
    }
    if (!response.ok) {
      throw new ReleaseError('LIST_FAILED', `查询发版列表失败：HTTP ${response.status}`);
    }
    return { url: url.toString(), response, html };
  }

  async findChangelistRow(query, id) {
    const numericId = Number(id);
    let page = 1;
    let seen = 0;

    while (page <= 100) {
      const { url, html } = await this.fetchChangelistPage(query, { page });
      const parsed = parseChangelist(html);
      const row = parsed.rows.find((item) => Number(item.id) === numericId);
      if (row) return { row, html, pageUrl: url };

      seen += parsed.rows.length;
      if (parsed.rows.length === 0 || seen >= parsed.total) break;
      page += 1;
    }

    throw new ReleaseError(
      'TARGET_NOT_FOUND',
      `在 “${String(query).trim()}” 的查询结果中没有找到 ID ${numericId}`,
    );
  }

  async previewDeploy(query, { id, newVersion } = {}) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new ReleaseError('INVALID_ACTION_ID', '发版目标 ID 不合法');
    }
    const version = String(newVersion || '').trim();
    if (!version) {
      throw new ReleaseError('MISSING_VERSION', '请提供要发布的目标版本号 newVersion');
    }

    const { row, html, pageUrl } = await this.findChangelistRow(query, numericId);
    const csrfToken = extractCsrfToken(html);
    if (!csrfToken) {
      throw new ReleaseError(
        'CSRF_TOKEN_NOT_FOUND',
        '发版页面未找到 csrfmiddlewaretoken，无法提交发版请求',
      );
    }
    return { row, csrfToken, pageUrl };
  }

  async deploy({ query, id, newVersion, deployType = 'normal' } = {}) {
    const preview = await this.previewDeploy(query, { id, newVersion });
    const mode = String(deployType || 'normal').trim() || 'normal';
    if (!['normal', 'gray'].includes(mode)) {
      throw new ReleaseError(
        'INVALID_DEPLOY_TYPE',
        '发版模式仅支持 normal（正常发版）或 gray（灰度发版）',
      );
    }
    const body = new URLSearchParams({
      csrfmiddlewaretoken: preview.csrfToken,
      _selected_action: String(preview.row.id),
      deploy_type: mode,
      new_version_no: String(newVersion).trim(),
      action: 'quick_deploy',
      confirm: '确定',
    });

    const response = await this.request(preview.pageUrl, {
      method: 'POST',
      headers: {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'content-type': 'application/x-www-form-urlencoded',
        referer: preview.pageUrl,
        origin: this.baseUrl,
      },
      body: body.toString(),
    });
    const html = await response.text();
    if (
      /id=["']login-form["']/i.test(html) ||
      (response.url || '').includes('/admin/login/')
    ) {
      throw new ReleaseError('LOGIN_REQUIRED', '登录已失效，需要重新登录');
    }
    const message = extractAdminMessage(html);
    if (!response.ok) {
      throw new ReleaseError(
        'DEPLOY_FAILED',
        `发版请求失败：HTTP ${response.status}${message ? `，${message}` : ''}`,
        { httpStatus: response.status, finalUrl: response.url },
      );
    }
    return {
      id: preview.row.id,
      env: preview.row.env,
      namespace: preview.row.namespace,
      appNo: preview.row.appNo,
      newVersion: String(newVersion).trim(),
      deployType: mode,
      httpStatus: response.status,
      finalUrl: response.url || preview.pageUrl,
      message: message || '已提交发版请求',
    };
  }

  async list(query, { limit = 50 } = {}) {
    this.requireBaseUrl();
    const keyword = String(query || '').trim();
    if (!keyword) {
      throw new ReleaseError('MISSING_QUERY', '请提供应用关键字，例如 your-app');
    }
    if (!this.loggedIn) {
      throw new ReleaseError('LOGIN_REQUIRED', '尚未登录 Watchdog');
    }

    const max = Math.max(1, Math.min(200, Number(limit) || 50));
    const rows = [];
    const seen = new Set();
    let total = 0;
    let page = 1;

    while (rows.length < max && page <= 100) {
      const { html } = await this.fetchChangelistPage(keyword, { page });
      const parsed = parseChangelist(html);
      total = parsed.total;
      let added = 0;

      for (const row of parsed.rows) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        rows.push(row);
        added += 1;
        if (rows.length >= max) break;
      }

      if (added === 0 || parsed.rows.length === 0 || rows.length >= total) break;
      page += 1;
    }

    return { total, rows };
  }
}
