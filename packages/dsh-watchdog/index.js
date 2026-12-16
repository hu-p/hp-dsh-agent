import {
  ReleaseClient,
  ReleaseError,
  normalizeBaseUrl,
} from './lib/release-client.js';
import { registerSettingsApi } from './lib/settings-api.js';
import { randomBytes } from 'node:crypto';

export const name = 'dsh-watchdog-plugin';
export const inject = ['tools', 'credentials'];

const CREDENTIAL_KEY = 'dsh-watchdog/credentials';
const LEGACY_CREDENTIAL_KEY = 'django-release/credentials';

const ROW_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'number', description: '勾选的镜像序号，发版时作为 _selected_action。' },
    env: { type: 'string', description: '应用环境。' },
    namespace: { type: 'string', description: 'Kubernetes 命名空间。' },
    type: { type: 'string', description: '应用类型。' },
    appNo: { type: 'string', description: '应用编号。' },
    description: { type: 'string', description: '应用描述。' },
    manager: { type: 'string', description: '负责人。' },
    businessUnit: { type: 'string', description: '业务单元。' },
    productLine: { type: 'string', description: '产品线。' },
    image: { type: 'string', description: '镜像项目。' },
    version: { type: 'string', description: '当前正式版本。' },
    replicas: { type: 'string', description: '副本个数。' },
    grayVersion: { type: 'string', description: '灰度版本。' },
    port: { type: 'string', description: '应用端口。' },
    enabled: { type: 'string', description: '启用状态。' },
    requestCount24h: { type: 'string', description: '24 小时请求次数。' },
  },
};

function textRender(text) {
  return () => [{ type: 'text', text }];
}

function toParameterSchema(parameters = {}) {
  const properties = {};
  const required = [];

  for (const [name, definition] of Object.entries(parameters)) {
    const { required: isRequired, ...schema } = definition;
    properties[name] = schema;
    if (isRequired === true) required.push(name);
  }

  return {
    type: 'object',
    properties,
    ...(required.length ? { required } : {}),
  };
}

function registerTool(ctx, spec, disposers) {
  disposers.push(
    ctx.tools.register({
      ...spec,
      parameters: toParameterSchema(spec.parameters),
    }),
  );
}

function renderRows(value) {
  const header = `查询 “${value.query}” 共 ${value.total} 条，返回 ${value.count} 条：`;
  if (!Array.isArray(value.rows) || value.rows.length === 0) return `${header}\n没有匹配的应用。`;
  const lines = [
    header,
    '',
    '| 镜像序号 | 环境 | 命名空间 | 应用编号 | 正式版本 |',
    '| --- | --- | --- | --- | --- |',
    ...value.rows.map(
      (row) =>
        `| ${row.id} | ${row.env} | ${row.namespace} | ${row.appNo} | ${row.version} |`,
    ),
  ];
  return lines.join('\n');
}

