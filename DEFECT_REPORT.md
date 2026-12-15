# PhyloRecViewer 缺陷排查报告

- 仓库：`PhyloRecViewer`（默认分支 `main`）
- 排查日期：2026-12-15
- 范围：`src/`（model / parser / layout / analysis / render / export / state / app）与 `src-tauri/`、Web 版 service worker、CI 工作流
- 环境：Node.js + npm 10.8.2，`npm ci` 已执行；本机**没有 cargo/Rust 工具链**，因此 Rust 与桌面打包部分只做静态审查，未执行 `cargo fmt/check/test/clippy`，也未实际启动 Tauri 窗口

## 0. 基线结论

| 检查 | 结果 |
| --- | --- |
| `npm test` | 51 个测试文件、615 个测试全部通过 |
| `npm run typecheck` | 通过（`tsc -b`） |
| `npm run lint` | 通过（`--max-warnings 0`） |
| `npm run check:tracked` | 通过（188 个 tracked 文件，相对导入与 Markdown 链接均可解析） |

现有测试全绿，说明下列问题集中在**测试没有覆盖的交互组合、状态持久化、导出组合与边缘输入**，不是既有测试回归。

验证方式：

- 逐模块阅读源码与 51 个测试文件，重点核对 `src/cross-module-invariants.test.ts` 的跨模块约束；
- 对解析/导出/会话/自动保存/布局写了临时脚本和临时 vitest 用例做最小复现（脚本只在 `_build/` 下，已删除，不进入仓库）；
- 导出尺寸、背景、图例、比较窗格等用 `jsdom + buildDocSvg` 直接量化；
- 未修改任何产品源码；本报告是唯一新增文件。

### 缺陷总览

| 编号 | 严重度 | 模块 | 摘要 | 状态 |
| --- | --- | --- | --- | --- |
| H-1 | 高 | app/state | Delete、⌘/Ctrl+W、菜单关闭绕过脏确认；单标签直接清空 | 已确认 |
| H-2 | 高 | state | 恢复提示期间切窗口/关闭会删除崩溃快照 | 已确认 |
| H-3 | 高 | state/session | 重命名标签改变 id 种子，恢复后注解/折叠/改名错位 | 已确认 |
| M-1 | 中 | app | 比较视图 + “Show only matches” 让 B 窗格基因节点全部消失 | 已确认 |
| M-2 | 中 | export | 比较窗格导出配色/图例错误；marker id 潜在串色 | 已确认 |
| M-3 | 中 | export | 多家族导出图例被裁切/遮挡 | 已确认 |
| M-4 | 中 | export/render | 白色/透明背景导出失效 | 已确认 |
| M-5 | 中 | state | 自动保存触发字段与签名漂移 | 已确认 |
| M-6 | 中 | parser | 仅 D=N 的 NHX 被误报“无事件标记”，CLI 失败 | 已确认 |
| M-7 | 中 | export/parser | NHX 导出伪造缺失物种/donor，未放置根无法重开 | 已确认 |
| M-8 | 中 | layout/render | 标签字号/角度/偏移/改名不参与边界计算 | 已确认 |
| M-9 | 中 | state/parser | 外部物种树不持久化、nested/compare 不生效 | 已确认 |
| M-10 | 中低 | state/app | 活动标签空白时保存会话静默失败 | 已确认 |
| L-1 | 低 | parser/export | NHX 支持度类型丢失 | 已确认 |
| L-2 | 低 | parser/export | 带成对引号的物种名往返丢引号 | 已确认 |
| L-3 | 低 | analysis | CSV 负数被加 `'`，机器读取变文本 | 已确认 |
| L-4 | 低 | analysis | 负 time slice 归入“负分支长度” | 已确认 |
| L-5 | 低 | analysis | unknownSpecies 无法定位 | 已确认 |
| L-6 | 低 | parser | 编码检测只看开头 | 已确认 |
| L-7 | 低 | export | 仅物种树文档导出空 NHX | 已确认 |
| L-8 | 低 | render | 多行注释被压成一行 | 已确认 |
| L-9 | 低 | app | 检查器定位比较节点无描边 | 已确认 |
| L-10 | 低 | state | 保存会话只清理活动标签脏点 | 已确认 |
| L-11 | 低 | app/export | PNG 像素估算忽略图例/第二窗格；72 DPI 被夹到 96 | 已确认 |
| L-12 | 低 | parser | `speciesLocation=""` 阻止目的地回退，两解析器空值语义不一致 | 已确认 |
| L-13 | 低 | export | 多窗格标题宽度不参与边界，长文件名裁切 | 已确认 |
| L-14 | 低 | src-tauri | 覆盖保存改成 0644、临时名仅 PID、未 fsync 父目录 | 静态确认 |
| L-15 | 低 | parser/render | 未命名物种显示/导出 `␟auto_N` | 已确认（设计副作用） |
| Q-1..Q-9 | — | 多模块 | 多 arrival 校验、优化候选、多树 Newick、发布竞态、离线、schema、命名空间、脏标记、sampleId | 待确认 |

> 说明：Q 系列不是“没问题”，而是需要产品/平台确认设计意图后再决定是否按缺陷修复；其中发布竞态、离线、Rust 行为必须在 CI/对应平台复验。

---

## 1. 已确认缺陷（按严重级别排序）

### 高

---

#### H-1 关闭标签页的键盘/菜单路径绕过“未保存”确认，单标签时直接清空工作区

- **状态**：已确认
- **严重级别**：高（数据丢失）
- **现象**
  - 标签栏 `×` 会检查脏状态并弹确认；但 `Delete`、`⌘/Ctrl+W`、菜单“关闭标签页”都直接调用 `closeTab`，不检查脏状态。
  - 只有一个标签时，`closeTab` 不是“拒绝关闭”，而是用 `blankDoc()` 把当前文档重置为空白；注解、折叠、改名、撤销历史全部消失，随后自动保存写入空工作区。
