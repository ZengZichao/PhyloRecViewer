import { create } from "zustand";
import {
  defaultLayoutOptions,
  type LayoutOptions,
} from "../layout";
import { optimizeCrossings, transferCrossings } from "../layout/optimize";
import { computeTransfers } from "../model/transfers";
import type { Reconciliation } from "../model/types";
import { ALL_EVENTS, type EventFilter } from "../analysis/focus";
import { detectEncodingProblem, parseMerged, parseReconciliation, detectFormat } from "../parser/formats";
import { parseSpeciesTree } from "../parser/speciesTree";
import { parseNhxReconciliation } from "../parser/nhx";
import { documentNamespace } from "../model/stableId";
import {
  defaultRenderOptions,
  defaultLabelAngle,
  type RenderOptions,
} from "../render/options";
import type { ThemePref } from "../render/theme";
// PARSE_SEEDS are the parse-time namespace seeds for a nameless document: they
// feed the parser ONLY (node ids hash them, model/stableId.ts) and must never
// reach a component, toast, title, export stem or file name. An unnamed
// document is labelled from the dictionary instead.
import { PARSE_SEEDS, type SavedTab } from "../session";
import { loadPrefs, savePrefs } from "./prefs";
import { SUPPORTED_FORMATS, translations } from "../i18n";
import { localizeDiagnostic } from "../i18nDiagnostics";

/** Which docked analysis panel is showing. */
export type RightPanelTab =
  | "search"
  | "stats"
  | "network"
  | "check"
  | "annotations"
  | "diff";

/** The editable slice captured for undo/redo. It covers the layout & render
 *  options too, so adjusting sliders and toggles is undoable like every other
 *  edit rather than sitting outside the ⌘Z history. */
export interface HistorySnapshot {
  swapped: Set<string>;
  nestedSwapped: Set<string>;
  /** Mirror/collapse state of the COMPARE pane, kept separate so editing one
   *  pane's arrangement never silently rearranges the other. */
  compareSwapped: Set<string>;
  collapsed: Set<string>;
  compareCollapsed: Set<string>;
  geneColors: Record<number, string>;
  /** Per-tree colors of the COMPARE pane (the same index means a different
   *  family there, so sharing colors with the primary pane mislabels it). */
  compareGeneColors: Record<number, string>;
  annotations: Record<string, GeneAnnotation>;
  layoutOptions: LayoutOptions;
  renderOptions: RenderOptions;
  /** User renames of species/gene labels, keyed by original label text. */
  labelOverrides: Record<string, string>;
  /** User renames keyed by NODE ID: renaming one of several same-named labels
   *  targets exactly that node instead of every label carrying the text. */
  labelOverridesById: Record<string, string>;
  /** Full document state; present only on undo-able open/load operations so a
   *  wrongly opened file can be undone back to the previous document. */
  doc?: HistoryDoc | null;
}

/** Document slice captured for "undo open". References are shared (never
 *  deep-copied), so a history entry is cheap even for large reconciliations. */
export interface HistoryDoc {
  xml: string | null;
  fileName: string | null;
  /** Namespace seed of the restored document's node ids (see AppState.idSeed). */
  idSeed: string | null;
  sourceFiles: { name: string; text: string }[] | null;
  recon: Reconciliation | null;
  error: string | null;
  warnings: string[];
  nested: Reconciliation | null;
  nestedName: string | null;
  nestedXml: string | null;
  nestedError: string | null;
  nestedWarnings: string[];
  compare: Reconciliation | null;
  compareName: string | null;
  compareXml: string | null;
  compareError: string | null;
  compareWarnings: string[];
  sampleId: string | null;
}

/** A user note attached to a gene node (persisted in the session file). */
export interface GeneAnnotation {
  text: string;
  color: string;
}

/** Toast severity drives its colour: each kind renders in its own colour, so a
 *  success or info message never takes the error red. */
export type ToastKind = "success" | "error" | "info";

export interface ToastData {
  /** Monotonic id of THIS toast. Auto-dismiss timers compare ids, never the
   *  message text: two identical messages shown in a row are two different
   *  toasts, and the older timer must not clear the newer one. */
  id: number;
  msg: string;
  kind: ToastKind;
}

/** Which pane a locate request targets (primary / nested / compare). */
export type PaneId = "primary" | "nested" | "compare";

const HISTORY_LIMIT = 100;

/** Shared open-size limit (bytes). The Tauri shell enforces the same value in
 *  lib.rs; the browser path enforces it here. */
export const MAX_FILE_BYTES = 64 * 1024 * 1024;

/** How long a toast stays up, and how long a heavy task is willing to wait for
 *  an animation frame it may never get. */
const TOAST_MS = 4000;
const FRAME_WAIT_MS = 32;

/**
 * Resolve after the next animation frame - or after `FRAME_WAIT_MS`, whichever
 * comes first.
 *
 * The frame wait exists only so the loading overlay can paint before a long
 * synchronous parse. A page that is not painting (background browser tab,
 * minimized or fully occluded Tauri window, `document.visibilityState ===
 * "hidden"`) never fires rAF callbacks, so an unbounded frame await would hang
 * every document entry point behind a full-screen, uncancellable overlay.
 * Both settles paths are idempotent and cancel the loser, so the promise can
 * only resolve once.
 */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    let frame = 0;
    let timer: number | ReturnType<typeof setTimeout> | 0 = 0;
    const finish = (): void => {
      if (settled) return;
      settled = true;
      if (frame && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
      if (timer) clearTimeout(timer);
      resolve();
    };
    try {
      frame = requestAnimationFrame(finish);
    } catch {
      // No rAF at all (non-browser / stripped environment): the timer decides.
    }
    timer = setTimeout(finish, FRAME_WAIT_MS);
  });
}

interface AppState {
  xml: string | null;
  fileName: string | null;
  /** Parse-time namespace seed of the document: the string every node id is
   *  hashed from. It is decided when the document is loaded and NEVER moved by
   *  a tab rename, so annotations, collapse state and per-node renames keyed by
   *  node id still match after the session is saved and re-opened. */
  idSeed: string | null;
  /** When the document was created by merging multiple files, this holds the
   *  original file list so the merged document can be persisted and restored
   *  (single-file documents leave this as null). */
  sourceFiles: { name: string; text: string }[] | null;
  recon: Reconciliation | null;
  error: string | null;
  warnings: string[];

  /** Optional second reconciliation for a 3-level (nested) view. */
  nested: Reconciliation | null;
  nestedName: string | null;
  nestedXml: string | null;
  nestedError: string | null;
  /** Parse warnings of the nested layer (kept, not dropped). */
  nestedWarnings: string[];

  /** Optional alternative reconciliation of the SAME family, for comparison. */
  compare: Reconciliation | null;
  compareName: string | null;
  compareXml: string | null;
  compareError: string | null;
  /** Parse warnings of the compare layer (kept, not dropped). */
  compareWarnings: string[];

  layoutOptions: LayoutOptions;
  renderOptions: RenderOptions;
  /** User theme preference: "light", "dark", or "system" (follows OS). */
  themeId: ThemePref;
  /** Always "light" or "dark" — the resolved rendering theme. */
  resolvedThemeId: "light" | "dark";
  /** UI language. */
  locale: "zh" | "en";
  /** Species clades whose children order is mirrored in the primary drawing.
   *  Keys are species-node identities - see `toggleSwap`. */
  swapped: Set<string>;
  /** Same, but for the nested (host) drawing - kept separate so identically
   *  named species in the two files never mirror each other by accident. */
  nestedSwapped: Set<string>;
  /** Same, but for the compare pane (isolated from the primary document). */
  compareSwapped: Set<string>;
  /** Gene nodes (by id) whose subtree is collapsed. */
  collapsed: Set<string>;
  /** Collapsed subtrees of the compare pane (isolated from the primary). */
  compareCollapsed: Set<string>;
  /** Per gene-tree color overrides, keyed by tree index. */
  geneColors: Record<number, string>;
  /** Per-tree color overrides of the COMPARE pane. */
  compareGeneColors: Record<number, string>;
  /** User notes attached to gene nodes, keyed by node id. */
  annotations: Record<string, GeneAnnotation>;
  /** User renames of species/gene labels, keyed by original label text. */
  labelOverrides: Record<string, string>;
  /** User renames keyed by node id (renaming ONE of several same-named labels). */
  labelOverridesById: Record<string, string>;
  /** The gene node currently being annotated (drives the editor popover). */
  annotating: { id: string; name: string } | null;
  /** Show the legend, both on the canvas and in exported images. */
  showLegend: boolean;
  /** Show the minimap navigator overlay on the canvas. */
  minimap: boolean;
  /** Sync zoom/pan/edits between the two compare panes. */
  compareLinked: boolean;
  /** Export PNG DPI. */
  pngDpi: number;
  /** Id of the bundled sample currently loaded (null when a real file is open). */
  sampleId: string | null;

  /** Open document tabs; the active tab's document lives in the flat fields
   *  above, while inactive tabs are stashed in `docs`. */
  tabs: TabMeta[];
  activeTabId: string;
  docs: Record<string, DocState>;
  /** Raw session-tab snapshot of the active document while it still has to be
   *  parsed. Restored (inactive) tabs are kept unparsed on purpose so first
   *  paint does not parse the whole workspace; `switchTab` materializes
   *  them on first activation. Only ever non-null for a stashed document. */
  lazyDoc: SavedTab | null;
  /** Left controls sidebar open/collapsed. */
  sidebarOpen: boolean;
  /** Async heavy task in progress (drives the loading overlay). Ref-counted
   *  under the hood so a finished task cannot hide an unfinished one. */
  loading: boolean;
  /** Short-lived "layout is being recomputed" indicator (rearrange feedback). */
  rendering: boolean;
  /** Shortcuts & interactions help overlay open state. */
  helpOpen: boolean;

  /** Docked analysis panel: open state and active tab. */
  rightPanelOpen: boolean;
  rightPanelTab: RightPanelTab;
  searchQuery: string;
  searchRegex: boolean;
  /** Hide every non-matching node (opacity 0) instead of just dimming it.
   *  Per-document; the flat field mirrors the active tab's value. */
  onlyMatches: boolean;
  eventFilter: EventFilter;
  /** Gene-tree indices to keep; null = all families shown. */
  familyFilter: Set<number> | null;
  /** Only nodes whose event confidence is within [min, max] (0..1) match. */
  confidenceMin: number;
  confidenceMax: number;
  /** A request to center a canvas on a node (nonce triggers it; pane routes it
   *  to the primary / nested / compare canvas). */
  locate: { geneId: string; nonce: number; pane?: PaneId } | null;

