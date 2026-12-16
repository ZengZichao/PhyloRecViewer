import { defaultLayoutOptions, type LayoutOptions } from "./layout";
import { defaultRenderOptions, type LabelStyle, type RenderOptions } from "./render/options";
import type { ThemePref } from "./render/theme";

/**
 * Session schema version this build writes; bump when the stored shape changes.
 * v2 adds the compare-pane view state (mirror/collapse/colors), the by-node
 * label renames, `onlyMatches`, and per-tab layout/render options. v3 records
 * the parse-time id seed of every tab and the externally provided species tree,
 * so a renamed tab keeps its node ids and a leaf-only NHX document can still be
 * parsed after a restore. Older files still load: every v2/v3 field is optional
 * and defaults sanely.
 */
export const CURRENT_SESSION_VERSION = 3;

/**
 * Parse-time namespace seeds for a document that has no name. Node ids hash
 * this string (model/stableId.ts), so each value is load-bearing for every
 * session written by an earlier build and must never be displayed: a nameless
 * document is labelled from the dictionary instead (`untitledTab`, pane tags).
 * `title` and `fileName` are deliberately ONE value: the same nameless document
 * is restored either as the session's front document (`fileName`, via `loadXml`)
 * or as a background tab (`title`, via `materializeDoc`), and two seeds would
 * give it two id sets, so merely switching tabs between saves would orphan its
 * persisted collapse / swap / annotation sets. Ids must not depend on the
 * document's role.
 */
export const PARSE_SEEDS = {
  /** `SavedTab.title`: a restored tab that carried no name, front or background. */
  title: "session",
  /** `SessionData.fileName`: the front document of a nameless session. */
  fileName: "session",
  /** `nestedName`: the nested (host) layer loaded without a file name. */
  nestedName: "nested",
  /** `compareName`: the compare layer loaded without a file name. */
  compareName: "compare",
} as const;

/** A session field that holds a document / layer / tab name. */
export type NameField = keyof typeof PARSE_SEEDS;

/** Read a stored namespace seed. Unlike a NAME it is never "no name": it is an
 *  opaque string the ids were hashed from, so it is kept verbatim (an older
 *  build could legitimately have hashed a placeholder word). */
function readSeed(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}

function sanitizeExternalSpeciesTree(v: unknown): { name: string; text: string } | null {
  const r = asRecord(v);
  if (!r || typeof r.text !== "string" || r.text.trim() === "") return null;
  return { name: typeof r.name === "string" ? r.name : "", text: r.text };
}

/** Seeds an earlier build hashed per role before `title` and `fileName` were
 *  unified (it used `"tab"` for a nameless tab title). Read back as no name like
 *  the seed itself, but never hashed again: one nameless document, one namespace. */
const SUPERSEDED_SEEDS: Record<NameField, readonly string[]> = {
  title: ["tab"],
  fileName: [],
  nestedName: [],
  compareName: [],
};

/**
 * Read one name field back out of a session document, turning every spelling of
 * "no name" into null so the localized label is shown: a missing field, the
 * EMPTY STRING a build that never normalized one persisted, that field's own
 * placeholder seed (`"fileName": "session"`, `"title": "session" / "tab"`,
 * `"nestedName": "nested"`, `"compareName": "compare"`) and the superseded seed
 * of `SUPERSEDED_SEEDS`.
 * Cost, accepted deliberately: a document really opened from a file named
 * exactly that field's placeholder (no extension) now shows the localized
 * label - hence exact whole-string compares against that field's own seeds,
 * never substring or case-insensitive. Node ids are untouched: the seed still
 * reaches the parser (PARSE_SEEDS above), which is what keeps them stable.
 */
function readName(field: NameField, value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  return value === PARSE_SEEDS[field] || SUPERSEDED_SEEDS[field].includes(value)
    ? null
    : value;
}

/**
 * A saved session holds everything needed to reproduce a drawing offline: the
 * source file(s) plus all view state (options, theme, swaps, collapses,
 * per-tree colors). It is a plain JSON document.
 */
