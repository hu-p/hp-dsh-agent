# hp-dsh-agent 仓库约定

## 插件发布

本仓库所有 `packages/*` 插件的新建与更新，都以 `docs/插件发布规范.md` 为准，发布前必须执行 `node scripts/release-guide.mjs new|update <包目录>` 的引导清单。

- **新建插件**：从 `main` 新建 `ai-<需求中文名称>` 分支 → 提交 GitHub PR → 评审合并后创建新的 npm 包 → 推送 annotated tag。
- **更新插件**：提升 `package.json` 的 `version` → 提交 GitHub PR → 合并后推送新版本 npm 包 → 推送同版本 tag。
- 不得直接向 `main` 推送发布；不得跳过 PR、npm 发布或 tag 任一环节。
- npm token 等凭据只通过环境变量传递，禁止写入文件、提交记录或命令输出。
