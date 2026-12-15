# PhyloRecViewer 缺陷排查报告（严格复核版）

- 仓库：`PhyloRecViewer`（默认分支 `main`）
- 复核日期：2026-12-15
- 范围：`src/`（model / parser / layout / analysis / render / export / state / app）、`src-tauri/`、Web 版 service worker、CI 工作流
- 环境：Node.js 20+，`npm ci` 已执行；本机**没有 cargo/Rust 工具链**，Rust 与桌面壳只做静态审查，未运行 `cargo fmt/check/test/clippy`，也未启动 Tauri 窗口
- 本轮未修改任何产品源码。复核用的临时 vitest（31 个检查）运行通过后已删除，不进入仓库。

## 0. 复核结论与统计

| 项目 | 数量 | 说明 |
| --- | --- | --- |
| 确认存在 | **28** | 高 3 / 中 10 / 低 15；其中 L-14 仅静态确认，需 Unix 实机复验 |
| 误报 | **2** | L-4、Q-9；原报告判断有误，已撤回 |
| 撤回（无证据） | **1** | Q-6；无法证明第三方 schema 不兼容，不能算缺陷 |
| 描述需修正（不计缺陷） | **1** | Q-7；行为本身确认，但原报告把测试 helper 误写成 fixture，且命名空间合法性未证实 |
| 设计如此 / 不计缺陷 | **3** | Q-2、Q-3、Q-8 |
| 待平台 / CI 复验 | **2** | Q-4（release 竞态）、Q-5（Web 离线）；另 L-14 需 Unix 实机 |
| 合计 | **37** | 覆盖原报告的 3 高危 + 10 中 + 15 低 + 9 疑点 |

**基线质量门（本轮复跑）**：`npm test` 51 个测试文件 / 615 个测试全部通过；`npm run typecheck`、`npm run lint --max-warnings 0`、`npm run check:tracked` 均通过。

**验证方式**：

1. 逐条重读源码，核对文件、行号、调用链；
2. 能构造输入的，用临时 vitest 直接跑最小复现（解析 → 布局 → 导出 → 会话恢复）；
3. 导出尺寸/背景/图例用 `jsdom + buildDocSvg` 读取真实 SVG 属性；
4. Rust、Tauri、service worker、GitHub Actions 只做静态审查，并在条目中标注验证限度。

---

## 1. 高优先级（确认 3 条）

### H-1 键盘/菜单关闭标签页绕过未保存确认，单标签时把工作区重置为空白

- **复核结论**：确认存在。严重级别 **高** 合理（静默丢失编辑，且单标签会清空当前工作区）。
- **现象**
  - 标签栏 `×` 走 `requestClose`，会检查 `isDocDirty` 并 `window.confirm`。
  - `⌘/Ctrl+W` 走 `MenuBar` 的全局快捷键，`closeActive` 直接 `closeTab`，没有脏检查。
  - `Delete` 走 `App` 的全局快捷键；当焦点在 `body`/非交互区域时直接 `closeTab`，同样没有脏检查。焦点在画布（Canvas 根 `tabIndex=0`）或按钮/标签上时会被焦点守卫挡住，所以触发条件比原报告写的“画布空白处”更窄。
  - 菜单“关闭标签页”只在 `tabs.length > 1` 时可用，也直接 `closeTab`。
  - `closeTab` 在只剩一个标签时不是拒绝关闭，而是 `set({ ...blankDoc(), tabs: [blank], docs: {} })`，清空文档、注解、折叠、撤销历史。
- **最小复现**
  1. 打开 `src/samples/showcase.recphyloxml`，加一个注解（出现脏点）。
  2. 让焦点停在 `body`（刚加载完不要点画布），按 `Delete`；或直接按 `⌘/Ctrl+W`；或多标签时用“文件 → 关闭标签页”。
  3. 期望与 `×` 一样弹确认；实际直接关闭，单标签时变空白。
- **影响范围**：所有文档；单标签时等价于无确认放弃工作区。
- **根因**
  - `src/app/App.tsx:354-371`：`Delete` 直接 `s.closeTab(s.activeTabId)`。
  - `src/app/MenuBar.tsx:660-688`、`760-764`：`closeActive` 与菜单项直接 `closeTab`。
  - `src/app/TabBar.tsx:55-64`：唯一带 `window.confirm` 的关闭路径。
  - `src/state/store.ts:1189-1195`：单标签 `blankDoc()` 重置。
  - 文档本身也不一致：`docs/USER_MANUAL.md:254` 承诺未保存确认，`docs/USER_MANUAL.md:654` 又说 `Delete` 需要焦点在标签栏，但 `HelpOverlay` 和 `App` 已把它做成文档级快捷键。
- **修复建议**：所有关闭入口统一走 `requestClose(id)`；单标签也先确认；不要在确认前重置 `blankDoc`。
- **负责角色**：前端/交互 + 状态管理
- **验证依据**：代码路径核对；临时 vitest 直接调用 `closeTab`，确认单标签 `xml` 变为 `null`。未做真实键盘 E2E，但 `⌘/Ctrl+W` 的代码路径没有焦点限制，结论不受影响。

---

