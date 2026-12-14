window.__ModuleLoader__.load({
  id: '@local/dsh-django-release',
  factory(require) {
    const React = require('react');
    const { createElement: h, useCallback, useEffect, useState } = React;
    const API_BASE = '/django-release/api';

    const CSS = `
.dr-page{display:flex;flex-direction:column;gap:16px;max-width:760px;padding:4px 0 28px;color:var(--dsw-alias-label-primary,#1f2329);font-size:14px}
.dr-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px}
.dr-title{font-size:18px;font-weight:600;line-height:1.45}
.dr-desc{max-width:560px;margin-top:5px;color:var(--dsw-alias-label-secondary,#646a73);font-size:13px;line-height:1.7}
.dr-badge{flex:none;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;line-height:1.5;white-space:nowrap}
.dr-badge::before{content:'';width:7px;height:7px;border-radius:50%;background:currentColor}
.dr-badge-ok{color:var(--dsw-alias-state-success-primary,#1f9d55);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#1f9d55) 11%,transparent)}
.dr-badge-off{color:var(--dsw-alias-label-secondary,#646a73);background:var(--dsw-alias-interactive-bg-hover,rgba(31,35,41,.06))}
.dr-card{border:1px solid var(--dsw-alias-settings-card-stroke,rgba(31,35,41,.12));border-radius:12px;background:var(--dsw-alias-bg-elevated,#fff);padding:20px}
.dr-card-title{margin-bottom:16px;font-size:14px;font-weight:600}
.dr-field{display:flex;flex-direction:column;gap:7px;margin-bottom:14px}
.dr-field-label{font-size:13px;color:var(--dsw-alias-label-secondary,#646a73)}
.dr-input{box-sizing:border-box;width:100%;height:36px;padding:0 10px;border:1px solid var(--dsw-alias-line-border,rgba(31,35,41,.18));border-radius:8px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font-size:14px;outline:none}
.dr-input:focus{border-color:var(--dsw-alias-state-business-primary,#1677ff);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary,#1677ff) 16%,transparent)}
.dr-hint{margin-top:-6px;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:12px;line-height:1.6}
.dr-actions{display:flex;align-items:center;gap:10px;margin-top:18px}
.dr-btn{height:34px;padding:0 16px;border:1px solid var(--dsw-alias-line-border,rgba(31,35,41,.18));border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font-size:13px;cursor:pointer}
.dr-btn:hover{border-color:var(--dsw-alias-state-business-primary,#1677ff);color:var(--dsw-alias-state-business-primary,#1677ff)}
.dr-btn:disabled{opacity:.5;cursor:default}
.dr-btn-primary{border-color:var(--dsw-alias-state-business-primary,#1677ff);background:var(--dsw-alias-state-business-primary,#1677ff);color:#fff}
.dr-btn-primary:hover{background:var(--dsw-alias-state-business-primary-hover,#4096ff);border-color:var(--dsw-alias-state-business-primary-hover,#4096ff);color:#fff}
.dr-alert{padding:10px 12px;border-radius:8px;font-size:13px;line-height:1.6}
.dr-alert-error{color:var(--dsw-alias-state-error-primary,#d4380d);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d4380d) 9%,transparent)}
.dr-alert-ok{color:var(--dsw-alias-state-success-primary,#1f9d55);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#1f9d55) 9%,transparent)}
.dr-rows{display:flex;flex-direction:column;gap:0}
.dr-row{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;padding:10px 0;border-bottom:1px solid var(--dsw-alias-line-border,rgba(31,35,41,.08))}
.dr-row:last-child{border-bottom:none}
.dr-label{flex:none;color:var(--dsw-alias-label-secondary,#646a73);font-size:13px}
.dr-value{max-width:460px;text-align:right;word-break:break-all;font-size:13px}
.dr-value-muted{color:var(--dsw-alias-label-tertiary,#8a9099)}
.dr-link{align-self:flex-start;margin-top:14px;padding:0;border:0;background:none;color:var(--dsw-alias-state-business-primary,#1677ff);font-size:12px;cursor:pointer}
.dr-link:disabled{opacity:.5;cursor:default}
`;

    function ensureStyles() {
      if (document.getElementById('django-release-settings-style')) return;
      const style = document.createElement('style');
      style.id = 'django-release-settings-style';
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    async function callApi(action, payload) {
      let response;
      try {
        response = await fetch(`${API_BASE}/${action}`, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'content-type': 'application/json',
            'x-django-release-request': '1',
          },
          body: JSON.stringify(payload || {}),
        });
      } catch (error) {
        throw new Error(`无法连接设置接口：${error?.message || String(error)}`);
      }
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error(`设置接口返回异常（HTTP ${response.status}）`);
      }
      if (!response.ok || !data || data.ok !== true) {
        throw new Error(
          data && data.error && data.error.message
            ? data.error.message
            : `请求失败（HTTP ${response.status}）`,
        );
      }
      return data;
    }

    function formatTime(value) {
      if (!value) return '—';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return '—';
      return date.toLocaleString('zh-CN', { hour12: false });
    }

    function SettingsSection() {
      const [status, setStatus] = useState(null);
      const [baseUrl, setBaseUrl] = useState('');
      const [username, setUsername] = useState('');
      const [password, setPassword] = useState('');
      const [busy, setBusy] = useState('');
      const [error, setError] = useState('');
      const [notice, setNotice] = useState('');

      const refresh = useCallback(async (initial) => {
        try {
          const data = await callApi('status');
          setStatus(data.status);
          if (initial || data.status.baseUrl) {
            setBaseUrl(data.status.baseUrl || '');
          }
          if (initial) {
            setUsername(data.status.username || data.status.credentialUsername || '');
          }
        } catch (cause) {
          setError(cause?.message || String(cause));
        }
      }, []);

      useEffect(() => {
        void refresh(true);
      }, [refresh]);

      const handleLogin = async () => {
        setError('');
        setNotice('');
        if (!baseUrl.trim()) {
          setError('请输入 Watchdog 地址');
          return;
        }
        if (!username.trim()) {
          setError('请输入 Watchdog 账号');
          return;
        }
        if (!password && !(status && status.credentialConfigured)) {
          setError('请输入 Watchdog 密码');
          return;
        }
        setBusy('login');
        try {
          const data = await callApi('login', {
            baseUrl: baseUrl.trim(),
            username: username.trim(),
            password,
            remember: true,
          });
          setStatus(data.status);
          setPassword('');
          setNotice(data.message || '登录成功');
        } catch (cause) {
          setError(cause?.message || String(cause));
          await refresh(false);
        } finally {
          setBusy('');
        }
      };

      const handleLogout = async () => {
        setError('');
        setNotice('');
        setBusy('logout');
        try {
          const data = await callApi('logout', { baseUrl: baseUrl.trim() });
          setStatus(data.status);
          setPassword('');
          setNotice(data.message || '已退出登录');
        } catch (cause) {
          setError(cause?.message || String(cause));
        } finally {
          setBusy('');
        }
      };

      const handleForget = async () => {
        setError('');
        setNotice('');
        setBusy('forget');
        try {
          const data = await callApi('forget', { baseUrl: baseUrl.trim() });
          setStatus(data.status);
          setPassword('');
          setNotice(data.message || '已清除保存的密码');
        } catch (cause) {
          setError(cause?.message || String(cause));
        } finally {
          setBusy('');
        }
      };

      const loggedIn = Boolean(status && status.loggedIn);
      const credentialConfigured = Boolean(status && status.credentialConfigured);
      const statusText =
        status === null
          ? '读取中'
          : loggedIn
            ? '已登录'
            : credentialConfigured
              ? '待自动登录'
              : '未登录';
      const canSubmit =
        Boolean(baseUrl.trim()) &&
        Boolean(username.trim()) &&
        (Boolean(password) || credentialConfigured) &&
        !busy;

      const row = (label, value, muted) =>
        h(
          'div',
          { className: 'dr-row', key: label },
          h('span', { className: 'dr-label' }, label),
          h(
            'span',
            { className: muted ? 'dr-value dr-value-muted' : 'dr-value' },
            value,
          ),
        );

      return h(
        'div',
        { className: 'dr-page' },
        h(
          'div',
          { className: 'dr-head' },
          h(
            'div',
            null,
            h('div', { className: 'dr-title' }, 'Watchdog'),
            h(
              'div',
              { className: 'dr-desc' },
              '配置 Watchdog 发版系统地址与账号。账号密码只保存在本机 DSH 凭据存储，页面不会读取已保存的密码；登录后可查询应用部署配置与发版列表，预览确认后可由 agent 发起快速发版。已保存凭据时，重启后会在下一次查询/预览/发版时自动登录。',
            ),
          ),
          h(
            'span',
            {
              className: loggedIn ? 'dr-badge dr-badge-ok' : 'dr-badge dr-badge-off',
            },
            statusText,
          ),
        ),
        error
          ? h('div', { className: 'dr-alert dr-alert-error', role: 'alert' }, error)
          : null,
        notice ? h('div', { className: 'dr-alert dr-alert-ok' }, notice) : null,
        h(
          'div',
          { className: 'dr-card' },
          h('div', { className: 'dr-card-title' }, '登录配置'),
          h(
            'label',
            { className: 'dr-field' },
            h('span', { className: 'dr-field-label' }, '服务地址'),
            h('input', {
              className: 'dr-input',
              type: 'url',
              value: baseUrl,
              autoComplete: 'url',
              placeholder: '请输入 Watchdog 地址，例如 http://your-watchdog:8008',
              onChange: (event) => setBaseUrl(event.target.value),
            }),
            h(
              'div',
              { className: 'dr-hint' },
              '请填写 Watchdog 服务的完整地址，不要带 /admin 路径。',
            ),
          ),
          h(
            'label',
            { className: 'dr-field' },
            h('span', { className: 'dr-field-label' }, '账号'),
            h('input', {
              className: 'dr-input',
              type: 'text',
              value: username,
              autoComplete: 'username',
              placeholder: '请输入 Watchdog 账号',
              onChange: (event) => setUsername(event.target.value),
            }),
          ),
          h(
            'label',
            { className: 'dr-field' },
            h('span', { className: 'dr-field-label' }, '密码'),
            h('input', {
              className: 'dr-input',
              type: 'password',
              value: password,
              autoComplete: 'current-password',
              placeholder: credentialConfigured
                ? '已保存密码，留空则沿用'
                : '请输入 Watchdog 密码',
              onChange: (event) => setPassword(event.target.value),
            }),
          ),
          h(
            'div',
            { className: 'dr-hint' },
            '账号密码通过本机 DSH 凭据存储保存，仅用于登录 ' +
              (baseUrl.trim() || '尚未配置的服务地址') +
              '。',
          ),
          h(
            'div',
            { className: 'dr-actions' },
            h(
              'button',
              {
                className: 'dr-btn dr-btn-primary',
                type: 'button',
                disabled: !canSubmit,
                onClick: handleLogin,
              },
              busy === 'login' ? '登录中…' : loggedIn ? '重新登录' : '登录',
            ),
            loggedIn
              ? h(
                  'button',
                  {
                    className: 'dr-btn',
                    type: 'button',
                    disabled: Boolean(busy),
                    onClick: handleLogout,
                  },
                  busy === 'logout' ? '退出中…' : '退出登录',
                )
              : null,
          ),
        ),
        h(
          'div',
          { className: 'dr-card' },
          h('div', { className: 'dr-card-title' }, '登录状态'),
          h(
            'div',
            { className: 'dr-rows' },
            row(
              '状态',
              loggedIn
                ? '已登录'
                : credentialConfigured
                  ? '未登录（已保存凭据，操作时自动登录）'
                  : '未登录',
              !loggedIn,
            ),
            row(
              '账号',
              (status && (status.username || status.credentialUsername)) || '未配置',
              !(status && (status.username || status.credentialUsername)),
            ),
            row('服务地址', (status && status.baseUrl) || '—'),
            row('最近登录', formatTime(status && status.lastLoginAt)),
            row(
              '保存的凭据',
              credentialConfigured ? '已保存' : '未保存',
              !credentialConfigured,
            ),
            row(
              '当前会话',
              status && status.cookieCount
                ? `${status.cookieCount} 个 Cookie`
                : '无',
              !(status && status.cookieCount),
            ),
            status && status.checkError
              ? row('会话检查', `失败：${status.checkError}`, true)
              : null,
          ),
          credentialConfigured
            ? h(
                'button',
                {
                  className: 'dr-link',
                  type: 'button',
                  disabled: Boolean(busy),
                  onClick: handleForget,
                },
                busy === 'forget' ? '清理中…' : '清除已保存的密码',
              )
            : null,
        ),
      );
    }

    ensureStyles();

    return {
      name: 'django-release-client',
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            {
              name: 'settings.section',
              id: 'django-release',
              order: 25,
              label: () => 'Watchdog',
            },
            SettingsSection,
          ),
        );
      },
    };
  },
});
