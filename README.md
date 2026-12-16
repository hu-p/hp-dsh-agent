# lesoon-dsh-agent

Lesoon DeepSeek Harness 插件集合。

## 插件

- `dsh-watchdog`：Watchdog 发版系统登录、部署配置查询与快速发版。
- `dsh-knowledge-base`：把每天的 DeepSeek Harness 对话汇总为知识候选，经用户逐条审批后写入 GitHub 知识库；支持相似知识合并、知识条目 Markdown 编辑与删除、用户画像和知识库检索。

## 安装单个插件

### dsh-watchdog

```bash
dsh plugin --profile desktop add "github:hu-p/lesoon-dsh-agent#dsh-watchdog-v0.2.0&path:/packages/dsh-watchdog"
```

### dsh-knowledge-base

插件位于 `packages/dsh-knowledge-base/`。本地源码安装：

```bash
dsh plugin --profile desktop add /Users/hupeng/CodeFiles/deepseek/dsh-agent-plugin/lesoon-dsh-agent/packages/dsh-knowledge-base
```

也可以使用仓库地址：`github:hu-p/lesoon-dsh-agent#main&path:/packages/dsh-knowledge-base`。

安装后打开「插件 → 知识库」，首次使用先在「设置」中配置 GitHub 仓库和 Token。