### H-2 恢复提示期间切换窗口/最小化/关闭窗口会删除崩溃恢复快照

- **复核结论**：确认存在。严重级别 **高** 合理（用户尚未选择，快照就被删除）。
- **现象**
  - 启动发现快照时，`main.tsx` 先设置 `pendingRestore`，随后 `startAutosave()` 并安装 `beforeunload/pagehide/visibilitychange`。
  - 此时 store 是空工作区；任一隐藏/卸载事件触发 `flushAutosave → writeAutosave`，`if (!st.xml && tabs.length === 0)` 删除 `localStorage` 快照。
  - 删除只排除“加载失败后已 pin 住”的快照，没有排除 `pendingRestore`。
  - 用户切到别的标签页/最小化后再回来点“恢复”，`restoreAutosave()` 因 `readItem(KEY)` 为空直接 `return false`，App 不提示，表现为静默失败。
- **最小复现**（临时 vitest）
  1. 加载文档并 `writeAutosave()` 得到合法快照；
  2. 清空工作区，重新写入该快照和时间戳；
  3. 设置 `pendingRestore`，调用 `writeAutosave()`；
  4. `localStorage.getItem(KEY) === null`。
- **影响范围**：崩溃恢复核心承诺，所有平台。提示期间按 `Esc` 是显式“start blank”，会主动删除快照，属于设计；但切窗口/最小化不应等同。
- **根因**
  - `src/state/autosave.ts:477-483`：空工作区删除 KEY，只检查 `hasUnrecoveredSnapshot()`。
  - `src/state/autosave.ts:704-722`：三个卸载/隐藏监听直接 `flushAutosave`。
  - `src/main.tsx:61-64`：先 `pendingRestore` 再启动自动保存。
- **修复建议**：`writeAutosave` 在 `pendingRestore != null` 时保留快照并直接返回；或把“存在待恢复快照”纳入删除守卫。增加 visibilitychange/pagehide 的回归测试。
- **负责角色**：状态管理/自动保存
- **验证依据**：临时 vitest 实测快照被删；`restoreAutosave` 无快照时静默返回的代码路径已核对。

---

### H-3 重命名标签页会改变节点 id 种子，会话/崩溃恢复后注解、折叠、按节点改名错位

- **复核结论**：确认存在。严重级别 **高** 合理（用户编辑静默失效；但触发条件包含“重命名 + 保存/恢复”，也可评为中高）。
- **现象**
  - 节点 id 由 `documentNamespace(fileName, xml)` 决定；`renameTab` 在活动标签上把 `fileName` 改成新标题；后台标签的 `SavedTab` 只保存 `title`，恢复时也用 `title` 作为解析种子。
  - 会话里的 `annotations`、`collapsed`、`labelOverridesById`、`compareCollapsed`、`compareSwapped` 都按旧 id 保存；重新解析后 id 全变。
  - 临时复现中旧 id `n86bjb4` 恢复后变为 `n1veet65`；`annotations` 仍保留旧键 `n86bjb4`，但没有任何节点使用它，注解在屏幕上消失。
- **最小复现**
  1. 打开 `a.recphyloxml`，给节点加注释、折叠、按节点改名；
  2. 重命名标签为 `My analysis`；
  3. 保存会话，关闭后恢复；
  4. 注解/折叠/按节点改名全部不再命中节点。
- **影响范围**：所有单文件文档的标签重命名；合并文档（`sourceFiles > 1`）不走该种子，不受影响。
- **根因**
  - `src/state/store.ts:1523-1527`：活动标签重命名写 `fileName: title`。
  - `src/state/store.ts:960-972`：`loadXml` 用 `fileName` 作为解析种子。
  - `src/session.ts:128-159`：`SavedTab` 只有 `title`，没有独立 `fileName`/`idSeed`。
  - `src/state/autosave.ts:231-236`：懒加载标签 `fileName: tab.title || null`。
  - `src/state/store.ts:1915-1928`：`materializeDoc` 用 `saved.title` 重新解析。
- **修复建议**：把“显示标题”和“id 种子/原始文件名”分开存储；`SavedTab` 增加稳定 `fileName`/`idSeed`，重命名只改显示标题。若必须改种子，需提供 id 迁移。
- **负责角色**：状态管理/会话
- **验证依据**：临时 vitest 完整走 `loadXml → setAnnotation → renameTab → serializeSession → restoreSessionData`，输出见上。

---

## 2. 中优先级（确认 10 条）

### M-1 比较视图启用 “Show only matches” 时，比较窗格基因节点被主文档 id 集合全部过滤

- **复核结论**：确认存在。严重级别 **中** 合理（屏幕与导出同时错误）。
- **现象/复现**：打开 A，Compare 载入 B（不同文件）；搜索匹配 A 的节点并勾选 “Show only matches”。B 窗格只剩物种树，所有基因节点/标签消失；导出 SVG/PNG 同样。
- **影响范围**：比较视图及比较图导出；嵌套视图已正确使用 `focusNested`，不受影响。
- **根因**
  - `src/app/App.tsx:226-247`：`ho` 只由 `focusPrimary` 构造，比较分支两个 pane 共用。
  - `src/app/App.tsx:718/755/774`：Canvas 的 `hideOutside` 同样使用主文档集合。
  - `src/app/App.tsx` 比较分支没有 `useFocusMatchesFor(compare, recon)`。
