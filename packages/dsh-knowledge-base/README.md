# 知识库插件（GitHub / 本地目录）

把每天的 DeepSeek Harness 对话整理成知识候选，经用户逐条审批后再写入知识库。存储位置二选一：**GitHub 仓库**（带 Git commit 历史）或**本地目录**（直接读写 Markdown 文件）。不包含 Gitee。

## 文档

- [产品设计文档](./docs/产品设计文档.md)
- [产品需求分析 v0.1](./docs/产品需求分析-v0.1.md)

## 功能

- 读取本地日期当天完整的日常会话上下文（用户消息、助手回答、工具调用与结果，按 turn 重组），交给 DSH 配置的 LLM 生成候选条目与对话概览。
- 候选按 `personal` / `procedure` / `wiki` / `unclassified` 分类，并逐条保留可回查的会话与消息来源。
- 汇总时读取知识库索引并预先标记相似条目；审批时复用该标记生成「只增不改」的合并建议和差异，确认后更新原条目。被删除的已写入条目会失效，重新汇总时按当前知识库重新判定。
- 写入 GitHub 时使用单候选单 commit，并通过文件 SHA 防止覆盖别人刚提交的内容。
- 也支持绑定本机目录存储：Markdown 文件直接读写，文件 SHA 使用内容 SHA-256，写入先写临时文件再原子替换；修改或删除前用读取时的 `base_sha` 做乐观锁，文件被外部修改时提示冲突而不是覆盖。
- 「知识库」页可以打开已写入条目的完整正文、Sources 和修改历史；编辑支持 Markdown 工具栏和预览，也可以确认后删除条目。保存或删除都会生成一条 commit，并用读取时的 `base_sha` 防止覆盖外部修改。
- v0.3.0 增加 `knowledge_search` 只读检索工具与知识库页搜索；知识条目是独立、自包含的知识点，不依赖原会话链接。支持标签、分类修改、归档恢复、拒绝原因与审批反馈指标。
- v0.4.0 增加知识条目「相关条目」、知识库体检，以及知识库页的「新建条目」入口（Markdown 编辑）。相关推荐仅基于本地索引的共享关键词评分（只读），体检展示总数、分类分布、缺摘要/缺标签/长期未更新数量和热门标签。
- v0.5.0 增加「用户画像」：记录并让用户维护组件使用偏好、业务逻辑与不总结边界，汇总时自动注入用户确认的长期画像。
- v0.6.0 修复「候选审批」的筛选与详情脱节：默认筛选「待处理」且无候选时右侧显示空态，不再残留之前查看过的已拒绝候选；切换筛选会选中当前筛选的第一条并显示「当前 1/N」，每个筛选项显示数量。
- v0.7.0 「用户画像」改为可编辑的 Markdown 文档（20,000 字以内），支持查看历史版本并恢复；候选详情可「沉淀为长期画像」，先生成待确认草稿，再由用户在画像页确认或拒绝。汇总时以画像文档作为跨天记忆注入。候选审批页的候选列表和详情卡片改为各自滚动，页面本身不再共用一条滚动条。
- v0.8.0 所有标签页改为独立卡片滚动：页面头部和标签栏固定，每个标签内容在自身的 `kb-tab-pane` 卡片内超出滚动；画像称谓统一为「用户画像」。
- v0.1.5 知识库存储新增本地目录：可在「设置」中切换 GitHub 仓库或本地目录；本地目录直接读写 Markdown 文件，使用内容 SHA-256 做修改与删除的乐观锁，写入采用临时文件原子替换。
- v0.1.4 优化插件标签页和窄窗口下的头部自适应：标题与说明保留可读宽度，右侧仓库、浏览器打开和日期工具组在空间不足时自动换行；知识条目详情字段和 Sources 标题改为中文。
- v0.1.3 修复「插件 → 知识库」标签页高度塌陷：知识库根页面在自动高度的标签容器中只显示头部、主体被裁切；调整三个布局节点的 flex-basis 为 auto，使插件标签页自然撑开，同时保留左侧菜单入口的定高滚动行为。
- v0.1.2 支持在浏览器中打开独立页面：在 DSH 知识库页头部点击「在浏览器中打开」，会在系统默认浏览器的新标签页打开完整页面；页面由 DSH Web 服务的 `/dsh-knowledge-base-web/` 提供，数据仍通过 `/dsh-knowledge-base/api` 读写。
- v0.1.1 统一工具参数为标准 JSON Schema：补全状态、分类与画像类型枚举，数量参数使用整数类型，并完善条件必填说明，提升不同模型客户端的兼容性。
- 所有候选状态流转和写入结果可追溯：候选、批次、修订快照和操作记录都保存在本机插件数据中。