  /** Monotonic edit counter of the active document (dirty-baseline half). */
  editSeq: number;
  /** Edit counter at the last clean baseline of the active document. */
  savedSeq: number;

  /** Wall-clock time of the last successful autosave (null = never / unknown). */
  autosaveAt: number | null;
  /** True while the last autosave attempt failed (quota, private mode). */
  autosaveFailed: boolean;
  /** A crash snapshot exists from a previous session: the startup prompt lets
   *  the user restore it or start blank instead of silently resuming. */
  pendingRestore: { savedAt: number | null } | null;

  /** Node/transfer shown in the floating Inspector (null = closed). */
  inspector: { kind: "gene" | "transfer"; id: string } | null;
  setInspector: (v: { kind: "gene" | "transfer"; id: string } | null) => void;

  /** Externally provided species tree (Newick), used when opening NHX gene
   *  trees whose internal nodes lack S= annotations. */
  externalSpeciesTree: { name: string; text: string } | null;
  setExternalSpeciesTree: (v: { name: string; text: string } | null) => void;

  /** Short-lived status message shown as a toast (singleton, App-level). */
  toast: ToastData | null;
  showToast: (msg: string, kind?: ToastKind) => void;
  clearToast: () => void;

  /** Multi-file open awaiting an explicit merge-vs-tabs decision. */
  pendingMulti: { name: string; text: string }[] | null;
  /** Tab `pendingMulti` was dropped into, so answering the dialog cannot write
   *  into a tab the user opened meanwhile. Null = the active tab. */
  pendingMultiTabId: string | null;

  /** Undo/redo history of the editable slice. */
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  /** Run a heavy (synchronous) task with the loading overlay visible on every
   *  entry point - the single "heavy task" contract. */
  runHeavy: (fn: () => void) => Promise<void>;
  /** `fileName` may be null: a document without a known name stays nameless,
   *  and the UI shows its localized pane / tab label instead of an invented
   *  internal identifier. `idSeed` is the namespace the node ids are hashed
   *  from; a session restore passes the seed it saved, because a renamed tab's
   *  display name is no longer the name the ids were derived from. */
  loadXml: (xml: string, fileName: string | null, idSeed?: string | null) => void;
  loadMany: (files: { name: string; text: string }[]) => void;
  loadNestedXml: (xml: string, fileName: string | null) => void;
  clearNested: () => void;
  loadCompareXml: (xml: string, fileName: string | null) => void;
  clearCompare: () => void;
  newTab: () => void;
  newDocument: () => void;
  switchTab: (id: string) => void;
  closeTab: (id: string) => void;
  openInNewTab: (files: { name: string; text: string }[]) => void;
  confirmMerge: () => void;
  confirmTabs: () => void;
  cancelPendingMulti: () => void;
  /** Clear the error panel, returning to the last good document (if any). */
  clearError: () => void;
  /** Read File objects (async, with a loading indicator) then open them. */
  openFiles: (files: File[]) => Promise<void>;
  setHelpOpen: (on: boolean) => void;
  setSidebarOpen: (on: boolean) => void;
  toggleSidebar: () => void;
  /** Mirror (reverse the child order of) one species clade.
   *
   *  `species` is the species-node *identity*: a node id is preferred, because
   *  two species that share a name (or a rename) must not mirror each other
   *  with one click. A plain name is accepted too - it is what clicking a drawn
   *  clade sends - and then every clade carrying that name mirrors. */
  toggleSwap: (species: string) => void;
  toggleNestedSwap: (species: string) => void;
  /** Mirror one species clade in the COMPARE pane (isolated from the primary). */
  toggleCompareSwap: (species: string) => void;
  optimizeSwaps: (scope?: "primary" | "both") => void;
  clearSwaps: () => void;
  toggleCollapse: (geneId: string) => void;
  /** Collapse one subtree in the COMPARE pane (isolated from the primary). */
  toggleCompareCollapse: (geneId: string) => void;
  setGeneColor: (treeIndex: number, color: string) => void;
  /** Set a family color in the COMPARE pane. */
  setCompareGeneColor: (treeIndex: number, color: string) => void;
  setAnnotating: (sel: { id: string; name: string } | null) => void;
  setAnnotation: (id: string, text: string, color: string) => void;
  removeAnnotation: (id: string) => void;
  clearAnnotations: () => void;
  /** Rename a single species or gene label (key = original label text). */
  setLabelOverride: (key: string, value: string) => void;
  /** Rename ONE node (by stable id) without touching same-named labels. */
  setLabelOverrideById: (nodeId: string, value: string) => void;
  /** Batch find-and-replace across species and/or gene labels (regex supported). */
  batchReplaceLabels: (
    find: string,
    replace: string,
    useRegex: boolean,
    scope: "species" | "gene" | "all",
  ) => void;
  /** Clear all label overrides. */
  clearLabelOverrides: () => void;
  /** Re-baseline the dirty counter after a clean load or session save. */
  markDocClean: () => void;
  /** Same, for EVERY tab a session save wrote out: a save is one clean baseline
   *  for the whole workspace, not only for the tab that happened to be front. */
  markWorkspaceClean: () => void;
  /** Copy the active tab's layout/render options to every other tab. */
  applyOptionsToAllTabs: () => void;
  /** Toggle zoom/pan/edit sync between the compare panes. */
  setCompareLinked: (on: boolean) => void;
  /** Rename a tab's display title (merged documents especially). */
  renameTab: (id: string, title: string) => void;
  setShowLegend: (on: boolean) => void;
  setMinimap: (on: boolean) => void;
  setPngDpi: (n: number) => void;
  setSampleId: (id: string | null) => void;
  openPanel: (tab: RightPanelTab) => void;
  closePanel: () => void;
  setRightPanelTab: (tab: RightPanelTab) => void;
  setSearchQuery: (q: string) => void;
  setSearchRegex: (on: boolean) => void;
  setOnlyMatches: (on: boolean) => void;
  setConfidenceRange: (min: number, max: number) => void;
  toggleEventFilter: (k: keyof EventFilter) => void;
  resetEventFilter: () => void;
  toggleFamilyFilter: (index: number) => void;
  clearFamilyFilter: () => void;
  clearSearchFilter: () => void;
  locateGene: (geneId: string, pane?: PaneId) => void;
  /** Drop the locate outline (a background click means "not that node"). */
  clearLocate: () => void;
  undo: () => void;
  redo: () => void;
  setLayout: (patch: Partial<LayoutOptions>) => void;
  setRender: (patch: Partial<RenderOptions>) => void;
  setTheme: (id: ThemePref) => void;
  /** Re-resolve the theme when the OS dark/light preference changes. */
  syncSystemTheme: () => void;
  setLocale: (locale: "zh" | "en") => void;
  applyViewState: (v: {
    layoutOptions?: Partial<LayoutOptions>;
    renderOptions?: Partial<RenderOptions>;
    themeId?: ThemePref;
    swapped?: string[];
    nestedSwapped?: string[];
    compareSwapped?: string[];
    collapsed?: string[];
    compareCollapsed?: string[];
    geneColors?: Record<number, string>;
    compareGeneColors?: Record<number, string>;
    annotations?: Record<string, GeneAnnotation>;
    labelOverrides?: Record<string, string>;
    labelOverridesById?: Record<string, string>;
    onlyMatches?: boolean;
    /** Mark the document clean after applying (session/restore baselines). */
    clean?: boolean;
    /** When false, the tab's undo/redo history is preserved. Defaults to true so
     *  session/autosave restore starts from a clean history. A user who merely
     *  resets view options should pass false. */
    resetHistory?: boolean;
  }) => void;
}

function snapshot(s: AppState): HistorySnapshot {
  return {
    swapped: s.swapped,
    nestedSwapped: s.nestedSwapped,
    compareSwapped: s.compareSwapped,
    collapsed: s.collapsed,
    compareCollapsed: s.compareCollapsed,
    geneColors: s.geneColors,
    compareGeneColors: s.compareGeneColors,
    annotations: s.annotations,
    layoutOptions: s.layoutOptions,
    renderOptions: s.renderOptions,
    labelOverrides: s.labelOverrides,
    labelOverridesById: s.labelOverridesById,
  };
}

/** Document slice of the current state (used by undo-able open operations). */
function docSnapshot(s: AppState): HistoryDoc {
  return {
    xml: s.xml,
    fileName: s.fileName,
    idSeed: s.idSeed,
    sourceFiles: s.sourceFiles,
    recon: s.recon,
    error: s.error,
    warnings: s.warnings,
    nested: s.nested,
    nestedName: s.nestedName,
    nestedXml: s.nestedXml,
    nestedError: s.nestedError,
    nestedWarnings: s.nestedWarnings,
    compare: s.compare,
    compareName: s.compareName,
    compareXml: s.compareXml,
    compareError: s.compareError,
    compareWarnings: s.compareWarnings,
    sampleId: s.sampleId,
  };
}

/** Document slice of a stashed (inactive) tab. Same fields as `docSnapshot`,
 *  read from a `DocState` instead of the flat state, so a background tab can
 *  keep its own undo history when a document is written into it. */
function docFromSlice(d: DocState): HistoryDoc {
  return {
    xml: d.xml,
    fileName: d.fileName,
    idSeed: d.idSeed,
    sourceFiles: d.sourceFiles,
    recon: d.recon,
    error: d.error,
    warnings: d.warnings,
    nested: d.nested,
    nestedName: d.nestedName,
    nestedXml: d.nestedXml,
    nestedError: d.nestedError,
    nestedWarnings: d.nestedWarnings,
    compare: d.compare,
    compareName: d.compareName,
    compareXml: d.compareXml,
    compareError: d.compareError,
    compareWarnings: d.compareWarnings,
    sampleId: d.sampleId,
  };
}