- **修复建议**：为比较窗格计算独立的 `focusCompare`，并传给 Canvas 与 `ExportPane.hideOutside`；增加双窗格导出测试。
- **负责角色**：前端/比较视图
- **验证依据**：临时 vitest 用两个不同命名空间的文档，`buildDocSvg` 两个 pane 共用 A 的 focus 集合，B 的 `bOnly`/`aOnly` 标签均未出现（B 的 `gene-layer` 为空）。

### M-2 比较窗格导出忽略 `compareGeneColors`，图例也用主配色；共享 defs 的 marker 存在次生串色

- **复核结论**：确认存在。严重级别 **中** 合理（颜色定制后出版图错误）。
- **现象**
  - 屏幕比较窗格使用 `compareGeneColors`（`App.tsx:755-778`）。
  - 导出 `buildDoc` 对两个 pane 都传 `geneColors`，`legendFor` 也只用 `geneColors`（`MenuBar.tsx:446-490`）。
  - 用户给比较窗格设置过颜色后，导出的 B 窗格与图例仍使用 A 的主调色板。
  - 次生问题：`buildDocSvg` 按 id 去重所有 pane 的 `<defs>`；marker 的 `fill` 取 pane 的 `geneColors`。一旦按窗格传不同颜色，只有一个 marker 定义，后一窗格会引用前一窗格的颜色。
- **最小复现**
  1. 比较 A/B，给 B 的某家族设不同颜色；
  2. 导出 SVG/PNG/HTML；B 的颜色与屏幕不一致。
  3. 临时 vitest 构造两个 pane 不同 `geneColors`：marker id 只有 `rpv-arrow-dark-R0-0`，fill 只有 `#ff0000`（第一窗格）。
- **影响范围**：比较视图的 SVG/PNG/PDF/HTML 导出与图例。
- **根因**：`src/app/MenuBar.tsx:446-490`；`src/export/exporters.ts:425-433`。
- **修复建议**：按 pane 传 `compareGeneColors` 给 B 与对应图例；合并 defs 时按 pane/颜色命名 marker id（或为每个 pane 保留独立 defs）。
- **负责角色**：导出/比较视图
- **验证依据**：代码路径 + 临时 vitest 的 marker 输出；当前菜单层“所有 pane 都传 `geneColors`”为静态确认。

### M-3 多家族导出图例被裁切/遮挡：整体高度未计入 per-pane 图例高度

- **复核结论**：确认存在。严重级别 **中** 合理（常见合并文档导出被裁切）。
- **现象**：`buildDocSvg` 只把 `panesBottom` 与共享图例高度计入画布，没有把每个 pane 自己的图例高度计入；多窗格时第一个图例还会压到第二个 pane。
- **量化（本轮实测，2 层物种树、默认样式、单 pane）**
  - 10 家族：画布高 497，图例底 458 → 刚好不裁；
  - 15 家族：画布高 497，图例底 558 → **裁 61px**；
  - 20 家族：画布高 497，图例底 658 → **裁 161px**；
  - 双 pane 时图例从 `cy` 开始绘制，但 `cy` 只增加 `titleH + ph + gap`，会与下一个 pane 重叠。
- **影响范围**：所有含图例的 SVG/PNG/PDF/HTML 导出；合并/比较/嵌套多家族文档最明显。
- **根因**
  - `src/export/exporters.ts:392-447`：`contentBottom = max(panesBottom, sharedLegendBottom)`，没有 `paneLegendBottom`。
  - `src/export/exporters.ts:418-424`：图例绘制位置 `cy + titleH`，不推进 `cy`。
- **修复建议**：记录 `paneLegendBottom = max(paneLegendBottom, cy + titleH + built.height)`，纳入 `contentBottom`，并在多 pane 时把图例高度计入下一 pane 的起点。
- **负责角色**：导出/渲染
- **验证依据**：临时 vitest 读取 `<svg height>` 与图例面板 `<rect height>`，结果见上。

### M-4 导出“白色/透明背景”失效；PNG/PDF/HTML 仍用主题背景

- **复核结论**：确认存在。严重级别 **中** 合理（出版图背景错误）。
- **现象**
  - Export 菜单提供 Theme/White/Transparent；手册也列出。
  - `renderPaneMarkup` 固定 `showBackground: true`，每个 pane 自带主题背景矩形；`buildDocSvg` 再叠加整体背景。
  - 深色主题选 White：外层白底被 pane 的深色矩形覆盖；选 Transparent：pane 仍不透明，只有 pane 间隙透明。
  - PNG 栅格化固定用 `doc.background ?? theme.background`；PDF 栅格回退固定 `theme.background`；HTML 页面固定 `theme.background`。