- **复现步骤**
  1. 打开 `src/samples/showcase.recphyloxml`，给任一节点加注释或改名（标签出现脏点）。
  2. 点击画布空白处，让焦点落在 `body`（不要停在输入框/按钮/标签上）。
  3. 按 `Delete` 或 `⌘/Ctrl+W`（单标签也可触发）；多标签时还可用“文件 → 关闭标签页”。
  4. 期望：与 `×` 一样弹出未保存确认。实际：立即关闭；单标签时工作区被重置为空白，无确认。
- **影响范围**：所有文档；单标签时等价于“无确认放弃整个工作区”；多标签时丢失该标签的编辑。
- **疑似根因**
  - `src/app/App.tsx:354-371`：`Delete` 直接 `s.closeTab(s.activeTabId)`。
  - `src/app/MenuBar.tsx:660-688`、`760-764`：`closeActive` 与菜单项同样直接 `closeTab`。
  - `src/app/TabBar.tsx:55-64`：唯一带 `window.confirm` 的关闭路径。
  - `src/state/store.ts:1189-1195`：`closeTab` 在 `tabs.length <= 1` 时用 `blankDoc()` 重置。
  - `docs/USER_MANUAL.md:254` 明确承诺“有未保存编辑时关闭前会确认”，与实现不一致。
- **建议负责角色**：前端/交互（关闭路径统一走 `requestClose`）
- **验证**：静态路径核对 + 手册承诺对照；现有测试没有覆盖 `Delete`、`⌘+W`、菜单关闭。

---

#### H-2 恢复提示打开期间，切换窗口/最小化/关闭窗口会删除崩溃恢复快照

- **状态**：已确认（jsdom 复现）
- **严重级别**：高（数据丢失，且用户还没做选择）
- **现象**
  - 启动时发现自动保存快照后，`main.tsx` 先设置 `pendingRestore` 并立即 `startAutosave()` / 安装 unload 监听。
  - 此时 store 是空工作区。只要发生 `visibilitychange → hidden`、`pagehide` 或 `beforeunload`，`flushAutosave()` 就会因“空工作区”删除 `localStorage` 中的快照。
  - 用户切到别的标签页/最小化应用后再回来点“恢复”，已经无数据可恢复；提示仍显示，行为却静默失败。
- **复现步骤**
  1. 编辑文档但不保存，强制结束进程/制造崩溃。
  2. 重新打开应用，出现“恢复上次工作区？”提示，先不要点击。
  3. 切换到另一个浏览器标签页（或最小化桌面窗口），再回来。
  4. 点“恢复”。期望恢复；实际没有恢复，快照已被删除。
- **额外风险**：提示打开期间按 `Esc` 会走 `onRestoreDecline` 并立即删除快照；若焦点不在提示上，其他被追踪的视图变更也可能触发一次空工作区写入。
- **影响范围**：崩溃恢复/自动保存的核心承诺；所有平台。
- **疑似根因**
  - `src/state/autosave.ts:477-483`：`if (!st.xml && tabs.length === 0)` 删除 `KEY`，只排除“加载失败后已钉住”的快照，没有排除 `pendingRestore`。
  - `src/state/autosave.ts:704-722`：`beforeunload/pagehide/visibilitychange` 直接 `flushAutosave`。
  - `src/main.tsx:61-64`：先 `pendingRestore`，再 `startAutosave()`。
  - `src/app/App.tsx:547-557`：恢复/放弃逻辑。
- **建议负责角色**：状态管理/自动保存
- **验证**：临时 vitest（jsdom）预置合法快照和空 store，调用 `writeAutosave()` 后快照被删除。

---

#### H-3 重命名标签页会改变节点 ID 的命名空间种子，会话/崩溃恢复后注解、折叠、按节点改名、比较层状态全部错位

- **状态**：已确认（运行时复现）
- **严重级别**：高（编辑状态静默丢失）
- **现象**
  - 节点 id 由 `documentNamespace(fileName, xml)` 决定。`renameTab` 在活动标签上把 `fileName` 改成新标题；后台标签的 `SavedTab` 只保存 `title`，恢复到懒加载标签时也用 `title` 作为解析种子。
  - 会话里 `annotations`、`collapsed`、`labelOverridesById`、`compareCollapsed`、`compareSwapped` 都按旧 id 保存；重新解析后 id 全部变化，这些状态不再命中任何节点。
  - 同一标签在本次运行中看起来正常，问题只在保存会话/崩溃恢复后出现，因此很隐蔽。
- **复现步骤**
  1. 打开 `a.recphyloxml`，给节点加注释、折叠子树、按节点改名。
  2. 右键标签 → 重命名（例如 `My analysis`）。
  3. 保存会话；关闭后重新打开该会话（或崩溃后走自动恢复）。
  4. 期望注释/折叠/改名仍在；实际这些按节点 id 的状态全部消失。
- **影响范围**：所有单文件文档的标签重命名；合并文档（`sourceFiles > 1`）不受影响。
- **疑似根因**
  - `src/state/store.ts:1523-1527`：活动标签重命名时写 `fileName: title`。
  - `src/state/store.ts:960-972`：`loadXml` 用 `fileName`（为空才回退 `PARSE_SEEDS`）作为解析种子。
  - `src/session.ts:128-159`：`SavedTab` 只有 `title`，没有独立的 `fileName`。
  - `src/state/autosave.ts:231-236`：懒加载标签 `fileName: tab.title || null`。
  - `src/state/store.ts:1915-1928`：`materializeDoc` 用 `saved.title` 重新解析。
- **建议负责角色**：状态管理/会话
- **验证**：临时 vitest：加载文档 → 取节点 id → 加注释 → `renameTab` → 序列化会话 → 用会话恢复；`id0 !== id1`，注解在新 id 下不存在。

---

### 中

---

#### M-1 “Show only matches” 在比较视图把主文档的节点 id 套到比较窗格，比较窗格所有基因节点被丢弃

- **状态**：已确认（导出维度复现）
- **严重级别**：中（屏幕与导出同时失效）
- **现象**
  - 比较视图的两个窗格来自不同文档，节点 id 命名空间不同。
  - `App.tsx` 为两个窗格都传 `hideOutside = focusPrimary`（主文档匹配集合），比较窗格中没有任何 id 命中，于是所有基因节点/标签被隐藏，只剩物种树。
  - “导出当前视图”复用同一组 panes，导出的比较图同样空白。