/** Editable+document snapshot of a stashed tab, for that tab's own undo stack. */
function entryFromSlice(d: DocState): HistorySnapshot {
  return {
    swapped: d.swapped,
    nestedSwapped: d.nestedSwapped,
    compareSwapped: d.compareSwapped,
    collapsed: d.collapsed,
    compareCollapsed: d.compareCollapsed,
    geneColors: d.geneColors,
    compareGeneColors: d.compareGeneColors,
    annotations: d.annotations,
    // Layout/style options belong to the document, so a background tab keeps
    // its own.
    layoutOptions: d.layoutOptions,
    renderOptions: d.renderOptions,
    labelOverrides: d.labelOverrides,
    labelOverridesById: d.labelOverridesById,
    doc: docFromSlice(d),
  };
}

/** Outcome of turning source files into a document. */
type DocLoad =
  | { ok: true; title: string | null; patch: Partial<DocState> & Partial<AppState> }
  | { ok: false; error: string };

/**
 * Parse ONE reconciliation document with the app-wide rules that apply to every
 * entry point (primary open, tab restore, nested layer, compare layer): the
 * per-document id namespace comes from `seed`, and a separately provided
 * species tree takes over for NHX gene trees whose internal nodes lack `S=`.
 * Using one helper keeps the four call sites from drifting apart - the nested
 * and compare layers used to ignore the provided species tree, so a file that
 * opened fine as the primary document failed as soon as it was compared.
 */
function parseOne(text: string, seed: string): Reconciliation {
  const ext = useStore.getState().externalSpeciesTree;
  if (ext && detectFormat(text) === "nhx") {
    return parseNhxReconciliation(text, documentNamespace(seed, text), parseSpeciesTree(ext.text));
  }
  return parseReconciliation(text, seed);
}

/** Parse source files into the document patch that `loadXml` / `loadMany` (and
 *  the background-tab write of `openFiles`) apply, so all three reset
 *  exactly the same per-document slice. On failure only `error`/`warnings` are
 *  reported, because a failed open must never clobber the previous document. */
function loadDoc(
  files: { name: string; text: string }[],
  /** Parse-time namespace seed for a nameless single-file load; it feeds the
   *  id hash ONLY, never the tab title or the document's displayed name. */
  seedName?: string,
): DocLoad {
  try {
    const merged = files.length > 1;
    const first = files[0];
    // The string every node id of this document is derived from
    // (model/stableId.ts). It must stay exactly what earlier builds hashed,
    // or a restored session loses its collapse / swap / annotation sets.
    // An EMPTY single-file name is no name: it takes the seed its own snapshot restores with.
    const seed = seedName ?? (first ? first.name || PARSE_SEEDS.fileName : "document");
    // A separately provided species tree takes over for NHX gene trees whose
    // internal nodes lack S= (the leaf-only annotation style real tools emit).
    let recon: Reconciliation;
    if (merged) {
      recon = parseMerged(files);
    } else {
      recon = parseOne(first?.text ?? "", seed);
    }
    // An empty name is "no name", never a document name: a nameless document
    // must carry null here or the session it writes re-seeds it on restore.
    const title = merged
      ? (translations[useStore.getState().locale] ?? translations.en).mergedTabTitle
          .replace("{n}", String(files.length))
          .replace("{name}", first?.name ?? "")
          .trim()
      : first?.name || null;
    // Apply the user's saved "default view" to every newly opened document so
    // layout/style preferences take effect immediately. Session/autosave
    // restore calls `applyViewState` afterwards to override with its own.
    const dv = defaultViewOptions();
    return {
      ok: true,
      title,
      patch: {
        xml: first?.text ?? null,
        fileName: title,
        // The seed is recorded with the document so a restore re-derives the
        // SAME node ids even after the tab's display title was renamed.
        idSeed: seed,
        sourceFiles: merged ? files : null,
        recon,
        error: null,
        warnings: recon.warnings,
        // A nested level belongs to the document it was loaded with, so a new
        // primary file clears it.
        nested: null,
        nestedName: null,
        nestedXml: null,
        nestedError: null,
        nestedWarnings: [],
        compare: null,
        compareName: null,
        compareXml: null,
        compareError: null,
        compareWarnings: [],
        // Layout/style options belong to this document.
        layoutOptions: dv.layoutOptions,
        renderOptions: dv.renderOptions,
        swapped: new Set<string>(),
        nestedSwapped: new Set<string>(),
        compareSwapped: new Set<string>(),
        collapsed: new Set<string>(),
        compareCollapsed: new Set<string>(),
        geneColors: {},
        compareGeneColors: {},
        annotations: {},
        annotating: null,
        // Label renames belong to the old document: keeping them would let the
        // old file's overrides rename same-text labels in the new file.
        labelOverrides: {},
        labelOverridesById: {},
        // The document is parsed, so there is no stashed snapshot left to build.
        lazyDoc: null,
        searchQuery: "",
        searchRegex: false,
        onlyMatches: false,
        eventFilter: { ...ALL_EVENTS },
        familyFilter: null,
        confidenceMin: 0,
        confidenceMax: 1,
        locate: null,
        sampleId: null,
        // A freshly parsed document starts from a clean baseline.
        editSeq: 0,
        savedSeq: 0,
      },
    };
  } catch (e) {
    return { ok: false, error: friendlyParseError(e, useStore.getState().locale) };
  }
}

/** Patch that records the current editable slice and drops the redo stack.
 *  Consecutive layout/render commits within 600ms are merged into a single
 *  history step so dragging a slider does not flood the 100-entry history. */
let lastCommit: { kind: "layout" | "render" | "edit" | "open"; at: number } | null = null;

/** The merge window is only valid inside one document: switching tabs or
 *  loading a file must start a fresh history step, or the first edit on the
 *  new tab would overwrite the trailing entry of the previous tab's history. */
function resetCommitMerge(): void {
  lastCommit = null;
}

function commit(
  s: AppState,
  kind: "layout" | "render" | "edit" | "open" = "edit",
  doc?: HistoryDoc | null,
): Pick<AppState, "past" | "future" | "editSeq"> {
  const now = Date.now();
  const snap = snapshot(s);
  if (doc) snap.doc = doc;
  // Every commit is a user-visible edit: bump the counter so the dirty
  // baseline (savedSeq) diverges and the tab's dirty dot appears.
  const editSeq = (s.editSeq ?? 0) + 1;
  if (kind !== "edit" && lastCommit && lastCommit.kind === kind && now - lastCommit.at < 600) {
    // Rapid consecutive commits of the same kind merge into ONE history step.
    // Keep the FIRST snapshot of the run (already on top of `past`) so undo
    // returns to the value before the drag started, not to the second-to-last
    // intermediate value.
    lastCommit = { kind, at: now };
    return { past: s.past, future: [], editSeq };
  }
  lastCommit = { kind, at: now };
  return { past: [...s.past, snap].slice(-HISTORY_LIMIT), future: [], editSeq };
}

/** Restore the editable slice fields of a snapshot. */
function editFieldsFrom(snap: HistorySnapshot): Pick<
  AppState,
  | "swapped"
  | "nestedSwapped"
  | "compareSwapped"
  | "collapsed"
  | "compareCollapsed"
  | "geneColors"
  | "compareGeneColors"
  | "annotations"
  | "layoutOptions"
  | "renderOptions"
  | "labelOverrides"
  | "labelOverridesById"
> {
  return {
    swapped: snap.swapped,
    nestedSwapped: snap.nestedSwapped,
    compareSwapped: snap.compareSwapped,
    collapsed: snap.collapsed,
    compareCollapsed: snap.compareCollapsed,
    geneColors: snap.geneColors,
    compareGeneColors: snap.compareGeneColors,
    annotations: snap.annotations,
    layoutOptions: snap.layoutOptions,
    renderOptions: snap.renderOptions,
    labelOverrides: snap.labelOverrides,
    labelOverridesById: snap.labelOverridesById,
  };
}

/** Restore the document slice fields of a snapshot (undo-open support). */
function docFieldsFrom(snap: HistorySnapshot): Pick<
  AppState,
  | "xml"
  | "fileName"
  | "idSeed"
  | "sourceFiles"
  | "recon"
  | "error"
  | "warnings"
  | "nested"
  | "nestedName"
  | "nestedXml"
  | "nestedError"
  | "nestedWarnings"
  | "compare"
  | "compareName"
  | "compareXml"
  | "compareError"
  | "compareWarnings"
  | "sampleId"
  | "lazyDoc"
> {
  const d = snap.doc;
  return {
    xml: d?.xml ?? null,
    fileName: d?.fileName ?? null,
    idSeed: d?.idSeed ?? null,
    sourceFiles: d?.sourceFiles ?? null,
    recon: d?.recon ?? null,
    error: d?.error ?? null,
    warnings: d?.warnings ?? [],
    nested: d?.nested ?? null,
    nestedName: d?.nestedName ?? null,
    nestedXml: d?.nestedXml ?? null,
    nestedError: d?.nestedError ?? null,
    nestedWarnings: d?.nestedWarnings ?? [],
    compare: d?.compare ?? null,
    compareName: d?.compareName ?? null,
    compareXml: d?.compareXml ?? null,
    compareError: d?.compareError ?? null,
    compareWarnings: d?.compareWarnings ?? [],
    sampleId: d?.sampleId ?? null,
    // Undoing an open never restores an unparsed snapshot.
    lazyDoc: null,
  };
}

/** Tab metadata shown in the tab bar. `title` is null for a restored tab whose
 *  session entry carried no name: the tab bar then shows the localized
 *  "untitled" label, so an English placeholder must never be stored for it. */
export interface TabMeta {
  id: string;
  title: string | null;
}

/** The per-document ("tab") slice. Theme, locale and panel open state are
 *  global; layout/render options are PER TAB (see the fields below), so
 *  adjusting one document's layer height no longer rearranges the others. */
