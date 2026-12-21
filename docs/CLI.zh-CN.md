# PhyloRecViewer 命令行参考

**中文** | [English](./CLI.md)

> **适用版本：** v0.4.0
> **入口：** `npm run cli -- <command> [options]`
> **源码：** `scripts/cli.ts`

命令行工具是桌面版与网页版的离线无界面配套工具。它读取已保存的 `.rpvsession.json` 会话文件，在不打开窗口的情况下生成可复现的统计结果、一致性报告或导出文件；不会改写会话文件，也不发起网络请求。

## 环境要求与调用方式

请在仓库根目录、使用已安装的项目依赖运行：

```bash
npm ci
npm run cli -- --help
```

需要 Node.js 20+ 与 npm 9+；完整工具链见[贡献指南](../CONTRIBUTING.zh-CN.md#前置条件)。该命令通过 `tsx --tsconfig tsconfig.scripts.json scripts/cli.ts` 调用脚本。

## 命令

### `stats`——以 CSV 输出调和统计

```bash
npm run cli -- stats --session example.rpvsession.json
npm run cli -- stats --session example.rpvsession.json --out example-stats.csv
```

将调和统计 CSV 写入 `--out`；省略 `--out` 时写到标准输出。CSV 带有来源页眉（源文件、应用版本、生成时间），并使用稳定的英文列名，覆盖基因家族、转移矩阵、物种与节点统计。

### `check`——以 JSON 输出一致性检查

```bash
npm run cli -- check --session example.rpvsession.json
npm run cli -- check --session example.rpvsession.json --out example-checks.json
```

运行与界面「数据检查」面板相同的结构化一致性检查，并把解析警告汇总为 JSON 报告。报告包含输入名称、解析器 `warnings` 与 `issues`（代码、级别、数量、示例、节点 id）。

存在错误级问题或任何解析警告时退出码为 **1**，报告干净时为 **0**。标准错误会输出一行数量摘要；JSON 报告写入 `--out` 或标准输出。

### `export`——重建并导出当前文档

```bash
npm run cli -- export --session example.rpvsession.json --out example.svg
npm run cli -- export --session example.rpvsession.json --out example.html
npm run cli -- export --session example.rpvsession.json --out example.recphyloxml
npm run cli -- export --session example.rpvsession.json --out example.nhx
```

`--out` 为必填项，输出格式由文件扩展名决定（大小写不敏感）：

| 扩展名 | 输出 |
|---|---|
| `.svg` | 独立 SVG 图，附带 `<metadata>` 来源信息（应用版本、源文件、生成时间、布局选项） |
| `.html` | 可离线打开的自包含交互式 HTML 页面，支持平移与缩放 |
| `.recphyloxml` | 可重新读入的 recPhyloXML 导出文件 |
| `.nhx` | 使用本应用扩展事件方言的 NHX 导出文件 |

CLI 复用会话文件中保存的当前文档、视图选项与主题，**只导出当前文档**：不包含未激活的标签页，也不包含嵌套 / 对比画布。recPhyloXML 与 NHX 的完整字段覆盖及有损情形见[用户手册](./USER_MANUAL.zh-CN.md#92-数据)与[已知局限](./USER_MANUAL.zh-CN.md#18-已知局限)。

## 选项与退出码

| 选项 | 含义 |
|---|---|
| `--session <file>` | 要读取的会话文件；所有命令均必填 |
| `--out <file>` | 输出路径；`stats` 与 `check` 可省略，`export` 必填 |
| `--help` | 打印用法并退出 |

| 退出码 | 含义 |
|---:|---|
| `0` | 命令成功完成；对 `check` 而言，没有错误级问题或解析警告 |
| `1` | `check` 发现错误级问题或解析警告，或发生运行时错误 |
| `2` | 用法错误（未知命令 / 选项、缺少必填参数、不支持的导出扩展名） |

## 命令行工具不做什么

- 不能通过命令行导出 PNG（光栅化需要浏览器画布）或 PDF；请使用应用中的**导出**菜单。
- 不直接读取原始 `.recphyloxml` / `.nhx` 文件；请先在应用中打开文件并用**文件 → 会话另存为…**保存会话。
- 单次调用只处理一个会话文件。

## 相关文档

- [用户手册——导出](./USER_MANUAL.zh-CN.md#9-导出)
- [用户手册——已知局限](./USER_MANUAL.zh-CN.md#18-已知局限)
- [贡献指南——基准脚本](../CONTRIBUTING.zh-CN.md#基准脚本)
- [安全策略](../SECURITY.zh-CN.md)