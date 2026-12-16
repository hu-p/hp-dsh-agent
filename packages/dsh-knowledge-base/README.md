# 知识库插件（GitHub）

把每天的 DeepSeek Harness 对话整理成知识候选，经用户逐条审批后再写入 GitHub 仓库。第一版只支持 GitHub，不包含 Gitee。

## 功能

- 读取本地日期当天普通用户对话（`sessionQuery`），交给 DSH 配置的 LLM 生成候选条目。
- 候选按 `personal` / `procedure` / `wiki` / `unclassified` 分类，并逐条保留可回查的会话与消息来源。
- 审批前会读取知识库索引并检测相似内容；发现相似内容时给出「只增不改」的合并建议和差异，由用户确认后才写入。
- 写入 GitHub 时使用单候选单 commit，并通过文件 SHA 防止覆盖别人刚提交的内容。
- 所有候选状态流转和写入结果可追溯：候选、批次、修订快照和操作记录都保存在本机插件数据中。

## 安装

插件位于 `lesoon-dsh-agent` 仓库的 `packages/dsh-knowledge-base/` 目录。发布后可按插件单独打标签，例如 `dsh-knowledge-base-v0.1.0`：

```bash
dsh plugin --profile desktop add "github:hu-p/lesoon-dsh-agent#dsh-knowledge-base-v0.1.0&path:/packages/dsh-knowledge-base"
```

把 `desktop` 换成目标设备实际使用的 profile；也可以在 DSH 的「插件 → 添加插件」中填写同一地址。本机源码目录可以用：

```bash
dsh plugin --profile desktop add /Users/hupeng/CodeFiles/deepseek/dsh-agent-plugin/lesoon-dsh-agent/packages/dsh-knowledge-base
```

安装前确认目标设备的 DSH 版本满足 `^0.3.0-rc.1`。安装后打开「插件 → 知识库」；页面通过 DSH Web 服务的 `/dsh-knowledge-base/api` 读取和修改插件数据。

## 首次使用

1. 在 DSH 的「插件 → 知识库 → 设置」填写 GitHub Owner、仓库名、分支和可选的仓库内根目录。
2. 填写具有该仓库 Contents 写权限的 GitHub Personal Access Token，点击「测试连接并保存」。只读 Token 会被拒绝，Token 只保存到本机 DSH 凭据存储，不进入插件数据、日志或仓库。
3. 回到「今日汇总」，点击「生成今日汇总」。系统只读取当天普通用户消息，模型输出会经过字段和来源引用校验。
4. 打开「候选审批」逐条处理：待审批候选可以「同意并写入知识库」、「编辑」、「忽略」或「拒绝」。
5. 相似内容会先进入「待确认合并」：查看目标文件、差异和合并理由，确认后才提交；合并建议必须保留旧文所有行（只增不改），否则会被拦截进入「有冲突」，这时可以「按新条目保存」或拒绝。
6. 「知识库」标签查看当前索引；「操作记录」查看审批、合并和写入历史；「设置」里可以调整时区、每日汇总时间、最大候选数和模型。

## 工具

- `knowledge_status`：查看连接、当天汇总状态、候选计数和最近批次。
- `knowledge_generate`：生成当天汇总与候选（须有已连接仓库和可用 LLM）。
- `knowledge_candidates`：按状态/日期列出候选、批次与详情。
- `knowledge_review`：查看一条候选的来源引用、相似条目与合并建议。
- `knowledge_apply`：对候选执行审批动作（`approve` / `reject` / `ignore`）。
- `knowledge_confirm_merge`：确认并执行已通过校验的合并建议。
- `knowledge_save_as_new`：将合并待确认或冲突的候选按新条目保存。
- `knowledge_edit_candidate`：编辑候选的标题、摘要、正文或分类；保存后回到待审批。
- `knowledge_retry_write`：对写入失败的候选重试写入。
- `knowledge_refresh_index`：刷新 GitHub 仓库的 Markdown 知识索引。

这些工具和「知识库」页面调用同一套 Host 服务，不会因为绕过页面调用工具而跳过审批：工具同样只能先审批候选，再由服务执行相似性检测与写入。

## 设置与默认值

- 时区：默认使用设备时区，可在设置中填写 IANA 名称，例如 `Asia/Shanghai`。
- 每日汇总时间：默认 `22:30`，只作为 DSH 运行期间的定时检查时间，不会在 DSH 关闭时运行。
- 最大候选数：默认 20，范围 1–100。
- 模型：默认自动选择 DSH 当前可用的第一组 provider/model；也可以手动选择。
- 自动汇总：默认关闭。开启后仅在 DSH 进程运行期间检查时间，到点自动生成候选，仍需人工审批才会写入。

## 状态与数据

候选状态包括：待审批（`pending_review`）、待确认合并（`merge_pending`）、写入失败（`write_failed`）、有冲突（`conflict`）、已写入（`written`）、已合并（`merged`）、已拒绝（`rejected`）、已忽略（`ignored`）。

- 用户确认前不写入 GitHub；每次写入只提交一个候选对应的知识条目（合并时是一个目标文件）。
- 写入路径由分类目录和候选标题生成；目标文件名被占用时会追加 `-2`、`-3` 等数字后缀。
- 写入使用 GitHub Contents API 的创建/更新接口，并带 `expectedSha` 防冲突。目标文件在确认前变化时会转为「有冲突」，不会覆盖。
- 插件数据保存在 DSH 的 `storage` 中（单文件管理），不包含 GitHub Token；Token 保存在 DSH `credentials` 中。
- 操作记录页面展示最近 300 条审计；候选编辑、合并建议和写入时保留修订快照。

## 限制

- 第一版只支持 GitHub；不支持 Gitee、MR/PR 审查流、图片附件或多人真实角色权限。
- 只读取本地日期当天 `user/message` `source.kind === 'user'` 的普通用户消息，不读取工具结果、系统消息和其他来源。
- 自动汇总依赖 DSH 进程存活；DSH 退出时不会补跑。
- 相似性检测先用关键词索引做召回，再由 LLM 判断；第一次写入前需要刷新知识库索引。
- 只支持单个已绑定的仓库和一个分支/根目录；切换连接会清空已有索引（不删除仓库知识文件）。
- GitHub Token 需要对该仓库有 Contents 写权限；只读或 SSO 未授权的 Token 会被拒绝。
