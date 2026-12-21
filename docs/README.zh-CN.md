# PhyloRecViewer 文档

**中文** | [English](./README.md)

本页是文档体系的入口，把用户指南、贡献指南、政策文件与维护者参考资料分开，使每份文档都有明确用途和事实来源。

## 文档地图

| 文档 | 读者 | 用途 |
|---|---|---|
| [项目 README](../README.zh-CN.md) | 所有人 | 产品概览、安装、快速开始、引用与项目架构 |
| [用户手册](./USER_MANUAL.zh-CN.md) | 用户 | 完整界面与行为说明、文件格式、快捷键、会话 schema 与已知限制 |
| [命令行参考](./CLI.zh-CN.md) | 用户、自动化流程 | 无界面命令、会话输入、导出格式、退出码与限制 |
| [贡献指南](../CONTRIBUTING.zh-CN.md) | 贡献者、维护者 | 开发环境、检查项、基准、代码与文档规范、发布流程 |
| [安全策略](../SECURITY.zh-CN.md) | 用户、漏洞报告者 | 威胁模型、受支持版本、上报渠道、范围与现有加固 |
| [行为准则](../CODE_OF_CONDUCT.zh-CN.md) | 社区 | 社区期望与执行方式 |
| [更新日志](../CHANGELOG.md) | 用户、维护者 | 发布历史与用户可见变化 |
| [引用元数据](../CITATION.cff) | 用户、文献管理软件 | 已归档版本的机器可读引用记录 |
| [第三方声明](../THIRD-PARTY-NOTICES.zh-CN.md) | 用户、再分发者 | 随项目分发的第三方数据与代码 |
| [基准数据](../data/README.zh-CN.md) | 用户、维护者 | 冻结基准表、MANIFEST 与复现命令 |
| [界面术语表](./GLOSSARY-UI.md) | 维护者 | 中英文界面唯一用词与禁止别名 |
| [界面风格指南](./STYLE-GUIDE-UI.md) | 维护者 | 界面文案、标点与本地化规则 |

英文版本：[README](../README.md)、[User manual](./USER_MANUAL.md)、[CLI reference](./CLI.md)、[contributing guide](../CONTRIBUTING.md)、[security policy](../SECURITY.md)、[code of conduct](../CODE_OF_CONDUCT.md)、[third-party notices](../THIRD-PARTY-NOTICES.md)、[benchmark data](../data/README.md)，以及[本索引](./README.md)。

## 文档约定

- **每项事实只有一个权威来源。** 行为说明以应用与脚本为准，不凭记忆推断；版本号、范围、schema 字段和格式限制直接引用 `src/` 或机器可读元数据。
- **双语成对维护。** 面向用户和贡献者的指南采用英文主文件与同级 `.zh-CN.md` 译文，章节顺序和表格保持一致；同一改动中同步更新两边。现行例外：`LICENSE`（MIT 原文）、`CITATION.cff`（机器可读元数据）、`CHANGELOG.md`（发布历史）、`.github/` 中的 GitHub 表单，以及维护者使用的界面文案说明（`GLOSSARY-UI.md`、`STYLE-GUIDE-UI.md`）。
- **仓库范围。** 仓库只包含产品文档与源代码；内部开发方案、审阅记录、修复 / 验证报告以及手稿或投稿准备材料不纳入版本控制。
- **带版本的文档。** 用户手册与命令行参考在开头注明适用版本；当前应用版本为 `0.4.0`，发布元数据见 [CITATION.cff](../CITATION.cff) 与仓库标签。
- **链接与检查。** 相对链接必须指向已纳入版本控制的文件；`npm run check:tracked` 会在本地和 CI 中检查，新增或移动文档后请运行一次。
- **行为变化时同步更新。** 在同一个拉取请求中更新对应的用户手册章节、命令行参考、README 摘要及中英文文件，并把用户可见变化写入[更新日志](../CHANGELOG.md)。

## 从这里开始

- 新用户：[用户手册](./USER_MANUAL.zh-CN.md)或 [README 快速开始](../README.zh-CN.md#使用方法)。
- 自动化或批量导出：[命令行参考](./CLI.zh-CN.md)。
- 首次贡献：[贡献指南](../CONTRIBUTING.zh-CN.md)与 `.github/PULL_REQUEST_TEMPLATE.md`。
- 报告问题：安全问题按[安全策略](../SECURITY.zh-CN.md)上报；普通缺陷与功能建议使用 GitHub issue 表单。