- **最小复现**：深色主题加载样本，Export 选 White/Transparent，导出 SVG/PNG。临时 vitest 中 `background="#ffffff"` 与 `null` 都仍存在 `fill="#111113"` 的 pane 矩形。
- **次生问题**：即使修好背景，Scene 标签描边/空心符号仍取 `theme.background`（`Scene.tsx:277-278/587/635/753`），白底会出现深色光晕，需要同时提供 halo 颜色。
- **根因**：`src/export/exporters.ts:340-350`、`453-457`、`606`、`736`、`764`。
- **修复建议**：`renderPaneMarkup` 按 `doc.background` 决定是否画 pane 背景；PNG 透明画布不填主题色；PDF/HTML 使用同一背景；Scene 增加背景/halo 覆盖。
- **负责角色**：导出/渲染
- **验证依据**：临时 vitest 枚举 `<rect fill>`；代码路径核对。

### M-5 自动保存触发字段与签名漂移

- **复核结论**：确认存在。严重级别 **中**（仅影响崩溃恢复的视图状态；手动保存会话不受影响）。
- **现象**
  - `PERSIST_KEYS` 缺少 `onlyMatches`、`compareSwapped`、`compareCollapsed`、`compareGeneColors`、`labelOverridesById`：单独改变不排定自动保存。
  - `eventFilter` 在触发列表，但 `workspaceSignature` 不包含它：定时器触发后被签名跳过。
  - 后台标签通过“应用到所有标签”改 `layoutOptions/renderOptions`，`inactiveTabs` 签名只比较 title/xml/collapsed/annotations/labelOverrides，也可能跳过。
- **最小复现**：加载文档并写基线快照；`startAutosave()` 后只改 `onlyMatches`，推进 2s，快照不变；只改 `eventFilter`，同样不变（后者是“定时器触发但签名跳过”）。
- **根因**：`src/state/autosave.ts:669-679`、`388-416`。
- **修复建议**：把会话结构体字段与 `PERSIST_KEYS`/签名统一为同一来源；至少补齐上述字段和 `eventFilter`，后台标签比较完整 per-tab 视图状态。
- **负责角色**：状态管理/自动保存
- **验证依据**：临时 vitest 两个场景均复现；代码字段列表已逐项核对。

### M-6 仅含 `D=N` 的 NHX 被误报“没有任何事件标记”，导致 CLI `check` 失败

- **复核结论**：确认存在。严重级别 **中** 合理（误导性诊断 + 自动化检查失败）。
- **现象**：判断“是否有事件标记”用 `flag(t.D)`，只认 `D=Y`；合法的全 `D=N` 文件被当成“无任何标记”。本程序导出的纯 speciation NHX 正是这种文件。
- **最小复现**
  ```text
  (A[&&NHX:S=A:D=N],B[&&NHX:S=B:D=N])R[&&NHX:S=R:D=N];
  ```
  解析警告包含 `This NHX file carries no event markers at all (no D=, L=, BO=, BC= or TB=)...`。`scripts/cli.ts:192` 对任意 parser warning 设 `process.exitCode=1`，因此 `check` 非零退出。
- **影响范围**：NHX 导入警告、CLI 自动化、全 speciation 的第三方 NHX。
- **根因**：`src/parser/nhx.ts:324-331`、`346-351`。
- **修复建议**：用 `Object.hasOwn(t, "D")`/键存在判断，而不是 `flag(t.D)`；或只在完全没有 D/L/BO/BC/TB 键时警告。
- **负责角色**：解析器/NHX
- **验证依据**：临时 vitest 直接解析上述输入，确认误报；CLI 退出码为静态核对。

### M-7 NHX 导出伪造缺失物种/供体；未放置根导出后无法重开

- **复核结论**：确认存在。严重级别 **中**（科学数据被静默改写 + 往返失败；触发需要不完整输入）。
- **三条最小复现（均已跑通）**
  1. **未放置叶子被写到祖先物种**：根 `S=R`、叶子 `x` 无 speciesLocation；导出 `x[&&NHX:S=R:D=N]`，重导入后 `x.speciesId === "R"`（原为 `""`）。
  2. **未放置根无法重开**：根 `<speciation/>` 无物种；导出后内部根没有 `S=`；`parseNhxReconciliation` 抛出实际消息：`NHX internal nodes lack species (S=) annotations, so the species tree cannot be reconstructed from this file. ...`（原报告写成 `lack S=`，需修正）。
  3. **缺失 donor 被写成父物种**：`<transferBack destinationSpecies="A"/>` 无 donor；导出 `TB=<父物种>|A`，重导入多出 donor。
- **影响范围**：NHX 往返；缺物种/缺 donor 的不完整但本程序能打开的 recPhyloXML；NHX 丢失披露未覆盖这些“伪造”。
- **根因**：`src/export/newickExport.ts:38-51`（所有节点向上找祖先）、`73-74`（donor 回退父物种）；`src/export/recPhyloXmlExport.ts:115-148`（未披露）。
- **修复建议**：只对“内部节点”补 S，不对叶子伪造；未放置根应拒绝导出或在 NHX 中保留可识别的缺失标记并警告；缺失 donor 保留缺失/`?`，不要用父物种；把这些写入 `nhxExportLosses`。
- **负责角色**：解析器/导出
- **验证依据**：临时 vitest 三条均复现；错误消息以实际输出为准。

### M-8 标签字号/角度/偏移/改名不参与布局边界，特定组合会裁切