export interface DocState {
  xml: string | null;
  fileName: string | null;
  /** Namespace seed this document's node ids were hashed from (see AppState). */
  idSeed: string | null;
  sourceFiles: { name: string; text: string }[] | null;
  recon: Reconciliation | null;
  error: string | null;
  warnings: string[];
  nested: Reconciliation | null;
  nestedName: string | null;
  nestedXml: string | null;
  nestedError: string | null;
  /** Parse warnings of the nested layer - dropped in earlier versions, which
   *  made serious problems in the second file invisible. */
  nestedWarnings: string[];
  compare: Reconciliation | null;
  compareName: string | null;
  compareXml: string | null;
  compareError: string | null;
  /** Parse warnings of the compare layer (same rationale as nestedWarnings). */
  compareWarnings: string[];
  /** Layout options of THIS document (per-tab, not global). */
  layoutOptions: LayoutOptions;
  /** Render/style options of THIS document. */
  renderOptions: RenderOptions;
  swapped: Set<string>;
  nestedSwapped: Set<string>;
  compareSwapped: Set<string>;
  collapsed: Set<string>;
  compareCollapsed: Set<string>;
  geneColors: Record<number, string>;
  compareGeneColors: Record<number, string>;
  annotations: Record<string, GeneAnnotation>;
  labelOverrides: Record<string, string>;
  labelOverridesById: Record<string, string>;
  annotating: { id: string; name: string } | null;
  /** Raw snapshot of a document that has not been parsed yet: set for
   *  tabs restored from a session / crash snapshot, cleared when the tab is
   *  first opened. Null for every normally opened document. */
  lazyDoc: SavedTab | null;
  sampleId: string | null;
  searchQuery: string;
  searchRegex: boolean;
  /** Hide every non-matching node instead of dimming it. Per document: a
   *  global flag used to leak into freshly opened tabs. */
  onlyMatches: boolean;
  eventFilter: EventFilter;
  familyFilter: Set<number> | null;
  confidenceMin: number;
  confidenceMax: number;
  locate: { geneId: string; nonce: number; pane?: PaneId } | null;
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  /** Monotonic counter of user edits to this document. */
  editSeq: number;
  /** Value of editSeq at the last clean baseline (load / restore / session
   *  save). The dirty dot shows exactly when editSeq !== savedSeq. */
  savedSeq: number;
}

let tabSeq = 1;
const genTabId = (): string => `tab-${++tabSeq}`;

/** Read the persisted "default view" (layout/render options) from prefs so
 *  it can be applied to every newly opened document. Returns merged options
 *  that are complete, not partial — callers can spread them directly. */
function defaultViewOptions(): { layoutOptions: LayoutOptions; renderOptions: RenderOptions } {
  const dv = loadPrefs().defaultView;
  return {
    layoutOptions: { ...defaultLayoutOptions, ...dv?.layoutOptions },
    renderOptions: { ...defaultRenderOptions, ...dv?.renderOptions },
  };
}

/** A fresh, empty document. */
function blankDoc(): DocState {
  const dv = defaultViewOptions();
  return {
    xml: null, fileName: null, idSeed: null, sourceFiles: null, recon: null, error: null, warnings: [],
    nested: null, nestedName: null, nestedXml: null, nestedError: null, nestedWarnings: [],
    compare: null, compareName: null, compareXml: null, compareError: null, compareWarnings: [],
    layoutOptions: dv.layoutOptions, renderOptions: dv.renderOptions,
    swapped: new Set<string>(), nestedSwapped: new Set<string>(), compareSwapped: new Set<string>(),
    collapsed: new Set<string>(), compareCollapsed: new Set<string>(),
    geneColors: {}, compareGeneColors: {}, annotations: {},
    labelOverrides: {}, labelOverridesById: {}, annotating: null, lazyDoc: null, sampleId: null,
    searchQuery: "", searchRegex: false, onlyMatches: false,
    eventFilter: { ...ALL_EVENTS }, familyFilter: null, confidenceMin: 0, confidenceMax: 1, locate: null,
    past: [], future: [], editSeq: 0, savedSeq: 0,
  };
}

/** Read the active document's per-doc slice out of the flat state. */
function extractDoc(s: AppState): DocState {
  return {
    xml: s.xml, fileName: s.fileName, idSeed: s.idSeed, sourceFiles: s.sourceFiles, recon: s.recon, error: s.error, warnings: s.warnings,
    nested: s.nested, nestedName: s.nestedName, nestedXml: s.nestedXml, nestedError: s.nestedError, nestedWarnings: s.nestedWarnings,
    compare: s.compare, compareName: s.compareName, compareXml: s.compareXml, compareError: s.compareError, compareWarnings: s.compareWarnings,
    layoutOptions: s.layoutOptions, renderOptions: s.renderOptions,
    swapped: s.swapped, nestedSwapped: s.nestedSwapped, compareSwapped: s.compareSwapped,
    collapsed: s.collapsed, compareCollapsed: s.compareCollapsed,
    geneColors: s.geneColors, compareGeneColors: s.compareGeneColors,
    annotations: s.annotations, labelOverrides: s.labelOverrides, labelOverridesById: s.labelOverridesById,
    annotating: s.annotating,
    lazyDoc: s.lazyDoc,
    sampleId: s.sampleId, searchQuery: s.searchQuery, searchRegex: s.searchRegex, onlyMatches: s.onlyMatches,
    eventFilter: s.eventFilter, familyFilter: s.familyFilter,
    confidenceMin: s.confidenceMin, confidenceMax: s.confidenceMax, locate: s.locate,
    past: s.past, future: s.future, editSeq: s.editSeq, savedSeq: s.savedSeq,
  };
}

/**
 * Dirty baseline: a document is dirty exactly when its edit counter has moved
 * since the last clean baseline (load, restore, session save). The previous
 * isDocDirty inspected the CONTENT of a fixed field list - which meant saving
 * did not clear the dot, restored documents were born dirty, and layout/style
 * edits never counted. A counter fixes all three at once.
 */
export function isDocDirty(d: Pick<DocState, "editSeq" | "savedSeq">): boolean {
  return (d.editSeq ?? 0) !== (d.savedSeq ?? 0);
}