- **复现步骤**
  1. 打开文档 A，File → Compare 载入文档 B。
  2. 在搜索框输入能匹配 A 的查询，勾选 “Show only matches”。
  3. 期望两个窗格都只保留各自匹配节点；实际比较窗格（B）的基因节点全部消失。
  4. 导出 SVG/PNG 可复现同样结果。
- **影响范围**：比较视图及比较图导出；嵌套视图已正确使用 `focusNested`，不受影响。
- **疑似根因**
  - `src/app/App.tsx:226-247`：`ho` 只由 `focusPrimary` 构造，两个 pane 共用；比较分支没有 `useFocusMatchesFor(compare, recon)`。
  - `src/app/App.tsx:718/755/774`：Canvas 的 `hideOutside` 同样使用主文档集合。
  - `docs/USER_MANUAL.md:420` 承诺“only matching nodes render”。
- **建议负责角色**：前端/比较视图
- **验证**：用两个不同命名空间的样本，`buildDocSvg` 两个 pane 共用 A 的 focus 集合；B 的 15 个叶标签全部未出现在导出 SVG 中。

---

#### M-2 比较窗格导出使用主窗格配色（`compareGeneColors` 被忽略），且共享 defs 的 marker id 会阻碍修复

- **状态**：已确认（代码路径）+ 潜在次生问题
- **严重级别**：中（出版图颜色错误）
- **现象**
  - 屏幕上比较窗格使用 `compareGeneColors`；导出时 `buildDoc` 对两个 pane 都传 `geneColors`，图例 `legendFor` 也只用 `geneColors`。
  - 用户为比较窗格设置过家族颜色后，导出的 B 窗格和图例仍使用 A 的调色板。
  - 次生问题：`buildDocSvg` 把所有 pane 的 `<defs>` 按 id 去重，而 transfer 箭头 marker 的填充色取家族色。一旦按窗格传入不同颜色，共享 marker 仍会取第一窗格的颜色，B 的箭头颜色会被 A 污染。
- **复现步骤**
  1. 比较 A/B，给比较窗格的某家族设置不同颜色。
  2. 导出 SVG/PNG 或打开导出的 HTML。
  3. 期望 B 窗格与屏幕一致；实际使用 A 的主调色板。
- **影响范围**：比较视图的 SVG/PNG/PDF/HTML 导出与图例。
- **疑似根因**
  - `src/app/MenuBar.tsx:446-462`：`legendFor` 使用 `geneColors`。
  - `src/app/MenuBar.tsx:476-490`：所有 pane 都 `geneColors`。
  - `src/export/exporters.ts:425-433`：注释已承认“per-pane colors 需要按 pane 命名 marker id”。
- **建议负责角色**：导出/比较视图
- **验证**：构造两个 pane 不同 `geneColors` 的 `buildDocSvg`，`defs` 中只有一个 `#ff0000` marker，两个 pane 的 `marker-end` 都引用同一 id。

---

#### M-3 多家族文档导出图例被裁切/遮挡：整体高度未计入每个 pane 的图例高度

- **状态**：已确认（数值量化）
- **严重级别**：中（常见合并文档导出被裁切）
- **现象**
  - `buildDocSvg` 只把 `panesBottom` 与“共享图例”高度计入画布高度，**没有把 per-pane legend 的高度计入**。
  - 单窗格、默认显示图例时，家族数达到约 15 个就会超出画布底部；多窗格时，第一个 pane 的图例会压到第二个 pane/图例上。
- **复现步骤**
  1. 合并 15 个以上单家族 recPhyloXML（或用多家族文件），保持“显示图例”开启。
  2. 导出 SVG/PNG/PDF。
  3. 期望图例完整；实际底部若干家族行被裁掉。
- **量化结果**（2 层物种树、默认样式、单 pane）
  - 10 家族：pane 443px，图例 18→458，画布 479，**刚好不裁**
  - 15 家族：pane 449px，图例 18→558，画布 485，**裁 73px**
  - 20 家族：图例 18→658，画布 485，**裁 173px**
  - 双 pane、20 家族：第一个图例 y=42、高 640，第二个 pane 从 y≈543 开始，**重叠 139px**；画布高 1010，第二个图例底边 1203，**裁 193px**
- **影响范围**：所有含图例的 SVG/PNG/PDF/HTML 导出；合并文档、比较/嵌套多家族文档最明显。
- **疑似根因**
  - `src/export/exporters.ts:392-447`：`cy += titleH + ph + PANE_GAP`，`contentBottom = max(panesBottom, sharedLegendBottom)`，没有 `paneLegendBottom`。
  - `src/export/exporters.ts:418-424`：图例按 `cy` 绘制但不抬高/扩展整体高度。
- **建议负责角色**：导出/渲染
- **验证**：`jsdom + buildDocSvg` 直接读取 `<svg height>` 与图例 group/rect 坐标，结果见上表。

---

#### M-4 导出“背景”选项失效：pane 内始终绘制主题背景，白色/透明在深色主题下都无效；PNG/PDF 栅格还强制填主题色

- **状态**：已确认（输出矩形量化）
- **严重级别**：中（出版图背景错误）
- **现象**
  - Export 菜单提供“主题/白色/透明”三种背景（手册也列出）。
  - `renderPaneMarkup` 对每个 pane 固定 `showBackground: true`，于是 pane 的 SVG 自带一张主题背景矩形；`buildDocSvg` 再在下面叠加整体背景。
  - 深色主题下选“白色”：整体白底被 pane 的深色矩形覆盖；选“透明”：pane 仍是深色，只有 pane 之间的间隙透明。
  - PNG 栅格化还固定用 `doc.background ?? theme.background` 作画布底色；PDF 栅格回退固定 `theme.background`；HTML 页面固定 `theme.background`。
