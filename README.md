# hp-dsh-agent

hp DeepSeek Harness 插件集合。

## 插件

- `dsh-watchdog`：Watchdog 发版系统登录、部署配置查询与快速发版。
- `dsh-knowledge-base`：把每天的 DeepSeek Harness 对话汇总为知识候选，经用户逐条审批后写入 GitHub 仓库或本地目录知识库；支持相似知识合并、知识条目 Markdown 编辑与删除、用户画像和知识库检索。
- `dsh-copy-library`：常用文案库；在会话输入框点「文案」或输入 `/` 选中后插入草稿，支持左侧栏集中管理、分类搜索、置顶、JSON 导入导出。
- `dsh-work-summary`：基于 DWS 整理过去 24 小时钉钉记录，生成日工作纪要（`总览.xlsx` / `总结.md` / `明细.md`）和历史累计事项看板。

## 安装单个插件（npm）

### dsh-watchdog

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-watchdog-plugin
```

### dsh-knowledge-base

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-knowledge-base
```

### dsh-copy-library

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-copy-library
```

### dsh-work-summary（本地源码包）

```bash
dsh plugin --profile desktop add ./packages/dsh-work-summary
```

把 `desktop` 换成目标设备实际使用的 profile。也可以从 GitHub 源码安装：

```bash
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-watchdog-v0.2.2&path:/packages/dsh-watchdog"
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-knowledge-base-v0.1.5&path:/packages/dsh-knowledge-base"
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-copy-library-v0.1.0&path:/packages/dsh-copy-library"
```

安装后打开「插件 → 知识库」，首次使用先在「设置」中选择 GitHub 仓库（需填写 Token）或本地目录。

文案库插件安装后，在任意会话的输入框点「文案」或输入 `/` 使用，左侧栏「文案库」管理；详细使用、导入导出格式和限制见 [`packages/dsh-copy-library/README.md`](packages/dsh-copy-library/README.md)。

工作纪要插件安装后，左侧栏「工作纪要」→「设置」中选择存储目录并保存，再在「事项看板」生成；详细说明见 [`packages/dsh-work-summary/README.md`](packages/dsh-work-summary/README.md)。

## 插件发布

所有 `packages/*` 插件的新建与更新统一遵循 [插件发布规范](docs/插件发布规范.md)：新建插件要提交 PR、创建新的 npm 包并推送 tag；更新插件要推送新版本 npm 包和 tag。发布前可运行 `node scripts/release-guide.mjs new|update <包目录>` 查看引导清单。