## 安装

从 npm 安装（推荐）：

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-knowledge-base
```

也可以从 GitHub 源码安装。插件位于 `hp-dsh-agent` 仓库的 `packages/dsh-knowledge-base/` 目录，按插件单独打标签 `dsh-knowledge-base-v0.1.6`：

```bash
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-knowledge-base-v0.1.6&path:/packages/dsh-knowledge-base"
```

把 `desktop` 换成目标设备实际使用的 profile；也可以在 DSH 的「插件 → 添加插件」中填写同一地址。

插件不声明 DSH 版本限制（已在 DSH 0.4.0-rc.1 验证）。安装后打开「插件 → 知识库」；页面通过 DSH Web 服务的 `/dsh-knowledge-base/api` 读取和修改插件数据。

## 首次使用

1. 在 DSH 的「插件 → 知识库 → 设置」选择存储位置：
   - **GitHub 仓库**：填写 Owner、仓库名、分支和可选的仓库内根目录；
   - **本地目录**：填写绝对路径（支持 `~` 开头，例如 `~/knowledge`）。目录不存在时保存时会自动创建，插件只读写其中的 `.md` 文件。
2. GitHub 需填写具有该仓库 Contents 写权限的 GitHub Personal Access Token；本地目录由插件校验读写权限。点击「测试连接并保存」。只读 Token 会被拒绝，Token 只保存到本机 DSH 凭据存储，不进入插件数据、日志或仓库。
3. 回到「今日汇总」，点击「生成今日汇总」。系统按当天完整上下文（用户提问、助手回答、工具调用与结果）汇总，模型输出会经过字段和来源引用校验。
4. 打开「候选审批」逐条处理：待审批候选可以「同意并写入知识库」、「编辑」、「忽略」或「拒绝」。
5. 相似内容会先进入「待确认合并」：查看目标文件、差异和合并理由，确认后才提交；合并建议必须保留旧文所有行（只增不改），否则会被拦截进入「有冲突」，这时可以「按新条目保存」或拒绝。
6. 「知识库」标签查看当前索引；「操作记录」查看审批、合并和写入历史；「设置」里可以调整时区、每日汇总时间、最大候选数和模型。

## 工具

- `knowledge_status`：查看连接、当天汇总状态、候选计数和最近批次。
- `knowledge_generate`：生成当天汇总与候选（须有已连接的知识库存储，GitHub 仓库或本地目录均可，并可用 LLM）。
- `knowledge_candidates`：按状态/日期列出候选、批次与详情。
- `knowledge_review`：查看一条候选的来源引用、相似条目与合并建议。
- `knowledge_apply`：对候选执行审批动作（`approve` / `reject` / `ignore`）。
- `knowledge_confirm_merge`：确认并执行已通过校验的合并建议。
- `knowledge_save_as_new`：将合并待确认或冲突的候选按新条目保存。
- `knowledge_edit_candidate`：编辑候选的标题、摘要、正文或分类；保存后回到待审批。
- `knowledge_retry_write`：对写入失败的候选重试写入。
- `knowledge_search`：检索知识条目本身（标题、摘要、正文、路径），只读，不依赖原会话。
- `knowledge_entry_get`：读取已写入知识条目的完整正文、frontmatter、Sources 与 blob sha。
- `knowledge_entry_save`：按 `base_sha` 乐观锁保存已写入条目的编辑，写入存储（GitHub commit 或本地文件）、EntryChange 和审计。
- `knowledge_entry_delete`：按 `base_sha` 乐观锁删除已写入知识条目（GitHub 删除 commit 或本地文件删除），并记 EntryChange 和审计。
- `knowledge_entry_changes`：查看已写入条目的修改历史（修改前后内容、sha 与 commit）。
- `knowledge_health`：查看知识库体检（总数、分类分布、热门标签、缺摘要/缺标签/长期未更新）。
- `developer_profile_list`：查看已确认的用户长期画像与分类计数。
- `developer_profile_save`：新增或编辑用户画像（组件使用偏好、业务逻辑、不总结边界）。
- `developer_profile_delete`：删除一条用户长期画像。
- `developer_profile_document_save` / `developer_profile_document_restore`：保存或恢复用户画像 Markdown 文档及历史版本。
- `developer_profile_draft_create` / `developer_profile_draft_confirm` / `developer_profile_draft_reject`：从候选或手动创建待确认画像草稿、确认草稿并转为正式画像、拒绝草稿。
- `knowledge_related`：查看一个知识条目的相关条目（本地索引共享关键词评分，只读）。
- `knowledge_create_entry`：手动新建知识条目（须经用户明确确认），写一条 commit、EntryChange 和审计。
- `knowledge_refresh_index`：刷新知识库（GitHub 仓库或本地目录）的 Markdown 知识索引。

这些工具和「知识库」页面调用同一套 Host 服务，不会因为绕过页面调用工具而跳过审批：工具同样只能先审批候选，再由服务执行相似性检测与写入。

## 设置与默认值

- 时区：默认使用设备时区，可在设置中填写 IANA 名称，例如 `Asia/Shanghai`。
- 每日汇总时间：默认 `22:30`，只作为 DSH 运行期间的定时检查时间，不会在 DSH 关闭时运行。
- 最大候选数：默认 20，范围 1–100。
- 模型：默认自动选择 DSH 当前可用的第一组 provider/model；也可以手动选择。
- 自动汇总：默认关闭。开启后仅在 DSH 进程运行期间检查时间，到点自动生成候选，仍需人工审批才会写入。

## 状态与数据

候选状态包括：待审批（`pending_review`）、待确认合并（`merge_pending`）、写入失败（`write_failed`）、有冲突（`conflict`）、已写入（`written`）、已合并（`merged`）、已拒绝（`rejected`）、已忽略（`ignored`）。

- 用户确认前不写入知识库；每次写入只提交一个候选对应的知识条目（合并时是一个目标文件）。
- 写入路径由分类目录和候选标题生成；目标文件名被占用时会追加 `-2`、`-3` 等数字后缀。
- GitHub 写入使用 Contents API 的创建/更新/删除接口，并带 `expectedSha` 防冲突；本地写入使用 `base_sha`（SHA-256）对比当前文件，先写临时文件再原子替换。目标文件在确认前变化时会转为「有冲突」，不会覆盖。
- 插件数据保存在 DSH 的 `storage` 中（单文件管理），不包含 GitHub Token；Token 保存在 DSH `credentials` 中。
- 操作记录页面展示最近 300 条审计；候选编辑、合并建议和写入时保留修订快照。

## 限制

- 存储位置支持 GitHub 仓库或本地目录（二选一，可在设置中切换）；不支持 Gitee、MR/PR 审查流、图片附件或多人真实角色权限。
- 读取当天对话的 `user/message`（仅 `source.kind === 'user'`）、`assistant/message`、`tool/call`、`tool/result`；不读取 system message 和 reasoning/thinking 原文。超出上下文预算的工具输出会截断并显示计数。
- 自动汇总依赖 DSH 进程存活；DSH 退出时不会补跑。
- 相似性检测先用关键词索引做召回，再由 LLM 判断；第一次写入前需要刷新知识库索引。
- 只支持单个已绑定的存储位置（一个 GitHub 仓库的分支/根目录，或一个本地目录）；切换连接会清空已有索引（不删除知识文件）。
- GitHub Token 需要对该仓库有 Contents 写权限；只读或 SSO 未授权的 Token 会被拒绝。
- 本地目录需要 DSH 进程有读写权限；不跟随符号链接，列出与索引最多读取 2000 个 `.md` 文件（超出会标记截断）。本地模式不会生成 Git commit，修改历史仍由插件自身的 EntryChange 记录。

## 更新记录

### 0.1.6

- 适配 DSH 0.4.0-rc.1：移除 `engines.dsh` 版本限制，避免新版 DSH 启动时被判定不兼容而跳过加载。
- 已按 DSH 0.4.0-rc.1 核对 LLM 流式响应、storage、credentials、webServer、slots、tools 等接口，无需调整业务逻辑。