export const useStore = create<AppState>((set, get) => ({
  xml: null,
  fileName: null,
  idSeed: null,
  sourceFiles: null,
  recon: null,
  error: null,
  warnings: [],
  nested: null,
  nestedName: null,
  nestedXml: null,
  nestedError: null,
  nestedWarnings: [],
  compare: null,
  compareName: null,
  compareXml: null,
  compareError: null,
  compareWarnings: [],
  layoutOptions: { ...defaultLayoutOptions },
  renderOptions: { ...defaultRenderOptions },
  themeId: "system",
  resolvedThemeId:
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)")?.matches
      ? "dark"
      : "light",
  // Default language: English, in every browser and on every desktop platform.
  // An earlier rule started Chinese when the operating-system locale began with
  // `zh`; the application is an international resource whose users mostly read
  // English, and the first screen a new user sees should not depend on how their
  // machine happens to be configured. The switch is in the View menu and in the
  // preferences dialog, and an explicit choice is remembered (main.tsx restores
  // `prefs.locale` before the first render), so this only decides the initial
  // value.
  locale: "en",
  swapped: new Set<string>(),
  nestedSwapped: new Set<string>(),
  compareSwapped: new Set<string>(),
  collapsed: new Set<string>(),
  compareCollapsed: new Set<string>(),
  geneColors: {},
  compareGeneColors: {},
  annotations: {},
  labelOverrides: {},
  labelOverridesById: {},
  annotating: null,
  showLegend: true,
  minimap: true,
  compareLinked: false,
  pngDpi: 300,
  sampleId: null,
  editSeq: 0,
  savedSeq: 0,
  autosaveAt: null,
  autosaveFailed: false,
  pendingRestore: null,
  inspector: null,
  externalSpeciesTree: null,
  tabs: [{ id: "tab-1", title: "" }],
  activeTabId: "tab-1",
  docs: {},
  lazyDoc: null,
  sidebarOpen: true,
  loading: false,
  rendering: false,
  helpOpen: false,
  toast: null,
  rightPanelOpen: true,
  rightPanelTab: "search",
  searchQuery: "",
  searchRegex: false,
  onlyMatches: false,
  eventFilter: { ...ALL_EVENTS },
  familyFilter: null,
  confidenceMin: 0,
  confidenceMax: 1,
  locate: null,
  pendingMulti: null,
  pendingMultiTabId: null,
  past: [],
  future: [],

  runHeavy: async (fn) => {
    beginLoading();
    // Yield one frame so the loading overlay paints before the (synchronous)
    // parse + layout of a potentially large file blocks the main thread. The
    // frame wait is raced against a timer because a hidden / occluded window
    // stops painting, and rAF callbacks then never fire.
    await nextFrame();
    try {
      fn();
    } catch (e) {
      // Parse errors are already handled inside loadXml/loadMany; reaching this
      // catch means an unexpected crash inside a heavy task. Route it to the
      // same recoverable error panel instead of an unhandled rejection.
      console.error("PhyloRecViewer heavy task failed:", e);
      set({ error: friendlyParseError(e, useStore.getState().locale), warnings: [] });
    } finally {
      endLoading();
    }
  },

  loadXml: (xml, fileName, idSeed) => {
    resetCommitMerge();
    const s = get();
    // A nameless load keeps the document nameless (fileName null): the pane
    // header and the export stem then fall back to their localized labels.
    // The seed below is a separate string and goes only to the parser, so the
    // node ids stay those of the same document restored with a name. An EMPTY
    // name is nameless too: hashing `""` would renumber the document on restore.
    const name = fileName || null;
    const load = loadDoc(
      [{ name: name ?? "", text: xml }],
      // A session restore supplies the seed it saved: the display name may have
      // been renamed since, and a renamed string would renumber every node.
      idSeed ?? name ?? PARSE_SEEDS.fileName,
    );
    if (!load.ok) {
      // Failure must NOT clobber the file name / previous good document: the
      // breadcrumb keeps showing the last good file, and the previous document
      // stays available via "back to previous" on the error panel.
      set({ error: load.error, warnings: [] });
      return;
    }
    // Push the current document + editable slice so a wrongly opened file
    // (or any file) can be undone back to the previous document.
    const hist = s.recon || s.error ? commit(s, "open", docSnapshot(s)) : { past: [], future: [] };
    set((st) => ({
      ...load.patch,
      fileName: name,
      past: hist.past,
      future: [],
      tabs: st.tabs.map((tb) => (tb.id === st.activeTabId ? { ...tb, title: load.title || null } : tb)),
    }));
  },

  loadMany: (files) => {
    resetCommitMerge();
    const s = get();
    const load = loadDoc(files);
    if (!load.ok) {
      set({ error: load.error, warnings: [] });
      return;
    }
    const hist = s.recon || s.error ? commit(s, "open", docSnapshot(s)) : { past: [], future: [] };
    set((st) => ({
      ...load.patch,
      past: hist.past,
      future: [],
      tabs: st.tabs.map((tb) => (tb.id === st.activeTabId ? { ...tb, title: load.title || null } : tb)),
    }));
  },

  loadNestedXml: (xml, fileName) => {
    // A nested/compare load is its own history step: it must not be merged into
    // an open slider-drag window (the ≤600ms merge would otherwise swallow the
    // pre-drag snapshot) and it must be undoable like every other edit.
    resetCommitMerge();
    // An empty layer name is "no name", exactly like a missing one (see loadXml).
    const name = fileName || null;
    try {
      const nested = parseOne(xml, name ?? PARSE_SEEDS.nestedName);
      // Nested and compare are mutually exclusive: loading one clears the
      // other so stale data doesn't linger. Inform the user via a toast.
      const hadCompare = get().compare !== null;
      set((st) => ({
        nested,
        nestedName: name,
        nestedXml: xml,
        nestedError: null,
        nestedWarnings: nested.warnings,
        compare: null,
        compareName: null,
        compareXml: null,
        compareError: null,
        compareWarnings: [],
        // The compare layer is gone; a diff tab would render an empty panel.
        rightPanelTab: st.rightPanelTab === "diff" ? "search" : st.rightPanelTab,
        ...commit(st, "edit", docSnapshot(st)),
      }));
      if (hadCompare) {
        const locale = get().locale;
        get().showToast(translations[locale].nestedSwitchToast, "info");
      } else {
        const locale = get().locale;
        get().showToast(
          translations[locale].nestedAddedToast.replace("{name}", name ?? ""),
          "success",
        );
      }
    } catch (e) {
      set((st) => ({
        nested: null,
        nestedName: name,
        nestedXml: null,
        nestedError: friendlyParseError(e, useStore.getState().locale),
        nestedWarnings: [],
        ...commit(st, "edit", docSnapshot(st)),
      }));
    }
  },

  clearNested: () => {
    // Removing a whole layer is destructive and must be undoable: loading one
    // is, so clearing it follows the same contract. Without a commit here, ⌘Z
    // after File → Remove nested layer would undo an unrelated edit while the
    // layer's document and its raw text were already gone.
    resetCommitMerge();
    set((st) => ({
      nested: null,
      nestedName: null,
      nestedXml: null,
      nestedError: null,
      nestedWarnings: [],
      ...commit(st, "edit", docSnapshot(st)),
    }));
  },

  loadCompareXml: (xml, fileName) => {
    // Same contract as loadNestedXml: fresh history step, undoable.
    resetCommitMerge();
    // An empty layer name is "no name", exactly like a missing one (see loadXml).
    const name = fileName || null;
    try {
      const compare = parseOne(xml, name ?? PARSE_SEEDS.compareName);
      // Nested and compare are mutually exclusive: loading one clears the
      // other so stale data doesn't linger. Inform the user via a toast.
      const hadNested = get().nested !== null;
      set((st) => ({
        compare,
        compareName: name,
        compareXml: xml,
        compareError: null,
        compareWarnings: compare.warnings,
        nested: null,
        nestedName: null,
        nestedXml: null,
        nestedError: null,
        nestedWarnings: [],
        ...commit(st, "edit", docSnapshot(st)),
      }));
      if (hadNested) {
        const locale = get().locale;
        get().showToast(translations[locale].compareSwitchToast, "info");
      } else {
        const locale = get().locale;
        get().showToast(
          translations[locale].compareAddedToast.replace("{name}", name ?? ""),
          "success",
        );
      }
    } catch (e) {
      set((st) => ({
        compare: null,
        compareName: name,
        compareXml: null,
        compareError: friendlyParseError(e, useStore.getState().locale),
        compareWarnings: [],
        ...commit(st, "edit", docSnapshot(st)),
      }));
    }
  },

  clearCompare: () => {
    // Undoable for the same reason as clearNested.
    resetCommitMerge();
    set((s) => ({
      compare: null,
      compareName: null,
      compareXml: null,
      compareError: null,
      compareWarnings: [],
      // If the right panel was showing the diff tab, fall back to search so
      // the user doesn't see a blank panel with no compare document loaded.
      rightPanelTab: s.rightPanelTab === "diff" ? "search" : s.rightPanelTab,
      ...commit(s, "edit", docSnapshot(s)),
    }));
  },

  newTab: () =>
    set((s) => {
      const id = genTabId();
      resetCommitMerge();
      return {
        ...blankDoc(),
        docs: { ...s.docs, [s.activeTabId]: extractDoc(s) },
        tabs: [...s.tabs, { id, title: "" }],
        activeTabId: id,
        // A blank document has no compare layer; the diff tab would be blank.
        rightPanelTab: s.rightPanelTab === "diff" ? "search" : s.rightPanelTab,
      };
    }),

  newDocument: () => {
    const s = get();
    // "New document" on an empty, untouched Untitled tab reuses that tab.
    // Adding a second identical Untitled tab made the tab bar look like the
    // app had opened two documents when it had opened none. (The "+" button
    // still always adds a tab - it is an explicit "one more tab" request.)
    const activeBlank =
      !s.recon &&
      !s.error &&
      !s.xml &&
      !s.nested &&
      !s.compare &&
      s.sampleId == null &&
      !isDocDirty({ editSeq: s.editSeq, savedSeq: s.savedSeq });
    const activeTitle = s.tabs.find((tb) => tb.id === s.activeTabId)?.title ?? "";
    if (activeBlank && activeTitle === "") {
      resetCommitMerge();
      set({
        ...blankDoc(),
        tabs: s.tabs.map((tb) => (tb.id === s.activeTabId ? { ...tb, title: "" } : tb)),
      });
      return;
    }
    s.newTab();
  },

  switchTab: (id) => {
    const s = get();
    if (id === s.activeTabId) return;
    resetCommitMerge();
    const docs = { ...s.docs, [s.activeTabId]: extractDoc(s) };
    const raw = docs[id] ?? blankDoc();
    // Parse on first activation: a restored workspace keeps its
    // inactive tabs as raw XML so the startup path never parses them all.
    const target = materializeDoc(raw);
    delete docs[id];
    set({ ...target, docs, activeTabId: id });
    reportLazyFailure(raw, target);
  },

  closeTab: (id) => {
    const s = get();
    resetCommitMerge();
    // Closing the only tab resets it to blank rather than removing it.
    if (s.tabs.length <= 1) {
      set({ ...blankDoc(), tabs: [{ id: s.activeTabId, title: "" }], docs: {} });
      return;
    }
    const idx = s.tabs.findIndex((tb) => tb.id === id);
    const tabs = s.tabs.filter((tb) => tb.id !== id);
    const docs = { ...s.docs };
    delete docs[id];
    if (id !== s.activeTabId) {
      set({ tabs, docs });
      return;
    }
    // Closing the active tab: activate its neighbour and restore its doc.
    const nextTab = tabs[Math.min(idx, tabs.length - 1)];
    const raw = docs[nextTab.id] ?? blankDoc();
    const target = materializeDoc(raw);
    delete docs[nextTab.id];
    set({ ...target, tabs, activeTabId: nextTab.id, docs });
    reportLazyFailure(raw, target);
  },

  openInNewTab: (files) => {
    if (files.length === 0) return;
    // Reuse the current tab when it is blank or only showing a bundled sample;
    // otherwise open a fresh tab so existing work is kept.
    const tabId = claimTabForLoad(get());
    // Multiple files: ask the user whether to merge into one reconciliation or
    // open one tab per file; merging without asking would take that choice away.
    if (files.length > 1) {
      set({ pendingMulti: files, pendingMultiTabId: tabId });
      return;
    }
    writeFilesToTab(tabId, files);
  },

  confirmMerge: () => {
    const files = get().pendingMulti;
    const tabId = get().pendingMultiTabId;
    if (!files || files.length === 0) {
      set({ pendingMulti: null, pendingMultiTabId: null });
      return;
    }
    set({ pendingMulti: null, pendingMultiTabId: null });
    focusTabOrFresh(tabId);
    get().loadMany(files);
    // Say out loud what happened to the files: a merge is never silent. The two
    // locale templates live here because the store layer does not import the
    // i18n dictionaries; the {n} placeholder is replaced with the file count,
    // matching the `mergedToast` entry in i18n.ts.
    const locale = get().locale;
    const tmpl = translations[locale].mergedToast;
    const msg = tmpl.replace("{n}", String(files.length));
    get().showToast(msg, "info");
  },

  confirmTabs: () => {
    const files = get().pendingMulti;
    const tabId = get().pendingMultiTabId;
    if (!files || files.length === 0) {
      set({ pendingMulti: null, pendingMultiTabId: null });
      return;
    }
    set({ pendingMulti: null, pendingMultiTabId: null });
    // Creating one tab per file is relative to the front tab, so bring the tab
    // the drop was aimed at back to the front first. When that tab was closed
    // while the dialog was open, fall back to a FRESH tab: focusing is a no-op
    // then, and loading into the frontmost tab would overwrite a document the
    // user opened in the meantime.
    focusTabOrFresh(tabId);
    // Open each file in its own tab (first one reuses a disposable tab).
    files.forEach((f, i) => {
      if (i > 0) get().newTab();
      get().loadXml(f.text, f.name);
    });
  },

  cancelPendingMulti: () => set({ pendingMulti: null, pendingMultiTabId: null }),

  clearError: () => set({ error: null }),

  openFiles: async (files) => {
    if (files.length === 0) return;
    // Same limit as the desktop shell's native open path (lib.rs): without it,
    // a file the menu refuses could still be dropped onto the window and freeze
    // the tab reading + parsing multi-hundred-MB text.
    const oversized = files.filter((f) => (f.size ?? 0) > MAX_FILE_BYTES);
    if (oversized.length > 0) {
      const st = get();
      const dict = translations[st.locale];
      st.showToast(
        dict.fileTooLarge.replace("{names}", oversized.map((f) => f.name).join(dict.listSeparator)),
        "error",
      );
      if (oversized.length === files.length) return;
    }
    const accepted = files.filter((f) => (f.size ?? 0) <= MAX_FILE_BYTES);
    // Decide WHERE the document goes before reading anything: `f.text()` is
    // async, and the tab that is frontmost when the read finishes may be one
    // the user created meanwhile.
    const multi = accepted.length > 1;
    const beforeTabId = get().activeTabId;
    const tabId = claimTabForLoad(get());
    const createdTab = tabId !== beforeTabId;
    inflightTabs.add(tabId);
    beginLoading();
    // Yield one frame so the overlay paints before the (synchronous) parse +
    // layout blocks the main thread; the frame is raced against a timer because
    // a hidden / occluded window stops painting.
    await nextFrame();
    try {
      const parsed = await Promise.all(
        accepted.map(async (f) => {
          const text = await f.text();
          // A UTF-16 or ISO-8859-1 file "reads" successfully via File.text()
          // but decodes to garbage or mojibake; say so before the parser gets
          // blame for a decoding problem it cannot see.
          const enc = detectEncodingProblem(text);
          if (enc) throw new Error(`${f.name}: ${enc}`);
          return { name: f.name, text };
        }),
      );
      if (multi) {
        // Merge-vs-tabs needs an answer, so show the dialog on the tab the drop
        // was aimed at rather than on whatever is frontmost by then.
        focusTab(tabId);
        set({ pendingMulti: parsed, pendingMultiTabId: tabId });
      } else {
        // Re-opening a file that is already on a tab focuses that tab instead
        // of stacking an indistinguishable duplicate. Comparison is by content,
        // so the same tree under two file names still counts as one document.
        const dup = findOpenTabWithText(parsed[0].text, parsed[0].name, tabId);
        if (dup) {
          if (createdTab) get().closeTab(tabId);
          get().switchTab(dup);
          get().showToast(
            translations[get().locale].alreadyOpenTab.replace("{name}", parsed[0].name),
            "info",
          );
        } else {
          writeFilesToTab(tabId, parsed);
        }
      }
    } catch (e) {
      // Reading a dropped directory / unreadable file rejects here; surface it
      // without clobbering the current document (consistent with loadXml's
      // failure path: only set error, don't touch recon / fileName / xml).
      reportLoadFailure(tabId, friendlyParseError(e, useStore.getState().locale));
    } finally {
      inflightTabs.delete(tabId);
      endLoading();
    }
  },

  setHelpOpen: (on) => set({ helpOpen: on }),

  setSidebarOpen: (on) => set({ sidebarOpen: on }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),

  toggleSwap: (species) =>
    set((s) => ({
      swapped: toggleSwapKeys(s.swapped, s.recon, species),
      ...commit(s),
    })),

  toggleNestedSwap: (species) =>
    set((s) => ({
      nestedSwapped: toggleSwapKeys(s.nestedSwapped, s.nested, species),
      ...commit(s),
    })),

  toggleCompareSwap: (species) =>
    set((s) => ({
      // The compare pane has its OWN mirror set: mirroring a branch in B must
      // not rearrange A (the two documents may not even share the topology).
      compareSwapped: toggleSwapKeys(s.compareSwapped, s.compare, species),
      ...commit(s),
    })),

  optimizeSwaps: (scope = "primary") => {
    const s = get();
    const next = s.recon ? optimizeCrossings(s.recon) : s.swapped;
    // Report the effect on the REAL crossing count: the button used to look
    // like a no-op on documents where the heuristic found nothing to improve.
    if (s.recon) {
      const before = transferCrossings(s.recon, s.swapped);
      const after = transferCrossings(s.recon, next);
      const dict = translations[s.locale];
      const msg =
        computeTransfers(s.recon).length === 0
          ? dict.crossingsNoTransfers
          : after < before
            ? dict.crossingsReduced.replace("{before}", String(before)).replace("{after}", String(after))
            : dict.crossingsNone;
      get().showToast(msg, after < before ? "success" : "info");
    }
    set((st) => ({
      swapped: next,
      // The nested/compare panes follow their own mirror sets; a heuristic
      // pass on the primary drawing no longer silently rearranges them.
      nestedSwapped: scope === "both" && st.nested ? optimizeCrossings(st.nested) : st.nestedSwapped,
      ...commit(st),
    }));
  },

  clearSwaps: () =>
    set((s) => ({
      swapped: new Set<string>(),
      nestedSwapped: new Set<string>(),
      compareSwapped: new Set<string>(),
      ...commit(s),
    })),

  toggleCollapse: (geneId) =>
    set((s) => {
      const next = new Set(s.collapsed);
      if (next.has(geneId)) next.delete(geneId);
      else next.add(geneId);
      return { collapsed: next, ...commit(s) };
    }),

  toggleCompareCollapse: (geneId) =>
    set((s) => {
      const next = new Set(s.compareCollapsed);
      if (next.has(geneId)) next.delete(geneId);
      else next.add(geneId);
      return { compareCollapsed: next, ...commit(s) };
    }),

  setGeneColor: (treeIndex, color) =>
    set((s) => ({ geneColors: { ...s.geneColors, [treeIndex]: color }, ...commit(s) })),

  setCompareGeneColor: (treeIndex, color) =>
    set((s) => ({
      compareGeneColors: { ...s.compareGeneColors, [treeIndex]: color },
      ...commit(s),
    })),

  setAnnotating: (sel) => set({ annotating: sel }),
  setAnnotation: (id, text, color) =>
    set((s) => ({
      annotations: { ...s.annotations, [id]: { text, color } },
      annotating: null,
      ...commit(s),
    })),
  removeAnnotation: (id) =>
    set((s) => {
      const next = { ...s.annotations };
      delete next[id];
      return { annotations: next, annotating: null, ...commit(s) };
    }),

  clearAnnotations: () =>
    set((s) => ({ annotations: {}, annotating: null, ...commit(s) })),

  setLabelOverride: (key, value) =>
    set((s) => {
      const had = Object.prototype.hasOwnProperty.call(s.labelOverrides, key);
      const wanted = !!value && value !== key;
      // Merely clicking a label and tabbing away submits the same text; that
      // would push an undo entry every time, so ⌘Z would appear to do nothing.
      // Only commit when the override set actually changes.
      if (wanted === had && (!had || s.labelOverrides[key] === value)) return {};
      const next = { ...s.labelOverrides };
      if (wanted) next[key] = value;
      else delete next[key];
      return { labelOverrides: next, ...commit(s) };
    }),
  batchReplaceLabels: (find, replace, useRegex, scope) =>
    set((s) => {
      const recon = s.recon;
      if (!recon || !find) return {};
      let regex: RegExp | null = null;
      if (useRegex) {
        try { regex = new RegExp(find, "g"); }
        catch { return {}; }
      }
      const next = { ...s.labelOverrides };
      const labels = new Set<string>();
      if (scope === "species" || scope === "all") {
        for (const n of recon.species.nodes) {
          if (n.children.length === 0) labels.add(n.name);
        }
      }
      if (scope === "gene" || scope === "all") {
        for (const tree of recon.geneTrees) {
          for (const g of tree.nodes) {
            const isLeaf = g.endEvent.type === "leaf";
            const label = isLeaf ? (g.endEvent.geneName || g.name) : g.name;
            if (label) labels.add(label);
          }
        }
      }
      for (const original of labels) {
        const current = next[original] ?? original;
        const updated = regex
          ? current.replace(regex, replace)
          : current.split(find).join(replace);
        if (updated !== original) next[original] = updated;
        else delete next[original];
      }
      return { labelOverrides: next, ...commit(s) };
    }),
  clearLabelOverrides: () =>
    set((s) => ({ labelOverrides: {}, labelOverridesById: {}, ...commit(s) })),

  setLabelOverrideById: (nodeId, value) =>
    set((s) => {
      const had = Object.prototype.hasOwnProperty.call(s.labelOverridesById, nodeId);
      const wanted = !!value;
      if (wanted === had && (!had || s.labelOverridesById[nodeId] === value)) return {};
      const next = { ...s.labelOverridesById };
      if (wanted) next[nodeId] = value;
      else delete next[nodeId];
      return { labelOverridesById: next, ...commit(s) };
    }),

  markDocClean: () =>
    set((s) => ({ savedSeq: s.editSeq })),

  markWorkspaceClean: () =>
    set((s) => ({
      savedSeq: s.editSeq,
      docs: Object.fromEntries(
        Object.entries(s.docs).map(([id, d]) => [id, { ...d, savedSeq: d.editSeq }]),
      ),
    })),

  applyOptionsToAllTabs: () =>
    set((s) => {
      const docs: Record<string, DocState> = {};
      for (const [id, d] of Object.entries(s.docs)) {
        docs[id] = { ...d, layoutOptions: s.layoutOptions, renderOptions: s.renderOptions };
      }
      return { docs };
    }),

  setCompareLinked: (on) => set({ compareLinked: on }),

  renameTab: (id, title) =>
    set((s) => ({
      tabs: s.tabs.map((tb) => (tb.id === id ? { ...tb, title } : tb)),
      // Only the DISPLAY name moves. `idSeed` - the string every node id of
      // this document is hashed from - is deliberately left alone: renaming a
      // tab used to re-seed the document on the next restore, which silently
      // orphaned every annotation, collapsed subtree and per-node rename.
      ...(id === s.activeTabId ? { fileName: title } : {}),
    })),

  setShowLegend: (on) => {
    set({ showLegend: on });
    const prefs = loadPrefs();
    savePrefs({ ...prefs, showLegend: on });
  },
  setMinimap: (on) => {
    set({ minimap: on });
    const prefs = loadPrefs();
    savePrefs({ ...prefs, minimap: on });
  },
  setPngDpi: (n) => {
    // 300 DPI is the publication default; the floor allows screen-resolution
    // exports (72) too. The old floor of 600 forced every quick figure to be
    // huge and pushed large drawings into the canvas-limit downgrade.
    const dpi = Math.max(72, Math.round(n));
    set({ pngDpi: dpi });
    const prefs = loadPrefs();
    savePrefs({ ...prefs, pngDpi: dpi });
  },
  setSampleId: (id) => set({ sampleId: id }),

  setInspector: (v) => set({ inspector: v }),
  setExternalSpeciesTree: (v) => set({ externalSpeciesTree: v }),

  showToast: (msg, kind = "success") => {
    const id = ++toastSeq;
    set({ toast: { id, msg, kind } });
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    // Auto-dismiss after 4 seconds. The timer compares the toast ID, not its
    // text: an identical message shown twice is two different toasts, and the
    // older timer would otherwise clear the newer one early.
    toastTimer = window.setTimeout(() => {
      toastTimer = null;
      const cur = useStore.getState().toast;
      if (cur && cur.id === id) useStore.setState({ toast: null });
    }, TOAST_MS);
  },
  clearToast: () => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
    set({ toast: null });
  },

  openPanel: (tab) => set({ rightPanelOpen: true, rightPanelTab: tab }),
  closePanel: () => set({ rightPanelOpen: false }),
  setRightPanelTab: (tab) => set({ rightPanelTab: tab }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setSearchRegex: (on) => set({ searchRegex: on }),
  setOnlyMatches: (on) => set({ onlyMatches: on }),
  setConfidenceRange: (min, max) => set({ confidenceMin: min, confidenceMax: max }),
  toggleEventFilter: (k) =>
    set((s) => {
      const eventFilter = { ...s.eventFilter, [k]: !s.eventFilter[k] };
      const prefs = loadPrefs();
      savePrefs({ ...prefs, eventFilter });
      return { eventFilter };
    }),
  resetEventFilter: () => {
    const eventFilter = { ...ALL_EVENTS };
    const prefs = loadPrefs();
    savePrefs({ ...prefs, eventFilter });
    set({ eventFilter });
  },
  toggleFamilyFilter: (index) =>
    set((s) => {
      // null (all) -> start an explicit set that excludes the toggled family.
      const all = s.recon ? s.recon.geneTrees.map((t) => t.index) : [];
      const next = new Set(s.familyFilter ?? all);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      // Back to "all selected" collapses to null (no filter).
      return { familyFilter: next.size === all.length ? null : next };
    }),
  clearFamilyFilter: () => set({ familyFilter: null }),
  clearSearchFilter: () =>
    set({
      searchQuery: "",
      searchRegex: false,
      // "Show only matches" is part of the filter state: leaving it on made
      // the tree stay hidden after Clear, with the checkbox greyed out.
      onlyMatches: false,
      eventFilter: { ...ALL_EVENTS },
      familyFilter: null,
      confidenceMin: 0,
      confidenceMax: 1,
    }),
  locateGene: (geneId, pane) =>
    set((s) => ({ locate: { geneId, nonce: (s.locate?.nonce ?? 0) + 1, pane } })),
  clearLocate: () => set({ locate: null }),

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return {};
      resetCommitMerge();
      const prev = s.past[s.past.length - 1];
      const next: Pick<AppState, "past" | "future"> = {
        past: s.past.slice(0, -1),
        // Carry the current document so a subsequent redo can restore it:
        // `snapshot` alone omits `doc`, which would lose the opened file on
        // open → undo → redo.
        future: [...s.future, { ...snapshot(s), doc: docSnapshot(s) }].slice(-HISTORY_LIMIT),
      };
      if (prev.doc) {
        // Full document restore (undo an open/load), updating the tab title.
        const restoredDoc = prev.doc;
        return {
          ...next,
          ...docFieldsFrom(prev),
          ...editFieldsFrom(prev),
          annotating: null,
          tabs: s.tabs.map((tb) =>
            // The document's OWN name, null included: a stale tab title would
            // be persisted as the id seed when this tab moves to the background.
            tb.id === s.activeTabId ? { ...tb, title: restoredDoc.fileName } : tb,
          ),
        };
      }
      return { ...next, ...editFieldsFrom(prev) };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return {};
      resetCommitMerge();
      const nextSnap = s.future[s.future.length - 1];
      const next: Pick<AppState, "past" | "future"> = {
        future: s.future.slice(0, -1),
        past: [...s.past, { ...snapshot(s), doc: docSnapshot(s) }].slice(-HISTORY_LIMIT),
      };
      if (nextSnap.doc) {
        const restoredDoc = nextSnap.doc;
        return {
          ...next,
          ...docFieldsFrom(nextSnap),
          ...editFieldsFrom(nextSnap),
          annotating: null,
          tabs: s.tabs.map((tb) =>
            tb.id === s.activeTabId ? { ...tb, title: restoredDoc.fileName } : tb,
          ),
        };
      }
      return { ...next, ...editFieldsFrom(nextSnap) };
    }),

  applyViewState: (v) =>
    set((s) => {
      resetCommitMerge();
      const resetHistory = v.resetHistory ?? true;
      return {
      ...(resetHistory ? { past: [], future: [] } : {}),
      layoutOptions: v.layoutOptions
        ? { ...s.layoutOptions, ...v.layoutOptions }
        : s.layoutOptions,
      renderOptions: v.renderOptions
        ? { ...s.renderOptions, ...v.renderOptions }
        : s.renderOptions,
      themeId: v.themeId ?? s.themeId,
      resolvedThemeId:
        v.themeId === "system"
          ? window.matchMedia?.("(prefers-color-scheme: dark)")?.matches
            ? "dark"
            : "light"
          : (v.themeId as "light" | "dark") ?? s.resolvedThemeId,
      swapped: v.swapped ? new Set(v.swapped) : s.swapped,
      nestedSwapped: v.nestedSwapped ? new Set(v.nestedSwapped) : s.nestedSwapped,
      compareSwapped: v.compareSwapped ? new Set(v.compareSwapped) : s.compareSwapped,
      collapsed: v.collapsed ? new Set(v.collapsed) : s.collapsed,
      compareCollapsed: v.compareCollapsed ? new Set(v.compareCollapsed) : s.compareCollapsed,
      geneColors: v.geneColors ?? s.geneColors,
      compareGeneColors: v.compareGeneColors ?? s.compareGeneColors,
      annotations: v.annotations ?? s.annotations,
      labelOverrides: v.labelOverrides ?? s.labelOverrides,
      labelOverridesById: v.labelOverridesById ?? s.labelOverridesById,
      onlyMatches: v.onlyMatches ?? s.onlyMatches,
      // A restore IS the clean baseline unless the caller says otherwise:
      // restored documents used to be born with a dirty dot.
      ...(v.clean ? { savedSeq: s.editSeq } : {}),
      };
    }),

  setLayout: (patch) => {
    set((s) => {
      const next: Partial<Pick<AppState, "layoutOptions" | "past" | "future">> = {
        layoutOptions: { ...s.layoutOptions, ...patch },
      };
      // Merge with undo history (same-kind consecutive slider drags).
      Object.assign(next, commit(s, "layout"));
      return next as Partial<AppState>;
    });
    flashRendering();
  },

  setRender: (patch) => {
    set((s) => {
      const nextRender = { ...s.renderOptions, ...patch };
      // Switching orientation resets the (per-role) tip-label angle to the
      // sensible default for the new orientation (top/bottom = -90, else 0).
      if (patch.orientation && patch.orientation !== s.renderOptions.orientation) {
        const angle = defaultLabelAngle(patch.orientation);
        nextRender.speciesLabelStyle = { ...nextRender.speciesLabelStyle, angle };
        nextRender.geneTipLabelStyle = { ...nextRender.geneTipLabelStyle, angle };
        nextRender.geneInternalLabelStyle = { ...nextRender.geneInternalLabelStyle, angle };
      }
      const next: Partial<Pick<AppState, "renderOptions" | "past" | "future">> = {
        renderOptions: nextRender,
      };
      Object.assign(next, commit(s, "render"));
      return next as Partial<AppState>;
    });
    flashRendering();
  },

  setTheme: (id) => {
    const resolved: "light" | "dark" =
      id === "system"
        ? window.matchMedia?.("(prefers-color-scheme: dark)")?.matches
          ? "dark"
          : "light"
        : id;
    set({ themeId: id, resolvedThemeId: resolved });
    // Persist the preference so it survives restarts.
    const prefs = loadPrefs();
    savePrefs({ ...prefs, themeId: id });
  },
  syncSystemTheme: () =>
    set((s) => {
      if (s.themeId !== "system") return {};
      const dark =
        window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ?? false;
      return { resolvedThemeId: dark ? "dark" : "light" };
    }),
  setLocale: (locale) => {
    set({ locale });
    const prefs = loadPrefs();
    savePrefs({ ...prefs, locale });
  },
}));