export interface SessionData {
  version: number;
  fileName: string | null;
  /** The parse-time namespace seed the document's node ids were hashed from
   *  (v3). Absent in older files: then the name field is the seed, exactly as
   *  those builds derived it. */
  idSeed?: string | null;
  xml: string;
  /** For a document built by merging several files, the full source list, so the
   *  merged result can be rebuilt on restore.
   *  Single-file documents omit this field. */
  sourceFiles?: { name: string; text: string }[] | null;
  nestedName?: string | null;
  nestedXml?: string | null;
  /** Alternative reconciliation of the same family, for compare mode. */
  compareName?: string | null;
  compareXml?: string | null;
  /** Separately provided species tree (Newick) the document was opened against
   *  (v3): without it a NHX gene tree whose internal nodes carry no S= cannot
   *  be parsed again after a restore. */
  externalSpeciesTree?: { name: string; text: string } | null;
  layoutOptions: LayoutOptions;
  renderOptions: RenderOptions;
  themeId: ThemePref;
  swapped: string[];
  /** The same mirror set for the nested (host) drawing, kept separate from `swapped` above. */
  nestedSwapped: string[];
  /** Mirror set of the compare pane (v2). */
  compareSwapped?: string[];
  collapsed: string[];
  /** Collapsed subtrees of the compare pane (v2). */
  compareCollapsed?: string[];
  geneColors: Record<number, string>;
  /** Family colors of the compare pane (v2). */
  compareGeneColors?: Record<number, string>;
  /** User notes on gene nodes, keyed by node id. */
  annotations?: Record<string, { text: string; color: string }>;
  /** User renames of species/gene labels, keyed by original label text. */
  labelOverrides?: Record<string, string>;
  /** User renames keyed by NODE ID, renaming one of several same-named labels (v2). */
  labelOverridesById?: Record<string, string>;
  /** Snapshot of the other, inactive tabs; the fields above are the
   *  active tab. */
  tabs?: SavedTab[];
  /** Index of the tab snapshot that is active when the session is saved, counted
   *  over the WHOLE tab bar (`0` = first, `tabs.length` = last). The autosave
   *  writer and the session writer both emit it, and both restore paths re-insert
   *  the front document there. Files without it simply come back with the active
   *  tab first. */
  activeTabIndex?: number;
  /** Search & filter criteria; absent means the defaults. */
  searchQuery?: string;
  searchRegex?: boolean;
  /** "Show only matches" flag (v2). */
  onlyMatches?: boolean;
  eventFilter?: { speciation: boolean; duplication: boolean; loss: boolean; transfer: boolean; leaf: boolean };
  familyFilter?: number[] | null;
  confidenceMin?: number;
  confidenceMax?: number;
}

/** One inactive document tab inside a saved session. */
export interface SavedTab {
  title: string | null;
  /** Namespace seed the tab's node ids were hashed from (v3); absent = use the
   *  title, which is what builds before seeds were recorded did. */
  idSeed?: string | null;
  xml: string;
  /** Source files of a merged-document tab. */
  sourceFiles?: { name: string; text: string }[] | null;
  nestedName?: string | null;
  nestedXml?: string | null;
  compareName?: string | null;
  compareXml?: string | null;
  /** Per-tab layout options (v2); absent = app defaults. */
  layoutOptions?: LayoutOptions;
  /** Per-tab render/style options (v2). */
  renderOptions?: RenderOptions;
  swapped: string[];
  nestedSwapped: string[];
  compareSwapped?: string[];
  collapsed: string[];
  compareCollapsed?: string[];
  geneColors: Record<number, string>;
  compareGeneColors?: Record<number, string>;
  annotations?: Record<string, { text: string; color: string }>;
  labelOverrides?: Record<string, string>;
  labelOverridesById?: Record<string, string>;
  /** Search & filter criteria. */
  searchQuery?: string;
  searchRegex?: boolean;
  onlyMatches?: boolean;
  eventFilter?: { speciation: boolean; duplication: boolean; loss: boolean; transfer: boolean; leaf: boolean };
  familyFilter?: number[] | null;
  confidenceMin?: number;
  confidenceMax?: number;
}

/**
 * The tab snapshot of a workspace, optionally carrying - as a plain array
 * property, never as serialized data - where the FRONT tab sits among them
 * (`SessionData.activeTabIndex`).
 *
 * Callers that assemble a `SessionData` by hand (the menu's "Save session", the
 * crash-recovery writer) receive the field from `savedTabsOfStore()`, and
 * `restoreTabs()` reads it off the array `parseSession()` hands back, so no call
 * site has to remember to pass an index. `JSON.stringify` serializes arrays by
 * index only, so the property cannot leak into the file.
 */
export type SavedTabsSnapshot = SavedTab[] & { activeTabIndex?: number };

/** Read the tab-order hint off an array of saved tabs. */
export function tabsActiveTabIndex(tabs: SavedTab[] | undefined): number | undefined {
  const v = (tabs as SavedTabsSnapshot | undefined)?.activeTabIndex;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : undefined;
}