- **复现步骤**
  1. 切到深色主题，加载任意样本。
  2. Export → Background 选“White background”或“Transparent background”。
  3. 导出 SVG/PNG。期望白色/透明；实际图内仍是深色主题背景（透明仅出现在 pane 外空隙）。
- **量化结果**（dark theme，`buildDocSvg`）
  - `background: undefined` → pane 背景 `#111113`
  - `background: "#ffffff"` → 外层 `#ffffff`，但 pane 仍是 `#111113`
  - `background: null` → 仍有 pane 背景 `#111113`
- **附带的次生问题**：即使修好背景，Scene 的标签描边/空心符号仍取 `theme.background`（`Scene.tsx:277-278, 587, 635, 753` 等），白色导出时会出现深色描边“光晕”，需要一起提供 halo 颜色覆盖。
- **影响范围**：SVG/PNG/PDF/HTML 全部导出格式；深色主题最明显。
- **疑似根因**
  - `src/export/exporters.ts:340-350`：`showBackground: true`。
  - `src/export/exporters.ts:453-457`：整体背景画在 pane 之下。
  - `src/export/exporters.ts:606`、`736`、`764`：PNG/PDF/HTML 的固定主题底色。
- **建议负责角色**：导出/渲染
- **验证**：`buildDocSvg` 输出中枚举 `<rect fill>`，三种设置下 pane 背景均为 `#111113`。

---

#### M-5 自动保存的“触发字段”与会话字段漂移：部分视图状态改完不触发，部分触发后被签名跳过

- **状态**：已确认（jsdom 复现）
- **严重级别**：中（崩溃恢复丢失视图状态）
- **现象**
  - `PERSIST_KEYS` 缺少 `onlyMatches`、`compareSwapped`、`compareCollapsed`、`compareGeneColors`、`labelOverridesById`：这些状态单独改变时**不会排定自动保存**。
  - `eventFilter` 在 `PERSIST_KEYS` 中，但 `workspaceSignature` 不包含它：触发了定时器，随后又因“签名未变”跳过写入。
  - 后台标签通过“应用到所有标签”获得的 `layoutOptions/renderOptions` 变化也不在 `inactiveTabs` 签名里，可能被跳过。
- **复现步骤**
  1. 打开文档，打开 “Show only matches”；再在比较窗格折叠子树/改家族颜色；再按节点改名；再切换事件过滤。
  2. 不做其他操作，直接制造崩溃/关闭后恢复。
  3. 期望这些视图状态被恢复；实际它们停留在旧值（`eventFilter` 可能由 prefs 救回一部分，但会话快照是旧的）。
- **影响范围**：崩溃恢复/自动保存；手动“保存会话”不受影响（直接读取实时 store）。
- **疑似根因**
  - `src/state/autosave.ts:669-679`：`PERSIST_KEYS` 缺字段。
  - `src/state/autosave.ts:388-416`：`workspaceSignature` 缺 `eventFilter`，后台标签只比较 title/xml 哈希/collapsed/annotations/labelOverrides。
- **建议负责角色**：状态管理/自动保存
- **验证**：临时 vitest 逐个状态变更 + 推进 2s：
  - `setOnlyMatches` / `setCompareGeneColor` / `toggleCompareCollapse` / `setLabelOverrideById` → 快照不变；
  - 单独 `toggleEventFilter` → 定时器触发但快照不变。

---

#### M-6 NHX 仅含 `D=N` 的文件被误报“没有任何事件标记”，包括本程序自己导出的 NHX；CLI `check` 因此失败

- **状态**：已确认（运行时复现）
- **严重级别**：中（误导性诊断 + 自动化检查失败）
- **现象**
  - 判断“是否有事件标记”用的是 `flag(t.D)`，只认 `D=Y`。大量合法文件每个节点都写 `D=N`（speciation），于是被判定“没有任何事件标记”。
  - 本程序对纯 speciation 文档导出的 NHX 正是这种文件；重新导入会弹错误级警告。
  - CLI `check` 将警告视为非零退出，因此本程序导出的合法 NHX 在 CLI 里会失败。
- **复现步骤 / 输入样例**
  ```text
  (A[&&NHX:S=A:D=N],B[&&NHX:S=B:D=N])R[&&NHX:S=R:D=N];
  ```
  期望：没有“no event markers”警告。实际：
  `This NHX file carries no event markers at all (no D=, L=, BO=, BC= or TB=)...`
- **影响范围**：NHX 导入警告面板、`scripts/cli.ts` 的 `check` 退出码、所有 speciation-only 的第三方 NHX。
- **疑似根因**
  - `src/parser/nhx.ts:324-331`：`flag(t.D)` 而非“键是否存在”。
  - `src/parser/nhx.ts:346-351`：据此决定是否推送“no event markers at all”。
- **建议负责角色**：解析器/NHX
- **验证**：直接调用 `parseNhxReconciliation`，上述输入产生两条警告，其中一条为误报；同一误报出现在样本导出→重导入链路。

---

#### M-7 NHX 导出会静默伪造缺失的物种/供体，未放置根甚至导出成本程序自己无法重新打开的文件

- **状态**：已确认（三条运行时复现）
- **严重级别**：中（科学数据被静默改写 + 往返失败）
- **现象与复现**
  1. **未放置叶子被“放到”祖先物种**：根为 `S=R`、叶子 `x` 没有 `speciesLocation`。导出 NHX 为 `...x[&&NHX:S=R:D=N]...`，重导入后 `x.speciesId === "R"`（原为 `""`），既没有警告，也不在 NHX 丢失清单里。
  2. **未放置根导出后无法重开**：根 `<speciation/>` 没有物种（模型 `speciesId=""`，校验会报 `noSpecies`），导出结果内部根节点没有 `S=`；`parseNhxReconciliation` 强制“所有内部节点必须有 S=”，直接抛出 `This NHX file has internal nodes that lack S=...`。注释声称回退是为了“不生成本程序打不开的文件”，但只覆盖了有祖先的节点。
  3. **缺失 donor 的 transferBack 被写成父物种**：输入 `<transferBack destinationSpecies="A"/>`（无 donor）。导出写 `TB=<父物种>|A`；重导入多出一个 donor，`transferBackNoDonor` 等校验结论随之改变。