/* ------------------------------------------------------------------ *
 * Loading overlay: ref-counted                                       *
 * ------------------------------------------------------------------ */

/** Number of in-flight async tasks. A plain boolean that every task cleared in
 *  its `finally` would let the first finished drop hide a second one that is
 *  still reading, so the overlay counts instead of flagging. */
let loadingTasks = 0;

function beginLoading(): void {
  loadingTasks += 1;
  useStore.setState({ loading: true });
}

function endLoading(): void {
  loadingTasks = Math.max(0, loadingTasks - 1);
  if (loadingTasks === 0) useStore.setState({ loading: false });
}

/* ------------------------------------------------------------------ *
 * Async opens: destination tab captured up front             *
 * ------------------------------------------------------------------ */

/** Tabs claimed by an in-flight async open. */
const inflightTabs = new Set<string>();

/** Choose the tab an open is going to write into. Called synchronously, BEFORE
 *  the (async) file read, so the document can never end up in a tab the user
 *  created meanwhile - nor in none at all. */
function claimTabForLoad(s: AppState): string {
  // Reuse the current tab when it is blank or only showing a bundled sample
  // that the user has NOT edited; otherwise open a fresh tab so existing work
  // is kept. A tab another read is already heading for is not up for reuse.
  const disposable =
    ((!s.recon && !s.error) || s.sampleId !== null) &&
    !isDocDirty({ editSeq: s.editSeq, savedSeq: s.savedSeq });
  if (disposable && !inflightTabs.has(s.activeTabId)) return s.activeTabId;
  s.newTab();
  return useStore.getState().activeTabId;
}

