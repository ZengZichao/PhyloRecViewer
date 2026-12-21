# PhyloRecViewer

**中文** | [English](./README.md) | [文档索引](./docs/README.zh-CN.md)

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.23053317.svg)](https://doi.org/10.5281/zenodo.23053317)
[![CI](https://github.com/ZengZichao/PhyloRecViewer/actions/workflows/ci.yml/badge.svg)](https://github.com/ZengZichao/PhyloRecViewer/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![ORCID](https://img.shields.io/badge/ORCID-0000--0001--6553--970X-a6ce39?logo=orcid&logoColor=white)](https://orcid.org/0000-0001-6553-970X)

美观、离线、交互式的 **recPhyloXML / NHX** 系统发育调和可视化工具。基于 Tauri v2（Rust + React 18 / TypeScript）构建，采用确定性的 SVG 渲染器。

## 功能特性

- **格式支持**：按文件内容与扩展名自动识别 recPhyloXML 和 NHX/Newick；支持把多个文件合并到同一个物种树。NHX 导入依靠 `S=` 批注重建物种树——对自包含文件可靠，但输入中未标记的水平转移无法被辨别，因此含 HGT 的结果请优先使用 recPhyloXML。
- **可视化**：物种树与基因树调和绘制，支持四种朝向、紧凑轮廓布局，以及可选的物种树枝长缩放。
- **视图**：三层嵌套（基因 → 共生体 → 宿主），以及两两比对视图；对比画布默认上下堆叠，并可切换为左右并排。
- **分析**：搜索与筛选、调和统计、转移网络和结构化数据检查。
- **导出与会话**：导出菜单支持 PNG、SVG、PDF、交互式 HTML、可重新读入的 **recPhyloXML** 与 NHX；支持会话保存 / 恢复，并自动保存所有打开的标签页。无界面命令行工具可读取已保存会话，导出 SVG / HTML / recPhyloXML / NHX，以及 CSV 统计和 JSON 检查报告——详见[命令行参考](./docs/CLI.zh-CN.md)。NHX 是扩展方言而非通用交换格式，具体覆盖范围见[用户手册](./docs/USER_MANUAL.zh-CN.md#92-数据)。
- **平台**：中英双语界面、浅色和深色主题；完全离线运行。
- **开源**：MIT 许可证；提供 macOS、Windows 和 Linux 安装包。

## 安装

### 网页版（免安装）

本工具也可以直接在浏览器中使用：**<https://zengzichao.github.io/PhyloRecViewer/>**。打开或拖入 `.recphyloxml` / `.nhx` / `.nwk` 文件即可，解析、布局、渲染与导出全部在浏览器本地完成，文件不会离开你的设备。网页版会在源码更新后自动重新构建并发布。仅限桌面的能力（系统文件关联与「打开方式」）在网页版中不可用。

### 预编译二进制文件

从 [GitHub Releases](https://github.com/ZengZichao/PhyloRecViewer/releases) 下载最新版本。

| 平台 | 文件 |
|---|---|
| macOS（Apple Silicon 与 Intel） | `PhyloRecViewer_<version>_universal.dmg` |
| Windows | `PhyloRecViewer_<version>_x64-setup.exe` |
| Linux（Debian/Ubuntu） | `PhyloRecViewer_<version>_amd64.deb` |
| Linux（便携版） | `PhyloRecViewer_<version>_amd64.AppImage` |

安装包会为每个带标签的发布版本自动构建，且**未做代码签名与公证**：macOS 首次打开需右键 → 打开以放行，`.AppImage` 需要 `chmod +x`。其隐含的威胁模型见[安全策略](./SECURITY.zh-CN.md)。

### 从源码构建

前置条件：Node.js 20+、npm 9+；桌面构建还需 Rust 1.77+（Linux 上还需 WebKitGTK 4.1+）。

```bash
git clone https://github.com/ZengZichao/PhyloRecViewer.git
cd PhyloRecViewer
npm ci                # 安装锁定的依赖集合
npm run build         # 生产环境 Web 构建 -> dist/
npm run tauri build   # 原生桌面打包
```

开发模式：

```bash
npm run dev           # Web 开发服务器（Vite，http://localhost:5173）
npm run tauri dev     # 桌面（Tauri）开发
npm run preview       # 通过 http://localhost:4173 预览 dist/
npm run typecheck     # tsc -b
npm run lint          # eslint . --max-warnings 0
npm test              # vitest
npm run coverage      # 运行测试并生成覆盖率报告
npm run check:tracked # 检查相对导入与文档链接是否都能解析
npm run cli -- --help # 无界面 CLI：统计 / 检查 / SVG / HTML / recPhyloXML / NHX
```

`npm run measure` 会完整走一遍解析 → 布局 → 渲染流程，把计时结果表写入 `_build/`（不纳入版本控制）。CI 会在 Linux 上运行它，使这条路径持续可用。冻结的基准表存放在 `data/`，其来源与复现命令见 [data/README.zh-CN.md](./data/README.zh-CN.md)；`scripts/aggregate-measurements.py` 可把多次运行的结果归并到该目录，或写入 `_build/aggregates/` 以进行不改动已保存表格的试算。

## 使用方法

1. 启动 PhyloRecViewer。
2. 通过 **文件 → 打开文件**、拖放或系统文件关联，打开 `.recphyloxml` / `.recphylo` / `.xml` 文件（内容必须是带 `<recPhylo>` 根元素的 **recPhyloXML**；普通 PhyloXML 树会被拒绝），或 `.nhx` / `.nwk` / `.newick` 基因树文件。
3. 使用左侧面板调整布局、样式和标签。
4. 使用右侧面板进行搜索、统计、转移网络和数据检查。
5. 使用 **导出** 菜单导出 PNG / SVG / PDF / HTML 图像，或导出可重新读入的 recPhyloXML / NHX 数据。

详细操作说明请参阅[详细使用手册](./docs/USER_MANUAL.zh-CN.md)。

## 文档

[文档索引](./docs/README.zh-CN.md)列出了所有指南、目标读者与维护规则。面向用户和贡献者的指南均提供英文 / 中文成对版本；发布记录、许可证原文与机器可读元数据仅保留单语言，详见该索引。

- [使用手册](./docs/USER_MANUAL.zh-CN.md) · [User manual](./docs/USER_MANUAL.md)
- [命令行参考](./docs/CLI.zh-CN.md) · [CLI reference](./docs/CLI.md)
- [贡献指南](./CONTRIBUTING.zh-CN.md) · [Contributing guide](./CONTRIBUTING.md)——所需工具、检查项、基准与发布流程
- [安全策略](./SECURITY.zh-CN.md) · [Security policy](./SECURITY.md)
- [行为准则](./CODE_OF_CONDUCT.zh-CN.md) · [Code of conduct](./CODE_OF_CONDUCT.md)
- [更新日志](./CHANGELOG.md)
- [第三方声明](./THIRD-PARTY-NOTICES.zh-CN.md) · [Third-party notices](./THIRD-PARTY-NOTICES.md)

维护者使用的界面文案参考位于 [docs/GLOSSARY-UI.md](./docs/GLOSSARY-UI.md) 与 [docs/STYLE-GUIDE-UI.md](./docs/STYLE-GUIDE-UI.md)（仅中文）。

## 架构

```
src/
├── model/      # 标准化调和模型
├── parser/     # recPhyloXML + NHX 解析器
├── layout/     # 六步布局流水线
├── analysis/   # 统计、对比、校验
├── render/     # 纯 SVG 渲染器
├── export/     # SVG/PNG/PDF/HTML/recPhyloXML/NHX 导出
├── state/      # Zustand 状态管理、自动保存、撤销/重做
├── app/        # React 组件
├── samples/    # 随附示例调和结果
└── platform/   # Tauri 桌面集成
```

## 引用

如果你在研究中使用 PhyloRecViewer，请引用当前发布版本：

> Zeng, Z., & Wang, Y. (2026). *PhyloRecViewer* (v0.4.0) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.25437689

**当前版本**

- **v0.4.0** —— 2026-12-20 发布。
- **版本 DOI**（永久对应 v0.4.0）：`10.5281/zenodo.25437689`。
- **概念 DOI**（始终打开最新的归档版本）：https://doi.org/10.5281/zenodo.23053317。

**历史版本**

| 版本 | DOI |
|---|---|
| v0.3.1 | `10.5281/zenodo.25011750` |
| v0.3.0 | `10.5281/zenodo.25008969` |
| v0.2.0 | `10.5281/zenodo.24108315` |
| v0.1.2 | `10.5281/zenodo.23653805` |
| v0.1.0 | `10.5281/zenodo.23053318` |

不存在已归档的 v0.1.1 版本。

供文献管理软件读取的版本见 [CITATION.cff](./CITATION.cff)。

## 许可证

MIT——见 [LICENSE](./LICENSE)。