- **影响范围**：NHX 导出往返；缺物种/缺 donor 的不完整但可被本程序正常打开的 recPhyloXML；NHX 丢失披露对话框没有覆盖这些“伪造”。
- **疑似根因**
  - `src/export/newickExport.ts:38-51`：`speciesTagFor` 对所有节点（含叶子）向上找祖先物种。
  - `src/export/newickExport.ts:73-74`：`donor = ... ?? node.parent?.speciesId ?? "?"`，把父物种当作 donor。
  - `src/export/recPhyloXmlExport.ts:115-148`：`nhxExportLosses` 未列出这些情况。
- **建议负责角色**：解析器/导出
- **验证**：三个最小输入分别运行 `parseRecPhyloXML → reconToNhx → parseNhxReconciliation`，结果如现象所述；未放置根场景抛出明确解析错误。

---

#### M-8 标签尺寸/角度/偏移/按节点改名不参与布局边界计算，放大或横排后标签被裁切

- **状态**：已确认（代码 + 尺寸计算）
- **严重级别**：中（出版图文字被裁切）
- **现象**
  - 布局的底部预留只读 `LayoutOptions.labelFontPx`（默认永远 12），而实际字号来自 `RenderOptions.speciesLabelStyle.size` / `geneTipLabelStyle.size`（UI 可调 6–28）。
  - 仓库里没有任何代码把这两个值同步；`layout/options.ts` 的注释自己承认“不一起提高会裁切最长名字”。
  - 预留公式按“每字符约 6px、默认 12px”估算；CJK 实际约 12px/字符；角度 0（横排）时文字向水平方向延伸，但宽度只留 `margin`；偏移可到 140；按节点改名/长文本也不参与计算。
  - 布局 memo 也不依赖 label 样式，因此调整字号/角度后不会重新计算边界。
- **复现步骤**
  1. 打开含 30–40 字符物种名的文档。
  2. 左侧 Labels → 字号调到 28（或角度调到 0、偏移调到 140）。
  3. 导出 SVG。期望画布扩展；实际文字超出 viewBox 被裁切（横排时在右侧裁切，旋转时在底部裁切）。
- **影响范围**：屏幕 fit 视图、所有导出格式；长拉丁名、CJK 名、按节点改名最明显。
- **疑似根因**
  - `src/layout/options.ts:24-36`：`labelFontPx` 注释要求与 `speciesLabelStyle.size` 同步。
  - `src/layout/index.ts:163-175`：只按 `labelFontPx` 和 6px/字符估算。
  - `src/app/Sidebar.tsx:262-268`：UI 只改 `style.size/angle/offset`。
  - `src/app/App.tsx:199-203`：layout memo 不包含 label 样式。
- **建议负责角色**：布局/渲染
- **验证**：grep 全仓库 `labelFontPx`，除默认值和布局读取外无任何赋值；与 UI 字号范围对照可确定不同步。

---

#### M-9 外部物种树不进入会话/自动保存，且 nested/compare 加载不使用它；依赖它的 NHX 会话重启后无法恢复

- **状态**：已确认（运行时复现）
- **严重级别**：中（受支持工作流的会话恢复失效）
- **现象**
  - 对“内部节点没有 `S=`、需要先 Load species tree 的 NHX”，主文档可以正常打开。
  - `externalSpeciesTree` 只是内存中的 store 字段；会话/自动保存没有保存它。
  - 重新打开会话时 `loadXml` 在没有任何外部物种树的情况下解析，NHX 直接失败（错误面板），文档不再可用。
  - `loadNestedXml` / `loadCompareXml` 也不使用 `externalSpeciesTree`，同一个文件放进嵌套/比较层会失败。
- **复现步骤**
  1. File → Load species tree，载入 `((A,B),C);`。
  2. 打开只带叶子 `S=` 的 NHX（内部节点无 `S=`）。
  3. 保存会话，关闭并重开该会话。
  4. 期望恢复；实际主文档解析失败。比较/嵌套加载同文件也会失败。
- **影响范围**：NHX 的“外部物种树”工作流、会话保存/崩溃恢复、比较/嵌套。
- **疑似根因**
  - `src/state/store.ts:281/915/1551`：`externalSpeciesTree` 仅内存。
  - `src/state/store.ts:531`：`loadDoc` 只在主文档 NHX 分支使用它。
  - `src/state/store.ts` 的 `loadNestedXml` / `loadCompareXml`：只调用 `parseReconciliation`，没有外部物种树参数。
  - `src/session.ts:128-159`：`SessionData`/`SavedTab` 无该字段。
- **建议负责角色**：状态管理/解析
- **验证**：临时 vitest：设置外部物种树并载入 leaf-only NHX 成功；`sessionDataOfStore()` 无该键；清空外部树后重放会话，解析报错。

---

#### M-10 活动标签为空白时“保存会话”静默失败，后台标签中的文档无法存为会话

- **状态**：已确认（代码路径）
- **严重级别**：中低
- **现象**
  - `sessionDataOfStore()` 只看活动标签的 `xml`；活动标签是空白“新文档”时直接返回 `null`，即使其他标签里有完整文档。
  - 菜单项以 `panes.length > 0` 禁用（活动空白时 `panes` 为空），`⌘/Ctrl+S` 仍会调用 `saveSession`，然后 `if (!data) return;` —— 没有任何提示。
- **复现步骤**
  1. 打开文档 A。
  2. File → New document（活动标签变为空白，A 留在后台）。
  3. 按 `⌘/Ctrl+S`。
  4. 期望会话包含 A；实际无任何反应，菜单项也不可用。
- **影响范围**：会话保存；崩溃恢复使用另一个构建器，不受影响。
- **疑似根因**
  - `src/state/autosave.ts:159-161`：`if (!st.xml) return null;`
  - `src/app/MenuBar.tsx:400-413`、`753-756`。
- **建议负责角色**：状态管理/会话
- **验证**：代码路径核对；`writeAutosave` 的同类逻辑已正确处理“活动空白 + 后台有文档”，说明是 `sessionDataOfStore` 特有问题。