export function serializeSession(data: SessionData): string {
  const activeTabIndex =
    data.activeTabIndex ?? tabsActiveTabIndex(data.tabs);
  return JSON.stringify({ ...data, activeTabIndex }, null, 2);
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function asNumber(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

/** Numeric fields of LayoutOptions, with the ranges the UI itself offers. */
const LAYOUT_NUMBER_RANGES: Record<string, [min: number, max: number]> = {
  levelHeight: [20, 400],
  geneGap: [2, 100],
  speciesThickness: [4, 200],
  speciesGap: [0, 200],
  margin: [0, 500],
  labelFontPx: [4, 200],
};

function sanitizeLabelStyle(v: unknown, fallback: LabelStyle): LabelStyle {
  const r = asRecord(v) ?? {};
  const align = r.align;
  return {
    size: asNumber(r.size, fallback.size, 4, 72),
    bold: asBool(r.bold, fallback.bold),
    italic: asBool(r.italic, fallback.italic),
    angle: asNumber(r.angle, fallback.angle, -180, 180),
    offset: asNumber(r.offset, fallback.offset, -100, 300),
    align:
      align === "left" || align === "center" || align === "right" || align === "auto"
        ? align
        : fallback.align,
  };
}

/** Merge an (untrusted) raw object onto the defaults, keeping only known keys
 *  whose values are sane. A session file is a JSON document that travels between
 *  machines, so a corrupted or deliberately crafted options block must never
 *  reach the layout engine. */
export function sanitizeLayoutOptions(v: unknown): LayoutOptions {
  const r = asRecord(v) ?? {};
  const out: LayoutOptions = { ...defaultLayoutOptions };
  for (const [key, [min, max]] of Object.entries(LAYOUT_NUMBER_RANGES)) {
    (out as unknown as Record<string, number>)[key] = asNumber(r[key], defaultLayoutOptions[key as keyof LayoutOptions] as number, min, max);
  }
  out.alignTips = asBool(r.alignTips, defaultLayoutOptions.alignTips);
  out.midwayDuplication = asBool(r.midwayDuplication, defaultLayoutOptions.midwayDuplication);
  out.useBranchLengths = asBool(r.useBranchLengths, defaultLayoutOptions.useBranchLengths);
  out.layoutMode = r.layoutMode === "tidy" ? "tidy" : "rectangular";
  return out;
}

export function sanitizeRenderOptions(v: unknown): RenderOptions {
  const r = asRecord(v) ?? {};
  const out: RenderOptions = { ...defaultRenderOptions };
  out.curved = asBool(r.curved, defaultRenderOptions.curved);
  out.geneThickness = asNumber(r.geneThickness, defaultRenderOptions.geneThickness, 0.5, 10);
  out.speciesOpacity = asNumber(r.speciesOpacity, defaultRenderOptions.speciesOpacity, 0, 1);
  out.symbolSize = asNumber(r.symbolSize, defaultRenderOptions.symbolSize, 2, 30);
  out.showGeneLabels = asBool(r.showGeneLabels, defaultRenderOptions.showGeneLabels);
  out.showInternalGeneNames = asBool(r.showInternalGeneNames, defaultRenderOptions.showInternalGeneNames);
  out.showSpeciesLabels = asBool(r.showSpeciesLabels, defaultRenderOptions.showSpeciesLabels);
  out.showEvents = asBool(r.showEvents, defaultRenderOptions.showEvents);
  out.showSupport = asBool(r.showSupport, defaultRenderOptions.showSupport);
  out.speciesGradient = asBool(r.speciesGradient, defaultRenderOptions.speciesGradient);
  out.showSpeciesCladeNames = asBool(r.showSpeciesCladeNames, defaultRenderOptions.showSpeciesCladeNames);
  out.fullLabels = asBool(r.fullLabels, defaultRenderOptions.fullLabels);
  // Clamp transfer-bow to the on-screen slider domain [0, 0.5] (Sidebar), so a
  // hand-edited session cannot carry a value the UI can neither show nor adjust:
  // the slider caps at 0.5, so a ceiling of 1 would let the arc bow past it.
  out.transferBow = asNumber(r.transferBow, defaultRenderOptions.transferBow, 0, 0.5);
  out.haloUnderGenes = asBool(r.haloUnderGenes, defaultRenderOptions.haloUnderGenes);
  out.copyHeatmap = asBool(r.copyHeatmap, defaultRenderOptions.copyHeatmap);
  out.orientation =
    r.orientation === "bottom" || r.orientation === "left" || r.orientation === "right"
      ? r.orientation
      : "top";
  out.speciesLabelStyle = sanitizeLabelStyle(r.speciesLabelStyle, defaultRenderOptions.speciesLabelStyle);
  out.geneTipLabelStyle = sanitizeLabelStyle(r.geneTipLabelStyle, defaultRenderOptions.geneTipLabelStyle);
  out.geneInternalLabelStyle = sanitizeLabelStyle(r.geneInternalLabelStyle, defaultRenderOptions.geneInternalLabelStyle);
  return out;
}

function sanitizeAnnotations(v: unknown): Record<string, { text: string; color: string }> {
  const r = asRecord(v);
  if (!r) return {};
  const out: Record<string, { text: string; color: string }> = {};
  for (const [k, val] of Object.entries(r)) {
    const a = asRecord(val);
    if (a && typeof a.text === "string" && typeof a.color === "string") {
      out[k] = { text: a.text, color: a.color };
    }
  }
  return out;
}

function sanitizeStringRecord(v: unknown): Record<string, string> {
  const r = asRecord(v);
  if (!r) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(r)) {
    if (typeof val === "string") out[k] = val;
  }
  return out;
}

function sanitizeGeneColors(v: unknown): Record<number, string> {
  const r = asRecord(v);
  if (!r) return {};
  const out: Record<number, string> = {};
  for (const [k, val] of Object.entries(r)) {
    const idx = Number(k);
    if (Number.isInteger(idx) && idx >= 0 && typeof val === "string") out[idx] = val;
  }
  return out;
}

function sanitizeSourceFiles(v: unknown): { name: string; text: string }[] | null {
  if (!Array.isArray(v)) return null;
  const out: { name: string; text: string }[] = [];
  for (const item of v) {
    const r = asRecord(item);
    if (r && typeof r.name === "string" && typeof r.text === "string") {
      out.push({ name: r.name, text: r.text });
    }
  }
  return out.length > 0 ? out : null;
}

function sanitizeEventFilter(v: unknown): { speciation: boolean; duplication: boolean; loss: boolean; transfer: boolean; leaf: boolean } | undefined {
  const r = asRecord(v);
  if (!r) return undefined;
  return {
    speciation: asBool(r.speciation, true),
    duplication: asBool(r.duplication, true),
    loss: asBool(r.loss, true),
    transfer: asBool(r.transfer, true),
    leaf: asBool(r.leaf, true),
  };
}

function sanitizeFamilyFilter(v: unknown): number[] | null {
  if (!Array.isArray(v)) return null;
  return v.filter((x): x is number => typeof x === "number" && Number.isInteger(x));
}

/** Index of the saved front tab, validated against the tabs that came with it.
 *  A hand-edited or out-of-range index would reposition the restored workspace
 *  somewhere the file cannot describe, so it counts as "not recorded". Legal
 *  values are 0..tabCount, where `tabCount` means "after the last saved tab". */
function sanitizeActiveTabIndex(v: unknown, tabCount: number): number | undefined {
  if (typeof v !== "number" || !Number.isInteger(v)) return undefined;
  if (v < 0 || v > tabCount) return undefined;
  return v;
}

function sanitizeSavedTab(v: unknown): SavedTab | null {
  const r = asRecord(v);
  if (!r || typeof r.xml !== "string") return null;
  return {
    title: readName("title", r.title),
    idSeed: readSeed(r.idSeed),
    xml: r.xml,
    sourceFiles: sanitizeSourceFiles(r.sourceFiles),
    nestedName: readName("nestedName", r.nestedName),
    nestedXml: typeof r.nestedXml === "string" ? r.nestedXml : null,
    compareName: readName("compareName", r.compareName),
    compareXml: typeof r.compareXml === "string" ? r.compareXml : null,
    layoutOptions: r.layoutOptions !== undefined ? sanitizeLayoutOptions(r.layoutOptions) : undefined,
    renderOptions: r.renderOptions !== undefined ? sanitizeRenderOptions(r.renderOptions) : undefined,
    swapped: asStringArray(r.swapped),
    nestedSwapped: asStringArray(r.nestedSwapped),
    compareSwapped: asStringArray(r.compareSwapped),
    collapsed: asStringArray(r.collapsed),
    compareCollapsed: asStringArray(r.compareCollapsed),
    geneColors: sanitizeGeneColors(r.geneColors),
    compareGeneColors: sanitizeGeneColors(r.compareGeneColors),
    annotations: sanitizeAnnotations(r.annotations),
    labelOverrides: sanitizeStringRecord(r.labelOverrides),
    labelOverridesById: sanitizeStringRecord(r.labelOverridesById),
    searchQuery: typeof r.searchQuery === "string" ? r.searchQuery : undefined,
    searchRegex: asBool(r.searchRegex, false),
    onlyMatches: asBool(r.onlyMatches, false),
    eventFilter: sanitizeEventFilter(r.eventFilter),
    familyFilter: sanitizeFamilyFilter(r.familyFilter),
    confidenceMin: asNumber(r.confidenceMin, 0, 0, 1),
    confidenceMax: asNumber(r.confidenceMax, 1, 0, 1),
  };
}

/**
 * Parse and normalize a session document. Validates the required shape, refuses
 * files written against a newer schema than this build understands, fills every
 * missing field with a sane default (a document that carries no `nestedSwapped`,
 * for example), and clamps each option value into the range the UI exposes.
 */
export function parseSession(text: string): SessionData {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error("Session file is not valid JSON");
  }
  if (!d || typeof d !== "object") {
    throw new Error("Not a PhyloRecViewer session file");
  }
  const obj = d as Record<string, unknown>;
  if (typeof obj.xml !== "string") {
    throw new Error("Not a PhyloRecViewer session file");
  }

  const version = typeof obj.version === "number" ? obj.version : 1;
  if (version > CURRENT_SESSION_VERSION) {
    throw new Error(
      `This session was created by a newer version of PhyloRecViewer (v${version}); please update to open it.`,
    );
  }

  // Reading is additive by design: unknown and missing fields fall back to
  // defaults, so a document that omits any of them still loads cleanly.
  const tabsRaw = Array.isArray(obj.tabs) ? obj.tabs : [];
  const tabs = tabsRaw
    .map(sanitizeSavedTab)
    .filter((t): t is SavedTab => t !== null);
  const activeTabIndex = sanitizeActiveTabIndex(obj.activeTabIndex, tabs.length);
  if (activeTabIndex !== undefined && tabs.length > 0) {
    // Non-enumerable so `toEqual` and JSON never see it: the index is a
    // restore-time hint for callers that only handle the tab array.
    Object.defineProperty(tabs, "activeTabIndex", {
      value: activeTabIndex,
      enumerable: false,
      configurable: true,
      writable: true,
    });
  }

  return {
    version: CURRENT_SESSION_VERSION,
    fileName: readName("fileName", obj.fileName),
    idSeed: readSeed(obj.idSeed),
    xml: obj.xml,
    sourceFiles: sanitizeSourceFiles(obj.sourceFiles),
    nestedName: readName("nestedName", obj.nestedName),
    nestedXml: typeof obj.nestedXml === "string" ? obj.nestedXml : null,
    compareName: readName("compareName", obj.compareName),
    compareXml: typeof obj.compareXml === "string" ? obj.compareXml : null,
    externalSpeciesTree: sanitizeExternalSpeciesTree(obj.externalSpeciesTree),
    layoutOptions: sanitizeLayoutOptions(obj.layoutOptions),
    renderOptions: sanitizeRenderOptions(obj.renderOptions),
    themeId: obj.themeId === "dark" ? "dark" : obj.themeId === "system" ? "system" : "light",
    swapped: asStringArray(obj.swapped),
    nestedSwapped: asStringArray(obj.nestedSwapped),
    compareSwapped: asStringArray(obj.compareSwapped),
    collapsed: asStringArray(obj.collapsed),
    compareCollapsed: asStringArray(obj.compareCollapsed),
    geneColors: sanitizeGeneColors(obj.geneColors),
    compareGeneColors: sanitizeGeneColors(obj.compareGeneColors),
    annotations: sanitizeAnnotations(obj.annotations),
    labelOverrides: sanitizeStringRecord(obj.labelOverrides),
    labelOverridesById: sanitizeStringRecord(obj.labelOverridesById),
    tabs: tabs.length > 0 ? tabs : undefined,
    activeTabIndex,
    searchQuery: typeof obj.searchQuery === "string" ? obj.searchQuery : undefined,
    searchRegex: asBool(obj.searchRegex, false),
    onlyMatches: asBool(obj.onlyMatches, false),
    eventFilter: sanitizeEventFilter(obj.eventFilter),
    familyFilter: sanitizeFamilyFilter(obj.familyFilter),
    confidenceMin: asNumber(obj.confidenceMin, 0, 0, 1),
    confidenceMax: asNumber(obj.confidenceMax, 1, 0, 1),
  };
}