/** The tab already showing exactly this source file, if any. Compares the
 *  stored file name AND its text: re-opening the same file focuses its tab,
 *  while two different files that happen to share a sample body are not
 *  collapsed into one. */
function findOpenTabWithText(text: string, name: string, excludeTabId: string): string | null {
  const s = useStore.getState();
  if (s.activeTabId !== excludeTabId && s.fileName === name && s.xml === text) return s.activeTabId;
  for (const tb of s.tabs) {
    if (tb.id === excludeTabId) continue;
    const d = s.docs[tb.id];
    if (d && d.fileName === name && d.xml === text) return tb.id;
  }
  return null;
}

/** Bring `tabId` back to the front; no-op when it already is frontmost or gone. */
function focusTab(tabId: string | null): void {
  const s = useStore.getState();
  if (!tabId || tabId === s.activeTabId) return;
  if (s.tabs.some((t) => t.id === tabId)) s.switchTab(tabId);
}

/**
 * Bring `tabId` back to the front, or open a FRESH tab when it no longer
 * exists. Plain `focusTab` is a no-op for a closed tab, which made
 * confirmMerge write the merged document into whatever tab the user had open
 * in the meantime - overwriting unrelated work.
 */
function focusTabOrFresh(tabId: string | null): void {
  const s = useStore.getState();
  if (tabId && s.tabs.some((t) => t.id === tabId)) {
    focusTab(tabId);
    return;
  }
  // Target gone: a fresh tab guarantees the load cannot clobber anything.
  if (s.recon || s.error) s.newTab();
}