---

### 低

---

#### L-1 NHX 只写支持度数值不写类型，bootstrap/posterior 往返后都变成 `unknown`

- **现象**：recPhyloXML 的 `<confidence type="bootstrap">95</confidence>` 导出为 `B=95`；重导入 `NodeSupport.type` 为 `"unknown"`，UI 前缀从 `B=` 变成 `S=`。
- **复现**：上述节点 → `reconToNhx` → `parseNhxReconciliation`，对比 `support`。
- **影响**：NHX 往返的语义保真；README 称“carries node support”，没有说明类型丢失。
- **根因**：`src/export/newickExport.ts:81` 只写 `B=<value>`；`src/parser/nhx.ts:251-256` 固定 `type: "unknown"`；`nhxExportLosses` 未披露。
- **建议负责**：解析器/导出
- **状态**：已确认

#### L-2 物种名本身以成对引号包裹时，NHX 往返会丢掉引号

- **现象**：物种名 `"A"` 或 `'B'`（引号是名字的一部分）导出为 `S="A"` / `S='B'`，重导入 `unquote` 把它们剥掉。
- **复现**：最小 recPhyloXML + `reconToNhx` → `parseNhxReconciliation`；`"A"` 变成 `A`。
- **影响**：带引号菌株/样本名的 NHX 往返。
- **根因**：`src/export/newickExport.ts` 的 `encodeNhxValue` 不转义引号；`src/parser/nhx.ts:70-81` 无条件剥成对引号。
- **建议负责**：解析器/导出
- **状态**：已确认

#### L-3 统计 CSV 把合法负数（负 branch length / 负 time slice）加上 `'` 前缀，机器读取变成文本

- **现象**：CSV 注入防护把所有以 `-` 开头的单元格加 `'`，负数值列因此变成 `'-2`、`'-0.5`，pandas/R 读成字符串。
- **复现**：含 `timeSlice="-2"`、`branchLength="-0.5"` 的节点导出统计 CSV。
- **影响**：统计 CSV 的“机器可读”承诺；负值本来就会被校验标为问题，但仍应保持数值。
- **根因**：`src/analysis/stats.ts:260-265`（正则 `^[=+\-@\t\r]`，未豁免有限数值）。
- **建议负责**：分析/导出
- **状态**：已确认

#### L-4 负 time slice 被归入 `negativeBranchLength` 问题码

- **现象**：负 time slice 的示例文字是 `time slice -2`，但问题码/面板标题是“负分支长度”，分类矛盾。
- **根因**：`src/analysis/validate.ts:123-125` 复用了 `negativeBranchLength`。
- **建议**：新增 `negativeTimeSlice` 码或改标题/示例。
- **建议负责**：分析
- **状态**：已确认

#### L-5 `unknownSpecies` 检查项没有 `nodeIds`，无法从检查面板定位

- **现象**：每个未知物种名都会产生一条 `unknownSpecies`，但不带节点 id；检查项的“定位”对这类问题不可用。
- **根因**：`src/analysis/validate.ts:140` 的 `push` 未传 `g.id`（其他检查都传了）。
- **建议负责**：分析/检查面板
- **状态**：已确认

#### L-6 编码检测只看文件开头，Latin-1 等非 UTF-8 文件中间出现替换字符时不告警

- **现象**：`detectEncodingProblem("abc\uFFFDdef")` 返回 `null`；浏览器 `File.text()` 已把非法字节替换为 U+FFFD，物种名/标签里出现 `�` 却无提示。
- **复现**：用 Latin-1 保存含重音物种名的 XML，拖入 Web 版。
- **影响**：Web/拖放路径的静默乱码；桌面原生读取会因 UTF-8 解码失败而报错，不受影响。
- **根因**：`src/parser/formats.ts:170-185` 只用 `/^\uFFFD/` 检查开头。
- **建议负责**：解析器/平台
- **状态**：已确认

#### L-7 只有物种树的文档可以导出 NHX，结果是一个仅含换行的空文件

- **现象**：`<recPhylo>` 只有 `spTree`、没有 `recGeneTree` 时，`recon.geneTrees=[]`；NHX 导出得到 `"\n"`，重导入失败。
- **影响**：导出菜单只看 `recon` 是否存在，未检查是否有基因树；用户会得到一个不可用文件。
- **根因**：`src/app/MenuBar.tsx`（NHX 菜单禁用条件只有 `!recon`）；`src/export/newickExport.ts` 的 `reconToNhx` 对空树直接 join。
- **建议负责**：导出/菜单
- **状态**：已确认

#### L-8 多行注释在 SVG/PNG/PDF 中被压成一行

- **现象**：注释编辑器是 `<textarea>`，允许换行；`renderAnnotations` 把整段文本塞进一个 `<text>`，SVG 默认空白处理把换行折叠为空格。
- **复现**：添加注释 `第一行\n第二行`，导出 SVG/PNG；显示为一行。
- **根因**：`src/render/Scene.tsx:1254-1286` 单个 `<text>`，无 `tspan`/`xml:space`；`AnnotationEditor.tsx:72-83` 允许换行。
- **建议负责**：渲染
- **状态**：已确认

#### L-9 `NodeInspector` 的“定位”不带 pane，比较/嵌套节点只居中不出定位描边

- **现象**：检查器里的“定位”调用 `locateGene(g.id)`，没有 pane。pane-agnostic 定位会让所有 pane 尝试居中，但描边只给 primary；比较/嵌套节点因此只在对应窗格居中，没有定位环。
- **根因**：`src/app/NodeInspector.tsx:165`；`src/app/Canvas.tsx:395-401, 437-441`。
- **建议负责**：前端/检查器
- **状态**：已确认（影响很小）

#### L-10 保存会话只把活动标签标记为干净，后台标签保存后仍显示脏点并要求关闭确认

- **现象**：会话已包含后台标签的全部内容，但 `markDocClean()` 只改 `savedSeq = editSeq`（活动文档）；切到后台标签仍显示未保存脏点，关闭时还会确认。
- **根因**：`src/state/store.ts:1509-1510`；`src/app/MenuBar.tsx:409-413` 的注释承诺“保存即基线”。
- **建议负责**：状态管理
- **状态**：已确认

