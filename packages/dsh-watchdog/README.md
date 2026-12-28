# Watchdog 发版控制台

配置并登录 Watchdog 发版系统，查询应用部署配置与发版列表，并在预览确认后执行快速发版。

## 安装

从 npm 安装（推荐）：

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-watchdog-plugin
```

也可以从 GitHub 源码安装。本插件位于 `hp-dsh-agent` 仓库的 `packages/dsh-watchdog/` 目录，不占用仓库根目录。按插件单独打标签 `dsh-watchdog-v0.2.3`：

```bash
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-watchdog-v0.2.3&path:/packages/dsh-watchdog"
```

把 `desktop` 换成目标设备实际使用的 profile。也可以在 DSH 的「插件 → 添加插件」中填入同一地址。插件不声明 DSH 版本限制（已在 DSH 0.4.0-rc.1 验证）。

## 工具

- `release_login`：登录 Watchdog 发版系统，校验账号密码并在当前 DSH 进程中保留会话。
- `release_list`：按应用关键字查询部署配置列表，返回环境、命名空间、应用编号、正式版本等字段。
- `release_preview`：按应用关键字、勾选镜像序号和目标版本序号生成一次性发版预览，只读，不提交发版。
- `release_deploy`：凭预览令牌和 `confirm: true` 执行 `quick_deploy` 快速发版。
- `release_status`：查看当前登录状态与凭据配置情况，不返回密码；已保存凭据时会在下一次查询时自动登录。

## 设置页

在 DSH 的「设置 → Watchdog」中可以直接完成服务地址和登录配置：

- 填写 Watchdog 服务地址，例如 `http://your-watchdog:8008`，地址不要带 `/admin` 路径。
- 输入账号和密码，点击「登录」或「重新登录」。
- 页面会展示当前登录状态、账号、服务地址、最近登录时间、保存的凭据状态和当前会话 Cookie 数量。
- 「退出登录」只清理当前进程内的会话；「清除已保存的密码」会删除 DSH 凭据存储中的账号密码，但保留已配置的服务地址。
- 服务地址、账号和密码只保存在本机；密码只提交到本机 Host 设置接口，接口响应不会返回密码。

## 首次使用

1. 打开 DSH「设置 → Watchdog」，填写服务地址、账号和密码并登录。
2. 之后在对话中调用 `release_list`，例如 `query: "your-app"`。
3. 也可以不保存密码，改用环境变量 `RELEASE_USERNAME`、`RELEASE_PASSWORD`；或在调用 `release_login` 时设置 `remember: false`。

## 配置优先级

服务地址按以下顺序读取：

1. `release_login` / `release_list` 调用时传入的 `baseUrl`。
2. 设置页保存的服务地址。
3. 插件配置中的 `baseUrl`。
4. 环境变量 `RELEASE_BASE_URL`。

账号密码按以下顺序读取：

1. 工具调用时传入的 `username` / `password`。
2. 插件配置中的 `username`，以及 `RELEASE_USERNAME` / `RELEASE_PASSWORD` 环境变量。
3. 设置页保存的 DSH 凭据。

## 限制

- 仅支持标准 Django admin 登录页；如果 Watchdog 接入 SSO、验证码或二次验证，需要单独适配。
- 会话只保存在当前 DSH 进程内；已保存凭据时，DSH 重启后会在下一次查询、预览或发版时自动重建会话。
- 列表页解析依赖 Django admin 的 `#result_list` 表格结构；页面改版后需要更新解析逻辑。
- 发版必须经过 `release_preview` 生成预览，并在用户确认后由 `release_deploy` 显式传入 `confirm: true`；预览令牌 5 分钟内有效且只能用一次。
- `deploy_type` 支持 `normal`（正常发版，默认）和 `gray`（灰度发版）；`_selected_action` 是勾选的镜像序号，`new_version_no` 是新版本序号。
- 当前版本支持 `quick_deploy` 快速发版（含 `normal` / `gray` 两种 `deploy_type`），不支持滚动发布、复杂灰度策略、回滚、查询流水线状态或上传配置。
- 如果使用 HTTPS 且证书是内网自签名证书，Node 默认会拒绝连接，需要改用受信任证书或 HTTP 地址。

## 更新记录

### 0.2.3

- 适配 DSH 0.4.0-rc.1：移除 `engines.dsh` 版本限制，避免新版 DSH 启动时被判定不兼容而跳过加载。
- 已按 DSH 0.4.0-rc.1 核对 credentials、webServer、slots、tools 等接口，无需调整业务逻辑。