/** Write already-read files into one specific tab, which may well be in the
 *  background: then the tab's stashed document is patched (and gets its own
 *  undo entry) instead of disturbing whatever is frontmost. */
function writeFilesToTab(tabId: string, files: { name: string; text: string }[]): void {
  const s = useStore.getState();
  if (!s.tabs.some((t) => t.id === tabId)) {
    // The tab was closed while the file was being read: reopen the document in
    // a fresh tab rather than dropping it on the floor.
    s.openInNewTab(files);
    return;
  }
  if (tabId === s.activeTabId) {
    const first = files[0];
    if (first) s.loadXml(first.text, first.name);
    return;
  }
  const doc = s.docs[tabId] ?? blankDoc();
  const load = loadDoc(files);
  const entry = entryFromSlice(doc);
  useStore.setState((st) => ({
    docs: {
      ...st.docs,
      [tabId]: {
        ...doc,
        ...(load.ok ? load.patch : { error: load.error, warnings: [] }),
        past: [...doc.past, entry].slice(-HISTORY_LIMIT),
        future: [],
      },
    },
    tabs: load.ok
      ? st.tabs.map((tb) => (tb.id === tabId ? { ...tb, title: load.title || null } : tb))
      : st.tabs,
  }));
  if (!load.ok) reportLoadFailure(tabId, load.error);
}

/** Surface a failed read for one tab: the recoverable error panel when that tab
 *  is the one being looked at; otherwise the error is recorded on the tab's own
 *  document (so the panel appears when the user opens it) and a toast names the
 *  tab, because a background failure must not hijack the front document. */
function reportLoadFailure(tabId: string, message: string): void {
  const s = useStore.getState();
  if (tabId === s.activeTabId) {
    useStore.setState({ error: message, warnings: [] });
    return;
  }
  const meta = s.tabs.find((t) => t.id === tabId);
  const doc = s.docs[tabId];
  if (doc) {
    useStore.setState((st) => ({
      docs: { ...st.docs, [tabId]: { ...doc, error: message, warnings: [] } },
    }));
  }
  // An unnamed tab is named by the dictionary; its internal id must not appear
  // in human-readable text (GLOSSARY rule 1, STYLE-GUIDE 5.3).
  const dict = translations[s.locale];
  const shown = meta?.title || dict.untitledTab;
  s.showToast(dict.tabFileOpenFailed.replace("{title}", shown), "error");
}

/* ------------------------------------------------------------------ *
 * Lazily restored tabs                                       *
 * ------------------------------------------------------------------ */

/** Parse a stashed tab that a session / crash restore deliberately left
 *  unparsed, so the whole workspace is not parsed before first paint. Runs once
 *  per restored tab, on first activation; ordinary documents pass through. */
function materializeDoc(doc: DocState): DocState {
  const saved = doc.lazyDoc;
  if (!saved) return doc;
  const next: DocState = { ...doc, lazyDoc: null };
  // Each layer's ids are hashed from the name the session stored, or from the
  // exact seed an earlier build used when it stored none (PARSE_SEEDS): a
  // different seed would silently orphan that tab's persisted collapse, swap
  // and annotation sets, which are keyed by node id. `title` shares `fileName`'s
  // seed, so a nameless document's ids never depend on its role.
  try {
    const files = saved.sourceFiles ?? [];
    // The seed the ids are hashed from: the one the session stored, else the
    // display title of a session written before seeds were recorded, else the
    // exact seed an earlier build used (PARSE_SEEDS).
    const seed = saved.idSeed || saved.title || PARSE_SEEDS.title;
    next.recon = files.length > 1 ? parseMerged(files) : parseOne(saved.xml, seed);
    next.warnings = next.recon.warnings;
    next.error = null;
    // The tab now carries a parsed document: record the seed its ids came from,
    // so a later rename of the tab cannot re-seed it on the next restore.
    next.idSeed = files.length > 1 ? null : seed;
  } catch (e) {
    // Keep the document (its XML stays in the workspace and keeps being
    // autosaved) and report why it cannot be drawn.
    next.recon = null;
    next.warnings = [];
    next.error = friendlyParseError(e, useStore.getState().locale);
  }
  if (saved.nestedXml) {
    try {
      next.nested = parseOne(saved.nestedXml, saved.nestedName || PARSE_SEEDS.nestedName);
    } catch (e) {
      next.nestedError = friendlyParseError(e, useStore.getState().locale);
    }
  }
  if (saved.compareXml) {
    try {
      next.compare = parseOne(saved.compareXml, saved.compareName || PARSE_SEEDS.compareName);
    } catch (e) {
      next.compareError = friendlyParseError(e, useStore.getState().locale);
    }
  }
  return next;
}

/** Tell the user - by name - when a lazily restored tab turns out not to parse.
 *  The tab and its raw document stay in the workspace; only its drawing is
 *  missing. */
function reportLazyFailure(raw: DocState, doc: DocState): void {
  if (!raw.lazyDoc || !doc.error) return;
  const s = useStore.getState();
  const dict = translations[s.locale];
  const tabTitle = s.tabs.find((t) => t.id === s.activeTabId)?.title;
  // An unnamed restored tab is named by the dictionary, never by an English
  // placeholder that would show up verbatim in the Chinese UI (STYLE-GUIDE 5.3).
  const title = tabTitle || raw.lazyDoc.title || raw.fileName || dict.untitledTab;
  s.showToast(dict.tabCorrupt.replace("{title}", title), "error");
}

/* ------------------------------------------------------------------ *
 * Mirrored clades keyed by species identity                  *
 * ------------------------------------------------------------------ */

/**
 * Keys that identify one species clade in the mirror set.
 *
 * A species *name* is not unique: recPhyloXML / NHX documents routinely carry
 * the same - or an empty - name on several clades, so a set keyed by name alone
 * mirrors every clade that shares it on a single click. The per-node identity
 * (the content-derived species node id) is therefore stored whenever it can be
 * resolved.
 *
 * The matching name is kept alongside it on purpose: the layout engine looks
 * mirrored clades up by name (layout/species.ts, layout/optimize.ts), so a set
 * holding only the id would leave that clade unmirrored in the drawing.
 */
function swapKeysFor(recon: Reconciliation | null, species: string): string[] {
  if (!recon) return [species];
  const nodes = recon.species.nodes;
  const byId = nodes.filter((n) => n.id === species);
  if (byId.length > 0) return [species, ...byId.map((n) => n.name)];
  const byName = nodes.filter((n) => n.name === species);
  if (byName.length === 0) return [species];
  return [species, ...byName.map((n) => n.id)];
}

function toggleSwapKeys(
  current: Set<string>,
  recon: Reconciliation | null,
  species: string,
): Set<string> {
  const next = new Set(current);
  const keys = swapKeysFor(recon, species);
  if (!next.has(species)) {
    for (const key of keys) next.add(key);
    return next;
  }
  for (const key of keys) next.delete(key);
  // A name another mirrored clade depends on must survive this un-mirror.
  const nameById = new Map(
    (recon?.species.nodes ?? []).map((n): [string, string] => [n.id, n.name]),
  );
  for (const key of [...next]) {
    const name = nameById.get(key);
    if (name) next.add(name);
  }
  return next;
}

/* ------------------------------------------------------------------ *
 * Toast                                                              *
 * ------------------------------------------------------------------ */

let toastSeq = 0;
let toastTimer: number | null = null;

/** Briefly flash the "Rendering…" indicator after a layout/style change so a
 *  slow rearrange is visibly "busy" rather than looking frozen. */
let renderingTimer: number | null = null;
function flashRendering(): void {
  if (useStore.getState().rendering) return;
  useStore.setState({ rendering: true });
  if (renderingTimer !== null) window.clearTimeout(renderingTimer);
  renderingTimer = window.setTimeout(() => {
    useStore.setState({ rendering: false });
    renderingTimer = null;
  }, 350);
}

/**
 * Turn a parser throw into a human-readable message, matching the app's actual
 * capability (recPhyloXML / NHX / Newick). The raw technical error is kept as
 * context but the headline is actionable.
 */
export function friendlyParseError(e: unknown, locale: "zh" | "en" = "en"): string {
  const t = translations[locale] ?? translations.en;
  const raw = e instanceof Error ? e.message : String(e);
  const shown = localizeDiagnostic(raw, locale);
  if (/empty|no files/i.test(raw)) {
    return translations[locale].parseEmptyFile;
  }
  if (/newer version/i.test(raw)) {
    return shown;
  }
  if (/not valid json/i.test(raw)) {
    return shown;
  }
  // Keep the technical detail (line numbers etc. when the parser provides
  // them) but preface it with the supported formats, so a hint from one parser
  // never contradicts what the app can actually open.
  return `${shown}\n\n${t.supportedFormats.replace("{formats}", SUPPORTED_FORMATS)}`;
}

// Compile-time guard: every per-document (DocState) field must also exist on
// AppState with a compatible type, so the tab stash/restore (extractDoc /
// blankDoc / switchTab) can never reference a field the flat state lacks.
// Adding a field to DocState without adding it to AppState fails to compile.
type _AppCoversDocState = Pick<AppState, keyof DocState> extends DocState ? true : never;
const _appCoversDocState: _AppCoversDocState = true;
void _appCoversDocState;