- **复核结论**：确认存在。严重级别 **中**；但原复现描述需修正：默认旋转/居中时，30–40 字符不一定裁切，需更长 CJK 或调整角度/偏移。
- **现象**
  - 布局底部预留只读 `LayoutOptions.labelFontPx`（默认 12），实际字号来自 `RenderOptions.speciesLabelStyle.size`（UI 6–28）；没有任何同步代码。
  - 预留公式按“每字符约 6px、默认 12px”估算；CJK 实际约 1em/字符；角度 0 横排时文字向水平方向延伸，但宽度只留 margin；offset 最大 140；按节点改名/长文本不参与。
  - 布局 memo 不依赖 label 样式，调整字号/角度后不重算边界。
- **最小复现**：40 个 CJK 字符的物种名 + 字号 28，旋转/居中标签半宽约 560px，而底部可用约 488px（margin 48 + labelSpace 440），底部被裁；临时 vitest 用 120 字符验证：画布高 1061、叶 y=93、底部 968、半宽 1680。另一个更直观的复现是角度设为 0（横排），长标签会超出右侧 viewBox。
- **影响范围**：屏幕 fit 与所有导出；长 CJK、角度 0、offset 140、按节点改名最明显。
- **根因**：`src/layout/options.ts:24-36`（注释承认不同步会裁切）、`src/layout/index.ts:163-175`、`src/app/Sidebar.tsx:262-268`、`src/app/App.tsx:199-203`。
- **修复建议**：把 `labelFontPx` 与 `speciesLabelStyle.size` 同步；布局边界按实际 style 计算（字号、角度、offset、按 id/文本的 label override），或提供“重新布局”动作；横排标签单独计算横向宽度。
- **负责角色**：布局/渲染
- **验证依据**：临时 vitest 数值 + 全仓库 `labelFontPx` 搜索；grep 未发现任何赋值点。

### M-9 外部物种树不进入会话/自动保存，nested/compare 也不使用

- **复核结论**：确认存在。严重级别 **中** 合理（受支持的 NHX 工作流在会话恢复后不可用）。
- **现象**
  - “先 Load species tree 再打开内部无 S= 的 NHX”可以正常工作。
  - `externalSpeciesTree` 只是内存 store 字段；`SessionData`/`SavedTab` 没有该字段。
  - 重新打开会话时 `loadXml` 在无外部物种树的情况下解析 NHX，直接进入错误面板。
  - `loadNestedXml`/`loadCompareXml` 只调用 `parseReconciliation`，没有 external species 参数；同一文件放入嵌套/比较层失败。
- **最小复现**：物种树 `((A,B),C);` + NHX `(a[&&NHX:S=A],b[&&NHX:S=B])r;`（内部 r 无 S）可带 external 解析；不带 external 抛 `NHX internal nodes lack species (S=)...`；会话 JSON 无 `externalSpeciesTree` 键。
- **根因**：`src/state/store.ts:281/915/1551`；`src/state/store.ts:531`；`loadNestedXml`/`loadCompareXml`；`src/session.ts:128-159`。
- **修复建议**：会话/自动保存持久化外部物种树及其名称，并在 nested/compare 解析时传入；若暂不支持 session，UI 应明确提示。
- **负责角色**：状态管理/解析
- **验证依据**：临时 vitest 实测 external 解析成功、无 external 失败、会话字段缺失。

### M-10 活动标签为空白时“保存会话”静默失败

- **复核结论**：确认存在。严重级别 **中低**（不是数据损坏，但保存动作无反馈、后台文档无法存为会话）。
- **现象/复现**：打开 A → File → New document（活动空白，A 在后台）→ `⌘/Ctrl+S`。菜单项因 `panes.length > 0` 为 false 而禁用；快捷键仍调用 `saveSession`，`sessionDataOfStore()` 因 `!st.xml` 返回 null，直接 `return`，无提示。
- **根因**：`src/state/autosave.ts:159-161`；`src/app/MenuBar.tsx:400-413`、`753-756`。
- **修复建议**：会话构建从 `tabs`/`docs` 判断是否有内容，而不是只看活动 `xml`；菜单启用条件改为“工作区有任意文档”；无内容时给 toast。
- **负责角色**：状态管理/会话
- **验证依据**：临时 vitest 实测 `newTab()` 后 `sessionDataOfStore()` 为 null，而后台标签存在。

---

## 3. 低优先级（确认 15 条）

