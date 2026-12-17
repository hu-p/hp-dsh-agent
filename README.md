# hp-dsh-agent

hp DeepSeek Harness 插件集合。

## 插件

- `dsh-watchdog`：Watchdog 发版系统登录、部署配置查询与快速发版。
- `dsh-knowledge-base`：把每天的 DeepSeek Harness 对话汇总为知识候选，经用户逐条审批后写入 GitHub 知识库；支持相似知识合并、知识条目 Markdown 编辑与删除、用户画像和知识库检索。

## 安装单个插件（npm）

### dsh-watchdog

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-watchdog-plugin
```

### dsh-knowledge-base

```bash
dsh plugin --profile desktop add @sanqianyu/dsh-knowledge-base
```

把 `desktop` 换成目标设备实际使用的 profile。也可以从 GitHub 源码安装：

```bash
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-watchdog-v0.2.2&path:/packages/dsh-watchdog"
dsh plugin --profile desktop add "github:hu-p/hp-dsh-agent#dsh-knowledge-base-v0.1.4&path:/packages/dsh-knowledge-base"
```

安装后打开「插件 → 知识库」，首次使用先在「设置」中配置 GitHub 仓库和 Token。