export function apply(ctx, config = {}) {
  const clients = new Map();
  const previews = new Map();
  const defaultBaseUrl = normalizeBaseUrl(
    config.baseUrl || process.env.RELEASE_BASE_URL || '',
  );
  const defaultUsername = String(
    config.username || process.env.RELEASE_USERNAME || '',
  ).trim();
  const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : 30000;

  function getClient(baseUrl) {
    const normalized = normalizeBaseUrl(baseUrl || defaultBaseUrl);
    let client = clients.get(normalized);
    if (!client) {
      client = new ReleaseClient({ baseUrl: normalized, timeoutMs });
      clients.set(normalized, client);
    }
    return client;
  }

  async function getConfiguredClient(explicitBaseUrl) {
    const stored = await readStoredCredentials();
    return getClient(explicitBaseUrl || stored.baseUrl || defaultBaseUrl);
  }

  async function readStoredCredentials() {
    try {
      let record = await ctx.credentials.readRecord(CREDENTIAL_KEY);
      if (!record) record = await ctx.credentials.readRecord(LEGACY_CREDENTIAL_KEY);
      if (!record) return {};
      if (record.kind === 'api-key') {
        const fromEnv = record.env || {};
        if (fromEnv.baseUrl || fromEnv.username || fromEnv.password) {
          return {
            baseUrl: typeof fromEnv.baseUrl === 'string' ? fromEnv.baseUrl : '',
            username: typeof fromEnv.username === 'string' ? fromEnv.username : '',
            password: typeof fromEnv.password === 'string' ? fromEnv.password : '',
          };
        }
        if (record.key) {
          try {
            const parsed = JSON.parse(record.key);
            return {
              baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
              username: typeof parsed.username === 'string' ? parsed.username : '',
              password: typeof parsed.password === 'string' ? parsed.password : '',
            };
          } catch {
            return { baseUrl: '', username: '', password: record.key };
          }
        }
      }
    } catch {
      // 凭据服务不可用时退回环境变量，不阻断只读查询。
    }
    return {};
  }

  async function resolveCredentials(args = {}) {
    const stored = await readStoredCredentials();
    const username = String(
      args.username || defaultUsername || process.env.RELEASE_USERNAME || stored.username || '',
    ).trim();
    const password = String(
      args.password || process.env.RELEASE_PASSWORD || stored.password || '',
    );
    return { username, password };
  }

  async function saveCredentials({ baseUrl, username, password } = {}) {
    if (!baseUrl && !username && !password) return false;
    try {
      await ctx.credentials.modifyRecord(CREDENTIAL_KEY, async (current) => {
        const env = current?.kind === 'api-key' ? { ...(current.env || {}) } : {};
        if (baseUrl) env.baseUrl = baseUrl;
        if (username) env.username = username;
        if (password) env.password = password;
        const next = { kind: 'api-key', env };
        return next;
      });
      return true;
    } catch (error) {
      throw new ReleaseError(
        'CREDENTIAL_SAVE_FAILED',
        `凭据保存失败：${error?.message || String(error)}`,
      );
    }
  }

  async function clearStoredCredentials() {
    for (const key of [CREDENTIAL_KEY, LEGACY_CREDENTIAL_KEY]) {
      try {
        const current = await ctx.credentials.readRecord(key);
        if (!current) continue;
        if (current.kind !== 'api-key') {
          await ctx.credentials.deleteRecord(key);
          continue;
        }
        const env = { ...(current.env || {}) };
        delete env.username;
        delete env.password;
        if (Object.keys(env).length === 0) {
          await ctx.credentials.deleteRecord(key);
        } else {
          await ctx.credentials.modifyRecord(key, async () => ({
            kind: 'api-key',
            env,
          }));
        }
      } catch (error) {
        throw new ReleaseError(
          'CREDENTIAL_DELETE_FAILED',
          `凭据清理失败：${error?.message || String(error)}`,
        );
      }
    }
  }

  async function loginClient(client, credentials) {
    if (!client.baseUrl) {
      throw new ReleaseError(
        'MISSING_BASE_URL',
        '未配置 Watchdog 地址。请先在「设置 → Watchdog」填写服务地址。',
      );
    }
    if (!credentials.username || !credentials.password) {
      throw new ReleaseError(
        'MISSING_CREDENTIALS',
        '未配置 Watchdog 登录凭据。请先在「设置 → Watchdog」登录，或设置 RELEASE_USERNAME / RELEASE_PASSWORD 环境变量。',
      );
    }
    return client.login(credentials);
  }

  async function ensureLoggedIn(client) {
    if (!client.loggedIn) {
      await loginClient(client, await resolveCredentials({}));
    }
  }

  const disposers = [];

  registerTool(
    ctx,
    {
      name: 'release_login',
      description:
        '登录 Watchdog 发版系统，校验账号密码并在当前 DSH 进程中保留会话。首次使用时传入 username 和 password；后续可省略，从已保存凭据或环境变量读取。只读操作，不会触发发版。',
      parameters: {
        baseUrl: {
          type: 'string',
          description: 'Watchdog 地址；留空使用设置页保存的地址或插件配置。',
        },
        username: {
          type: 'string',
          description: 'Watchdog 登录账号。',
        },
        password: {
          type: 'string',
          description: 'Watchdog 登录密码；仅首次配置时传入，建议改用环境变量 RELEASE_PASSWORD。',
        },
        remember: {
          type: 'boolean',
          description: '是否把账号密码保存到 DSH 凭据存储，默认 true。',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            baseUrl: { type: 'string' },
            username: { type: 'string' },
            loggedIn: { type: 'boolean' },
            cookieCount: { type: 'number' },
            credentialSaved: { type: 'boolean' },
            loggedInAt: { type: 'string' },
          },
        },
        render: (_args, value) =>
          textRender(
            `已登录 Watchdog ${value.baseUrl}（账号 ${value.username}，Cookie ${value.cookieCount} 个）`,
          )(),
      },
      execute: async (args = {}, exec) => {
        if (exec?.signal?.aborted) throw new ReleaseError('ABORTED', '操作已取消');
        const client = await getConfiguredClient(args.baseUrl);
        const credentials = await resolveCredentials(args);
        const previous = client.exportSession();
        let result;
        try {
          result = await loginClient(client, credentials);
        } catch (error) {
          client.importSession(previous);
          throw error;
        }
        const shouldRemember = args.remember !== false && Boolean(args.password);
        const credentialSaved = shouldRemember
          ? await saveCredentials({
              baseUrl: client.baseUrl,
              username: credentials.username,
              password: credentials.password,
            })
          : false;
        return { ok: true, ...result, credentialSaved };
      },
    },
    disposers,
  );

  registerTool(
    ctx,
    {
      name: 'release_list',
      description:
        '查询 Watchdog 发版系统的应用部署配置列表（只读）。调用前会自动登录；返回应用环境、命名空间、应用编号、正式版本等字段。',
      parameters: {
        query: {
          type: 'string',
          required: true,
          description: '应用关键字，例如 your-app。',
        },
        baseUrl: {
          type: 'string',
          description: 'Watchdog 地址；留空使用设置页保存的地址或插件配置。',
        },
        limit: {
          type: 'integer',
          description: '最多返回多少行，默认 50，最大 200。',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            baseUrl: { type: 'string' },
            username: { type: 'string' },
            query: { type: 'string' },
            total: { type: 'number' },
            count: { type: 'number' },
            rows: { type: 'array', items: ROW_SCHEMA },
            fetchedAt: { type: 'string' },
          },
        },
        render: (_args, value) => textRender(renderRows(value))(),
      },
      execute: async (args = {}, exec) => {
        if (exec?.signal?.aborted) throw new ReleaseError('ABORTED', '操作已取消');
        const keyword = String(args.query || '').trim();
        if (!keyword) {
          throw new ReleaseError('MISSING_QUERY', '请提供应用关键字，例如 your-app');
        }
        const client = await getConfiguredClient(args.baseUrl);
        const limit = Number(args.limit) > 0 ? Number(args.limit) : 50;

        if (!client.loggedIn) {
          await loginClient(client, await resolveCredentials({}));
        }

        let result;
        try {
          result = await client.list(keyword, { limit });
        } catch (error) {
          if (error instanceof ReleaseError && error.code === 'LOGIN_REQUIRED') {
            await loginClient(client, await resolveCredentials({}));
            result = await client.list(keyword, { limit });
          } else {
            throw error;
          }
        }

        return {
          ok: true,
          baseUrl: client.baseUrl,
          username: client.username,
          query: keyword,
          total: result.total,
          count: result.rows.length,
          rows: result.rows,
          fetchedAt: new Date().toISOString(),
        };
      },
    },
    disposers,
  );

  registerTool(
    ctx,
    {
      name: 'release_preview',
      description:
        '预览 Watchdog 快速发版：按应用关键字和目标 ID 查询对应行，校验目标版本并生成一次性预览令牌。只读，不会提交发版。',
      parameters: {
        query: {
          type: 'string',
          required: true,
          description: '应用关键字，例如 css-web。',
        },
        id: {
          type: 'integer',
          required: true,
          description: '勾选的镜像序号，即 release_list 返回的 ID，对应 _selected_action。',
        },
        newVersion: {
          type: 'string',
          required: true,
          description: '新版本序号，对应 new_version_no，例如流水线构建号。',
        },
        deployType: {
          type: 'string',
          enum: ['normal', 'gray'],
          description: '发版模式：normal 为正常发版（默认），gray 为灰度发版。',
        },
        baseUrl: {
          type: 'string',
          description: 'Watchdog 地址；留空使用设置页保存的地址或插件配置。',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            previewToken: { type: 'string' },
            id: { type: 'number' },
            env: { type: 'string' },
            namespace: { type: 'string' },
            appNo: { type: 'string' },
            version: { type: 'string' },
            newVersion: { type: 'string' },
            deployType: { type: 'string' },
            expiresAt: { type: 'string' },
          },
        },
        render: (_args, value) =>
          textRender(
            [
              `发版预览：${value.env} / ${value.appNo}（ID ${value.id}）`,
              `当前正式版本：${value.version || '—'}`,
              `目标版本：${value.newVersion}`,
              `发版模式：${value.deployType}`,
              `预览令牌：${value.previewToken}`,
              `有效期至：${value.expiresAt}`,
              '',
              '确认无误后调用 release_deploy，传入 previewToken 和 confirm: true 才会执行发版。',
            ].join('\n'),
          )(),
      },
      execute: async (args = {}, exec) => {
        if (exec?.signal?.aborted) throw new ReleaseError('ABORTED', '操作已取消');
        const query = String(args.query || '').trim();
        if (!query) {
          throw new ReleaseError('MISSING_QUERY', '请提供应用关键字，例如 css-web');
        }
        const id = Number(args.id);
        if (!Number.isInteger(id) || id <= 0) {
          throw new ReleaseError('INVALID_ACTION_ID', '请提供正确的目标 ID');
        }
        const newVersion = String(args.newVersion || '').trim();
        if (!newVersion) {
          throw new ReleaseError('MISSING_VERSION', '请提供目标版本号');
        }
        const deployType = String(args.deployType || 'normal').trim() || 'normal';
        if (!['normal', 'gray'].includes(deployType)) {
          throw new ReleaseError(
            'INVALID_DEPLOY_TYPE',
            '发版模式仅支持 normal（正常发版）或 gray（灰度发版）',
          );
        }
        const client = await getConfiguredClient(args.baseUrl);
        await ensureLoggedIn(client);
        let preview;
        try {
          preview = await client.previewDeploy(query, { id, newVersion });
        } catch (error) {
          if (error instanceof ReleaseError && error.code === 'LOGIN_REQUIRED') {
            await loginClient(client, await resolveCredentials({}));
            preview = await client.previewDeploy(query, { id, newVersion });
          } else {
            throw error;
          }
        }
        const previewToken = randomBytes(16).toString('hex');
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        previews.set(previewToken, {
          baseUrl: client.baseUrl,
          query,
          id,
          newVersion,
          deployType,
          expiresAt,
        });
        return {
          ok: true,
          previewToken,
          id,
          env: preview.row.env,
          namespace: preview.row.namespace,
          appNo: preview.row.appNo,
          version: preview.row.version,
          newVersion,
          deployType,
          expiresAt,
        };
      },
    },
    disposers,
  );

  registerTool(
    ctx,
    {
      name: 'release_deploy',
      description:
        '执行 Watchdog 快速发版（quick_deploy）。必须先用 release_preview 生成 previewToken，并在用户确认后显式传 confirm: true；会提交不可逆的发版请求。',
      parameters: {
        previewToken: {
          type: 'string',
          required: true,
          description: 'release_preview 返回的一次性预览令牌。',
        },
        confirm: {
          type: 'boolean',
          required: true,
          description: '必须显式传 true，表示用户已确认目标环境和版本。',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            ok: { type: 'boolean' },
            id: { type: 'number' },
            env: { type: 'string' },
            namespace: { type: 'string' },
            appNo: { type: 'string' },
            newVersion: { type: 'string' },
            deployType: { type: 'string' },
            httpStatus: { type: 'number' },
            finalUrl: { type: 'string' },
            message: { type: 'string' },
          },
        },
        render: (_args, value) =>
          textRender(
            `已提交发版：${value.env} / ${value.appNo}（ID ${value.id}）→ ${value.newVersion}；HTTP ${value.httpStatus}；${value.message}`,
          )(),
      },
      execute: async (args = {}, exec) => {
        if (exec?.signal?.aborted) throw new ReleaseError('ABORTED', '操作已取消');
        if (args.confirm !== true) {
          throw new ReleaseError('CONFIRM_REQUIRED', '必须显式传入 confirm: true 才会执行发版');
        }
        const previewToken = String(args.previewToken || '').trim();
        const preview = previews.get(previewToken);
        if (!preview) {
          throw new ReleaseError(
            'PREVIEW_REQUIRED',
            '发版前必须调用 release_preview 生成预览，并使用其返回的 previewToken',
          );
        }
        if (Date.now() > new Date(preview.expiresAt).getTime()) {
          previews.delete(previewToken);
          throw new ReleaseError('PREVIEW_EXPIRED', '发版预览已过期，请重新调用 release_preview');
        }
        const client = await getConfiguredClient(preview.baseUrl);
        await ensureLoggedIn(client);
        let result;
        try {
          result = await client.deploy({
            query: preview.query,
            id: preview.id,
            newVersion: preview.newVersion,
            deployType: preview.deployType,
          });
        } catch (error) {
          if (error instanceof ReleaseError && error.code === 'LOGIN_REQUIRED') {
            await loginClient(client, await resolveCredentials({}));
            result = await client.deploy({
              query: preview.query,
              id: preview.id,
              newVersion: preview.newVersion,
              deployType: preview.deployType,
            });
          } else {
            throw error;
          }
        }
        previews.delete(previewToken);
        return { ok: true, ...result };
      },
    },
    disposers,
  );

  registerTool(
    ctx,
    {
      name: 'release_status',
      description:
        '查看 Watchdog 登录状态与凭据配置情况，不返回密码。不会发起网络请求；已保存凭据时，下一次查询会自动登录。',
      parameters: {
        baseUrl: {
          type: 'string',
          description: 'Watchdog 地址；留空使用设置页保存的地址或插件配置。',
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            baseUrl: { type: 'string' },
            loggedIn: { type: 'boolean' },
            username: { type: 'string' },
            cookieCount: { type: 'number' },
            credentialConfigured: { type: 'boolean' },
          },
        },
        render: (_args, value) =>
          textRender(
            `${value.loggedIn ? '已登录' : '未登录'}：${value.baseUrl || '未配置服务地址'}${value.username ? `（账号 ${value.username}）` : ''}；凭据${value.credentialConfigured ? '已配置' : '未配置'}${!value.loggedIn && value.credentialConfigured ? '，下次查询会自动登录' : ''}。`,
          )(),
      },
      execute: async (args = {}) => {
        const client = await getConfiguredClient(args.baseUrl);
        const stored = await readStoredCredentials();
        return {
          baseUrl: client.baseUrl,
          loggedIn: client.loggedIn,
          username: client.username || stored.username || defaultUsername || '',
          cookieCount: client.cookieCount,
          credentialConfigured: Boolean(
            stored.username && stored.password
          ) || Boolean(process.env.RELEASE_USERNAME && process.env.RELEASE_PASSWORD),
        };
      },
    },
    disposers,
  );

  disposers.push(
    registerSettingsApi(ctx, {
      getClient,
      defaultBaseUrl,
      defaultUsername,
      readStoredCredentials,
      saveCredentials,
      clearStoredCredentials,
    }),
  );

  return () => {
    for (const dispose of disposers) {
      try {
        dispose();
      } catch {
        // 卸载时忽略单个工具的清理失败。
      }
    }
  };
}