| ID | 现象 / 最小复现 | 根因与修复 | 验证依据 |
| --- | --- | --- | --- |
| L-1 | NHX 只写 `B=95`，重导入 `support.type` 从 bootstrap 变 `unknown`，UI 前缀从 `B=` 变 `S=`。 | `newickExport.ts:81`；`nhx.ts:251-256`。NHX 无标准类型字段，至少在 `nhxExportLosses` 披露，或写自有扩展键。 | 临时 vitest 实测 bootstrap → unknown。 |
| L-2 | 物种名本身是 `"A"`/`'B'` 时，`S="A"` 重导入被 `unquote` 剥成 `A`。 | `newickExport.ts` 的 S 编码不转义引号；`nhx.ts:70-81` 无条件剥成对引号。修复：编码时转义/加标记，解析只剥转义过的引号。 | 临时 vitest 实测 `"A"` → `A`。 |
| L-3 | 含负 branch length / timeSlice 的 CSV 出现 `'-2`、`'-3`，pandas/R 读成字符串。 | `stats.ts:260-265` 的公式注入防护对所有 `-` 开头单元格生效；应对有限数值豁免，只处理 `=`、`+`、`@`、制表/回车和“数字后跟运算符”的文本。 | 临时 vitest 实测 `'-2`/`'-3`。 |
| L-5 | `unknownSpecies` 没有 `nodeIds`，检查面板无法定位。 | `validate.ts:140` 只 `push(..., name)`；应把引用该物种的节点 id 一起收集。 | 临时 vitest `issue.nodeIds === []`。 |
| L-6 | 文件中间出现 U+FFFD 时 `detectEncodingProblem` 返回 null；Latin-1 拖入 Web 版可静默乱码。 | `formats.ts:170-185` 只检查开头 `^\uFFFD` 和 NUL。修复：全文件/采样检查 U+FFFD 比例并警告。 | 临时 vitest 实测 `abc\uFFFDdef` → null。 |
| L-7 | 只有 `spTree`、没有 `recGeneTree` 的文档仍可导出 NHX，结果 `"\n"`，重开失败。 | NHX 菜单只禁用 `!recon`（`MenuBar.tsx:920-922`）；`reconToNhx` 对空树 join。修复：无 gene tree 时禁用/警告。 | 临时 vitest 实测 `trim() === ""`。 |
| L-8 | 注释编辑器允许换行，但 `renderAnnotations` 用单个 `<text>`，SVG 默认空白处理把换行折叠为空格；长注释也不扩宽画布。 | `Scene.tsx:1254-1286`；`AnnotationEditor.tsx:72-83`。修复：按 `\n` 拆 `tspan` 并计入边界。 | 代码/渲染规范静态确认；未做浏览器像素级对比。 |
| L-9 | 检查器“定位”比较/嵌套节点时只居中，不出定位环。 | `NodeInspector.tsx:165` 的 `locateGene(g.id)` 不带 pane；`Canvas.tsx:395-401` 会居中匹配 pane，`437-441` 只给 primary 描边。修复：locate 带 pane，或所有窗格绘制描边。 | 代码静态确认。 |
| L-10 | 保存会话后后台标签仍显示脏点，关闭时再次确认。 | `store.ts:1509-1510` 只把活动 `editSeq` 写入 `savedSeq`；`MenuBar.tsx:409-413` 的注释说“保存即干净基线”。修复：保存会话时把所有被写入的标签标干净。 | 代码静态确认；无运行时 E2E。 |
| L-11 | PNG 像素估算只用 `panes[0]` 且不含图例；72 DPI 被 `Math.max(1, dpi/96)` 夹到 96 且不提示。 | `MenuBar.tsx:697-706`；`exporters.ts:110-112`、`494-499`（只在 effective<requested 时提示）。 | 代码静态确认；72 的 scale=1、pHYs=96 已核对。 |
| L-12 | `speciesLocation=""` 会阻止 `transferBack.destinationSpecies` 回退，节点保持无物种；NHX 解析对空 S 用 `||` 回退，语义不一致。 | `recphyloxml.ts:615-618` 用 `??`；`nhx.ts:84-89` 用 `||`。修复：统一“空字符串=缺失”的语义。 | 临时 vitest `speciesId === ""`。 |
| L-13 | 多窗格 pane 标题宽度不参与画布宽度，长文件名/标题被裁。 | `exporters.ts:392-410` 绘制标题，`444-447` 的 `maxRowEnd` 不含标题；用 `estimateTextWidth` 或测量后扩展宽度。 | 临时 vitest 200 字符标题估算超出 width。 |
| L-14 | Tauri 覆盖保存按 0644 创建临时文件（受 umask 影响，通常放宽为 group/other 可读）；临时文件仅 `<path>.tmp-<pid>` + `create_new`，崩溃残留/并发保存会失败；未 fsync 父目录。 | `src-tauri/src/lib.rs:336-372`。修复：保留原 mode（或按 umask 创建）、随机临时名、Unix 上 rename 后 fsync 父目录。 | **仅静态审查**；无 cargo，未实机验证。 |
| L-15 | 未命名物种显示/导出 `␟auto_N`，用户可见内部合成名，导出后变成真实名字。 | `recphyloxml.ts:449-454`；Scene 直接使用 `n.name`；导出直接写 name。修复：内部 key 与显示名分离，显示“—/未命名”，导出前排除合成名或加警告。 | 临时 vitest `auto_` 出现在解析结果和 recPhyloXML 导出。 |
| L-16 | 一个节点有多个目的地不同的 `transferBack` 时，校验用节点 `speciesId` 而非每条 arrival 的 `destinationSpecies`，漏报/误报方向错误。 | `validate.ts:201-229`；`computeTransfers` 使用 `recipientOf(arrival,node)`。临时样例：物种 Root→A→D/X，donor 在 D，arrival 依次 X、A；`g.speciesId=X`，校验对 A 也用 X，漏掉“进入祖先 A”的 `transferBackwardsInTime`，而统计边是 D→A。修复：逐条用 `arr.destinationSpecies ?? g.speciesId`，selfLoop 也逐条判断。 | 临时 vitest：`computeTransfers` 含 recipient A，`checkConsistency` 无 `transferBackwardsInTime`。 |