#### L-11 PNG 像素估算忽略图例与其他窗格；72 DPI 被下限夹到 96 且不提示

- **现象**：估算只用 `panes[0].result` 的宽高 + 36，不含图例宽度/高度，也不含第二个 pane；默认开启图例时实际输出明显更大。
- **复现**：显示图例、比较视图，查看 Export 菜单的像素估算并与实际 PNG 对比。
- **根因**：`src/app/MenuBar.tsx:697-706`；`src/export/exporters.ts:110-112`（`Math.max(1, dpi/96)`）。
- **建议负责**：导出/菜单
- **状态**：已确认

#### L-12 `speciesLocation=""` 会阻止 transferBack 目的地回退，且 recPhyloXML/NHX 两套“空值”语义不一致

- **现象**：`speciesId = endEvent.speciesLocation ?? transferBack?.destinationSpecies ?? ""`；显式空字符串不会回退，节点保持无物种。NHX 解析对空 `S=` 用 `||` 回退，语义不同。
- **复现**：`<leaf speciesLocation="" geneName="z"/>` + `<transferBack destinationSpecies="A"/>`；期望 speciesId 为 `A`，实际为 `""`。
- **根因**：`src/parser/recphyloxml.ts:615-618`；`src/parser/nhx.ts:84-89`。
- **建议负责**：解析器
- **状态**：已确认（不完整输入）

#### L-13 多窗格导出的 pane 标题宽度不参与画布宽度计算，长文件名会被裁切

- **现象**：`buildDocSvg` 在 `multi` 时绘制 pane 标题，但宽度只由 pane/图例决定；长文件名标题超出 `viewBox` 右边界。
- **复现**：两个文件名各约 100 字符的文档做比较，导出 SVG；标题右侧被裁。
- **根因**：`src/export/exporters.ts:392-410`（标题 text 未测量宽高）；宽度计算在 `444-447`。
- **建议负责**：导出
- **状态**：已确认（静态 + 尺寸推断）

#### L-14 Tauri 原子保存会把已有文件的 Unix 权限改成 0644；临时文件名仅 PID；未 fsync 父目录

- **现象**：
  - `write_atomic` 以 `mode(0o644)` 创建临时文件并 rename 覆盖；用户之前用 `0600` 保存的会话/私有文档在再次覆盖后变为 group/other 可读。
  - 临时文件名为 `path.tmp-<pid>` 且 `create_new(true)`；崩溃残留或同进程并发保存同一路径时，后续保存会因 `AlreadyExists` 失败。
  - 只 `sync_all` 数据文件，未 fsync 父目录；注释“power loss cannot leave ...”对目录项持久化说得过满。
- **影响**：Unix 权限/隐私、鲁棒性、断电后的持久性。
- **根因**：`src-tauri/src/lib.rs:336-372`。
- **建议负责**：桌面端/Rust
- **状态**：已确认（**静态审查**；本环境无 cargo，未运行 Rust 测试）

#### L-15 未命名物种 clade 会生成 `␟auto_N` 并直接显示/导出为真实物种名

- **现象**：物种 clade 没有 `<name>`（或只有空白）时，解析器生成控制符号前缀的 `␟auto_N`；Scene 直接把它当物种标签绘制，recPhyloXML 导出把它写成 `<name>␟auto_N</name>`，重导入后变成“真实名字”。
- **影响**：用户界面出现内部合成记号（违反“空值用 —”的 UI 规范），并污染数据导出；后续 auto 编号也可能漂移。
- **根因**：`src/parser/recphyloxml.ts:449-454`；`src/render/Scene.tsx` 物种标签直接使用 `n.name`；导出直接写 `name`。
- **建议负责**：解析器/渲染/导出
- **状态**：已确认（实现有意使用该前缀，但副作用未处理；可归类为设计权衡）

---

## 2. 待确认疑点

以下问题有明确代码迹象，但要么依赖不常见输入，要么需要产品确认设计意图，暂不列为“已确认缺陷”。

### Q-1 多条 `transferBack` 到达时，校验使用节点 speciesId 而非每条 arrival 的 `destinationSpecies`

- **位置**：`src/analysis/validate.ts:201-229`
- **问题**：`selfLoop`、`recipSp` 都对每条 arrival 复用 `g.speciesId`；但绘图/统计使用 `arrival.destinationSpecies`（`model/transfers.ts`）。当一个节点有多条目的地不同的 arrival 时，校验与绘图/统计可能对同一输入给出不同结论，和注释“不能不一致”相冲突。
- **建议**：确认多 arrival 是否属于支持范围；若是，按 `arr.destinationSpecies ?? g.speciesId` 逐条判断。

### Q-2 `optimizeCrossings` 不把“内部物种本身是 donor/recipient”的祖先纳入候选

- **位置**：`src/layout/optimize.ts`
- **问题**：候选判定用 `n.children.length === 0 && involved.has(n.id)`，内部节点只有在“后代叶子参与”时才算 involved；但注释说“subtree contains a transfer donor/recipient species”，内部节点自身参与时其子树也包含它。可能导致可减少交叉的祖先镜像被漏掉。
- **建议**：确认优化目标；若需要，加入 `involved.has(n.id)` 的处理。

### Q-3 纯 Newick 多树文件只为第一棵树建立物种树，后续树全部未放置

- **位置**：`src/parser/nhx.ts` 的 topology-only 分支（`species = parseSpeciesTree(text)` 取第一棵）
- **复现**：`(a,b)root1;(c,d)root2;` → 第二棵树的 3 个节点全部 “unknown species”，被绘制为未放置。
- **备注**：警告建议“一次打开一棵”，可能是有意限制；但界面仍把两棵树放进一个文档，容易误解。

### Q-4 三个平台的 `release.yml` 并发创建同一个 draft release