> 以上 15 条复核严重级别均为**低**：L-14 仅静态确认；L-8/L-9/L-10/L-11 为代码路径静态确认；其余均有临时运行时复现。L-16 虽为真实逻辑错误，但输入较窄、影响是校验漏报，按低处理。

---

## 4. 误报 / 撤回

### L-4（误报）负 time slice 归入“负分支长度”

- **原结论**：负 time slice 使用 `negativeBranchLength` 码，标题/说明只提 branch length。
- **复核结论**：**不存在**。实际 i18n 名称是 `Negative / non-finite values`（中文“负值 / 非有限值”），说明明确包含 “branch length or time slice”（`src/i18n.ts:990-991`、`1451-1452`）；同一个码覆盖两类数值是合理设计。临时测试也确认示例文本包含 `time slice`。
- **处理**：从缺陷清单移除，不计入统计。

### Q-6（撤回）`branch_length` 属性形式导致第三方工具不兼容

- **原结论**：猜测第三方只读子元素。
- **复核结论**：**无证据**。本程序解析属性与子元素两种形式；仓库 fixture 固定了子元素形式，说明 schema 文档承认这种写法，但没有证据表明第三方工具只读子元素。离线环境无法用第三方工具实测。不能作为缺陷保留。
- **处理**：撤回，不计入统计；如后续拿到具体工具复现，再单独立项。

### Q-9（误报）会话未保存 `sampleId` 导致样例标签不随语言切换

- **原结论**：恢复后样例名称不再本地化。
- **复核结论**：**不存在用户可见影响**。`sampleId` 在 `src/app/` 中没有读取点（grep 仅在 store 内出现），样例名称本地化不依赖会话恢复；会话确实没有该字段，但这是未使用字段，不构成缺陷。
- **处理**：从疑点移除，不计入统计。

---

## 5. 设计如此 / 不计缺陷

### Q-2 优化器不把“内部物种自身是 donor/recipient”的祖先纳入候选

- **复核结论**：**设计如此**。`src/layout/optimize.ts` 明确注释 “aggregate is strictly descendant-based: an internal node counts as involved only through its children, never through its own id”；这是有意的候选收缩。没有构造出“因此产生明显更差结果”的案例；且 UI 只承诺 heuristic，不承诺最优。**不计缺陷**。

### Q-3 纯 Newick 多树文件只为第一棵树建立物种树，后续树未放置

- **复核结论**：**设计限制**。解析器确实只取第一棵树的物种树，并给出“打开多棵树”的警告，建议一次打开一棵；第二棵树全部 unknown 是这一限制的直接结果。**不计缺陷**，可在手册中写明。

### Q-8 撤销回到保存点后仍显示脏点

- **复核结论**：**设计取舍**。`undo/redo` 不调整 `editSeq`（`store.ts:1621-1649`），所以“编辑后全部撤销”仍 dirty。对“保存基线”的常见编辑器语义来说不理想，但不是数据错误；**不计缺陷**，可作为 UX 改进项。

---

## 6. 待平台 / CI 复验

### Q-4 三平台 `release.yml` 并发创建同一 draft release

- **复核结论**：**静态疑点，待 CI 复验**。三个 matrix job 同时用同一 `tagName` 调 `tauri-action`，理论上存在同时创建 draft release 的竞态；但 `tauri-action` 可能内部做了“已存在则复用”的处理，本地无法验证。**不计入确认数**。
- **位置**：`.github/workflows/release.yml:113-160`。
- **建议**：用一个 job 先创建 release，其余 job 用 `releaseId` 上传；或加 `concurrency`/串行发布。打 tag 实跑一次即可确认。

### Q-5 Web“首次加载后离线可用”与 service worker 实现不一致

- **复核结论**：**静态确认行为，跨浏览器待复验**。`public/sw.js` 在 `load` 后注册、`install` 不预缓存；首次在线加载的 HTML/JS 没有被 SW 写入 Cache Storage，因此断开网络后重新加载通常不能保证离线（取决于 HTTP 缓存）。SW 自己的注释写的是 “second visit works offline”，与手册 `docs/USER_MANUAL.md:724` 的 “Offline after first load” 不一致。
- **位置**：`public/sw.js:1-24`、`src/main.tsx:82-101`、`docs/USER_MANUAL.md:724`。
- **建议**：`install` 中预缓存入口与静态资源，或把手册改为“第二次在线加载后”；在真实浏览器/离线模式下复验。
- **不计入确认数**（跨平台行为未实测）。

### Q-7 `recsyswiki` 命名空间触发不匹配警告

- **复核结论**：**描述需修正，不计缺陷**。原报告说“仓库 fixture 使用该命名空间”，实际 fixture 没有该命名空间；使用它的是 `src/cross-module-invariants.test.ts:79` 的测试 helper。解析器对任何非 `http://www.recg.org` 的 `xmlns` 都会警告（已用临时测试确认），但该命名空间是否为历史合法值未能证实，因此不能判定为误报或缺陷。
- **位置**：`src/parser/recphyloxml.ts:297-309`；`src/cross-module-invariants.test.ts:79`。
- **建议**：确认 recPhyloXML 历史命名空间；若 `recsyswiki` 合法，应加入白名单；否则把原疑点撤回。

---

## 7. 按修复归属分组

### A. 前端 `src/`（浏览器版与 Tauri 共用）

**状态/会话/自动保存**
- H-1（关闭确认）
- H-2（恢复期快照删除）
- H-3（重命名改变 id 种子）
- M-5（自动保存字段漂移）
- M-9（外部物种树未持久化）
- M-10（空活动标签保存会话）
- L-10（后台标签脏点）

**比较/交互**
- M-1（比较窗格 only-matches）
- M-2（比较配色/图例）
- L-9（检查器定位 pane）

**解析器/数据完整性**
- M-6（D=N 误报）
- M-7（NHX 伪造物种/donor）
- L-1（support 类型）
- L-2（引号物种名）
- L-6（编码检测）
- L-12（空 speciesLocation）
- L-15（auto 名）
- L-16（多 arrival 校验）

**导出/渲染/布局**
- M-3（图例高度）
- M-4（背景）
- M-8（标签边界）
- L-7（空 NHX）
- L-8（多行注释）
- L-11（PNG 估算/72 DPI）
- L-13（标题宽度）

**分析**
- L-3（CSV 负数）
- L-5（unknownSpecies 定位）

### B. 桌面壳 / 构建发布

- L-14（Tauri 原子保存权限/临时名/fsync）——`src-tauri/src/lib.rs`
- Q-4（release 三平台 draft 竞态）——`.github/workflows/release.yml`
- Q-5（service worker 离线与手册）——`public/sw.js`、`src/main.tsx`、`docs/USER_MANUAL.md`

> 说明：Q-2/Q-3/Q-8 为设计取舍，不进入修复清单；L-4/Q-6/Q-9 为误报/撤回，不进入修复清单；Q-7 待确认命名空间合法性。

---

## 8. 复核后的严重级别调整说明

- **H-1**：保持高。`⌘/Ctrl+W` 没有焦点限制，且单标签 `blankDoc` 直接清空。
- **H-2**：保持高。快照删除发生在用户选择之前。
- **H-3**：保持高，但注明触发条件（重命名 + 会话/崩溃恢复）；若团队按“可重新添加的注解”评估，可降为中高。
- **M-10**：从“中低”保留，不升为中；它是保存无反馈，不是数据损坏。
- **L-16（原 Q-1）**：按低处理；真实逻辑错误，但需要“同一节点多条不同目的地 arrival”这一较窄输入，影响是校验漏报而非绘图错误。
- **L-4/Q-6/Q-9**：降为误报/撤回，不再占用缺陷编号。
- **Q-2/Q-3/Q-8**：保留为设计说明，不计入缺陷数。

---

## 9. 环境与验证限度

- 所有 `src/` 的运行时结论均由临时 vitest（jsdom）或 `jsdom + buildDocSvg` 实际执行；临时测试 31 项全部按“复现缺陷行为”的断言通过，随后删除。
- `src-tauri/src/lib.rs`、`.github/workflows/release.yml`、`public/sw.js` 只做静态审查：本环境没有 cargo，无法执行 Rust 检查或启动 Tauri；无法在真实浏览器做离线复验；无法触发 GitHub Actions。
- 没有修改任何产品源码；本报告是唯一新增文件。

---

## 10. 最终统计

| 统计项 | 数量 | 条目 |
| --- | --- | --- |
| **确认存在** | **28** | 高 3：H-1、H-2、H-3；中 10：M-1～M-10；低 15：L-1、L-2、L-3、L-5～L-16 |
| **误报** | **2** | L-4（负 time slice 分类）、Q-9（sampleId 影响） |
| **撤回（无证据）** | **1** | Q-6（branch_length 第三方兼容） |
| **描述需修正、不计缺陷** | **1** | Q-7（recsyswiki 命名空间；原证据写错） |
| **设计如此、不计缺陷** | **3** | Q-2（优化器候选）、Q-3（多树 Newick）、Q-8（撤销后仍 dirty） |
| **待平台 / CI 复验** | **2** | Q-4（release 竞态）、Q-5（Web 离线） |
| 合计覆盖 | **37** | 3 高危 + 10 中 + 15 低 + 9 疑点 |

**修复归属清单**

- **前端 `src/`（A 组）**：H-1、H-2、H-3、M-1～M-10、L-1～L-3、L-5～L-13、L-15、L-16。
- **桌面壳 / 构建发布（B 组）**：L-14（Tauri 原子保存）、Q-4（release）、Q-5（service worker/离线）。
- **不进入修复清单**：L-4、Q-6、Q-9 为误报/撤回；Q-2、Q-3、Q-8 为设计取舍；Q-7 待确认命名空间合法性。

> L-14 已计入确认数，但仅静态审查，需在 Unix 实机确认权限与临时文件行为。