- **位置**：`.github/workflows/release.yml`
- **问题**：Ubuntu/macOS/Windows 三个 job 同时用同一个 `tagName` 调用 `tauri-action`，存在同时创建 draft release 的竞态（可能 `already_exists` 或产生重复草稿）。
- **建议**：改为一个 job 先创建 release，其余 job `releaseId` 上传；或加 `concurrency`/串行发布 job。需在 CI 中验证。

### Q-5 “Offline after first load” 可能不成立

- **位置**：`public/sw.js`、`src/main.tsx:82-101`、`docs/USER_MANUAL.md` 的离线说明
- **问题**：SW 在 `window.load` 后注册，`install` 不预缓存；首次访问的资源请求没有被 SW 拦截，HTML/JS 不在 Cache Storage 中。仅靠 HTTP 缓存离线是否可用取决于浏览器，不能保证“第一次加载后离线可用”。SW 自己的注释写的是“second visit works offline”，与手册表格不一致。
- **建议**：在 `install` 中 `cache.addAll` 入口资源，或把手册改为“第二次在线加载后”。

### Q-6 recPhyloXML 导出的 `branch_length` 采用属性形式，第三方工具兼容性待确认

- **位置**：`src/export/recPhyloXmlExport.ts`（`<clade branch_length="...">`）、`src/parser/__fixtures__/conformant-minimal.recphyloxml`
- **问题**：fixture 注释声称 XSD 把子元素视为与属性等价；若第三方工具只按 phyloXML/recPhyloXML 的子元素 `<branch_length>` 读取，分支长度会丢失。本程序自身解析两种形式，因此自测发现不了。
- **建议**：对照官方 XSD 或 ALE/GeneRax 实测；必要时输出子元素形式。

### Q-7 使用 `recsyswiki` 命名空间的旧 recPhyloXML 会触发“namespace 不匹配”警告

- **位置**：`src/parser/recphyloxml.ts` 的命名空间检查
- **问题**：只接受 `http://www.recg.org`；仓库 fixture 自身使用 `http://www.recsyswiki.gac.edu.au/recPhyloXML/schema`。如果这是历史合法命名空间，该警告是误报。
- **建议**：确认官方命名空间列表，或降级为 info。

### Q-8 撤销回到“已保存”状态后脏标记仍不清除

- **位置**：`src/state/store.ts` 的 `editSeq/savedSeq` 与 `undo/redo`
- **问题**：undo/redo 不调整 `editSeq`，因此编辑后全部撤销回保存点仍显示脏点并触发关闭确认。属于常见 UX 偏差，可能是设计取舍。

### Q-9 会话没有保存 `sampleId`，样例标签恢复后不再随语言切换

- **位置**：`src/session.ts:128-159`（无 `sampleId`）
- **问题**：样例文档保存/恢复后只能按 `fileName` 当普通文档，切换语言时标签不再重新解析为样例名称。影响很小。

---

## 3. 设计如此 / 已知限制（不计为缺陷，但建议补文档或补测试）

1. **未收录的解析诊断回退英文**：`docs/USER_MANUAL.md` 明确说明“UI 翻译它认识的消息，不认识的原样显示”。本次确认至少 3 条常见消息未收录：
   - `<spTree>` / `<recGeneTree>` 省略 `<phylogeny>` 包装（两条）
   - 多棵 Newick 树合并提示
   建议后续补齐诊断规则（不是功能 bug）。
2. **recPhyloXML 导出不写 clade support / 物种 clade 名**：README 已声明。
3. **NHX 的已声明丢失**：物种树、未被任何基因树采样的物种、基因树名、transfer arrival 的 timeSlice/confidence。`nhxExportLosses` 会列出。
4. **比较不比较拓扑与 support，只比较事件/物种/转移 donor-recipient**：手册已声明。
5. **自动保存是崩溃恢复，不是“保存”**：手动关闭/清空仍以会话文件为准；但 H-1/H-2 属于其承诺之外的静默丢失。

---

## 4. 建议补充的回归用例（按优先级）

1. `Delete` / `Ctrl+W` / 菜单关闭在脏文档上必须确认；单标签拒绝或确认后才能重置。
2. `pendingRestore` 存在时 `writeAutosave`/`flushAutosave` 必须保留快照；visibilitychange/pagehide/beforeunload 三种事件都要测。
3. `renameTab` 后保存/恢复会话，`annotations`/`collapsed`/`labelOverridesById`/`compare*` 仍命中同一节点。
4. 比较视图 + `onlyMatches`：两个 pane 分别使用自己的匹配集合（屏幕与导出）。
5. 导出比较窗格颜色/图例与 `compareGeneColors` 一致；per-pane marker id 做隔离。
6. 合并 15/20 家族文档导出 SVG/PNG，图例底边必须 ≤ 画布高度；双 pane 图例不得重叠。
7. 深色主题 + 白色/透明背景：SVG 内不得残留 `theme.background` 的 pane 矩形；PNG 透明通道必须存在。
8. 仅含 `D=N` 的 NHX 不得产生“no event markers”警告；CLI `check` 退出码为 0。
9. NHX 导出未放置叶子/根/缺失 donor 的行为（保留空值或明确披露），不得生成自己无法重开的文件。
10. 标签字号 28、角度 0、CJK 长名、按节点改名后的导出边界（宽度/高度）。
11. 外部物种树 + leaf-only NHX 的会话保存/恢复，以及 nested/compare 加载。
12. 活动标签为空白 + 后台有文档时的会话保存。
13. CSV 负数保持数值（除非产品明确选择安全优先并文档化）。
14. NHX 支持度类型、带引号物种名、只有物种树的 NHX 导出。

---

## 5. 环境与限制声明

- 本报告的所有 Web/前端结论均在本机 Node 20+ 环境复现或静态核对。
- **Rust 部分只做了静态审查**：本环境没有 `cargo`，无法执行 `cargo fmt/check/test/clippy`，也无法启动 Tauri 桌面窗口验证文件关联、原生保存对话框、Windows/macOS 行为。相关条目（L-14、Q-4、Q-5、Q-6、Q-7）需要 CI 或对应平台复验。
- 未修改任何源码或既有测试；临时复现脚本位于 `_build/`（gitignored）且已清理。
