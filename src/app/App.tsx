import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { layout } from "../layout";
import { countLabel, htmlLang, intlTag, useT } from "../i18n";
import { agreementPct, speciesAgreementPct, computeDiff } from "../analysis/compare";
import { desktopTakePendingFiles, onDesktopOpenFile, onDesktopOpenFailed } from "../platform/desktop";
import { themes } from "../render/theme";
import { useStore, type ToastData } from "../state/store";
import { isOnboarded, loadPrefs, savePrefs } from "../state/prefs";
import { restoreAutosave, clearAutosaveSnapshot } from "../state/autosave";
import { samples } from "../samples";
import { APP_NAME } from "../version";
import { Canvas, type ViewSync } from "./Canvas";
import { labelExtentsFor } from "../render/labelExtents";
import { AnnotationEditor } from "./AnnotationEditor";
import { Legend } from "./Legend";
import { NodeInspector } from "./NodeInspector";
import { RightPanel } from "./RightPanel";
import { Sidebar } from "./Sidebar";
import { TabBar } from "./TabBar";
import { MenuBar, type ExportPane } from "./MenuBar";
import { Icon, IconSwap } from "./Icon";
import { modalOpen, usePresence } from "./hooks";

/** A referentially-stable empty set: the nested view has no collapse state. */
const NO_COLLAPSE: Set<string> = new Set();

const SPLIT_ORIENT_KEY = "rpv.split.orientation";

/**
 * Put the caret in the analysis panel's search field. Opening the tab alone
 * leaves focus on <body>, so the user's next keystroke is swallowed by the
 * global shortcut layer instead of typing a query. The panel mounts on a
 * later commit, so retry for a few frames - with a timer rather than
 * requestAnimationFrame, which never fires on a non-painting page.
 */
function focusSearchField(attempts = 8): void {
  const el = document.querySelector<HTMLInputElement>('input[name="rp-search"]');
  if (el) {
    el.focus();
    el.select();
    return;
  }
  if (attempts > 0) setTimeout(() => focusSearchField(attempts - 1), 16);
}
import { EmptyState } from "./EmptyState";
import { HelpOverlay } from "./HelpOverlay";
import { Settings } from "./Settings";
import { Onboarding } from "./Onboarding";
import { TooltipProvider } from "./Tooltip";
import { useGlobalShortcuts, useFocusTrap, isTextInput, useFocusMatches, useFocusMatchesFor } from "./hooks";
import { requestCloseTab } from "./closeRequest";

export function App() {
  const t = useT();
  const recon = useStore((s) => s.recon);
  const error = useStore((s) => s.error);
  const nested = useStore((s) => s.nested);
  const nestedError = useStore((s) => s.nestedError);
  const compare = useStore((s) => s.compare);
  const compareName = useStore((s) => s.compareName);
  const compareError = useStore((s) => s.compareError);
  const fileName = useStore((s) => s.fileName);
  const layoutOptions = useStore((s) => s.layoutOptions);
  const renderOptions = useStore((s) => s.renderOptions);
  const resolvedThemeId = useStore((s) => s.resolvedThemeId);
  const locale = useStore((s) => s.locale);
  const syncSystemTheme = useStore((s) => s.syncSystemTheme);
  const openInNewTab = useStore((s) => s.openInNewTab);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const setSidebarOpen = useStore((s) => s.setSidebarOpen);
  const rightPanelOpen = useStore((s) => s.rightPanelOpen);
  const openPanel = useStore((s) => s.openPanel);
  const rightPanelTab = useStore((s) => s.rightPanelTab);
  const swapped = useStore((s) => s.swapped);
  const nestedSwapped = useStore((s) => s.nestedSwapped);
  const compareSwapped = useStore((s) => s.compareSwapped);
  const toggleSwap = useStore((s) => s.toggleSwap);
  const toggleNestedSwap = useStore((s) => s.toggleNestedSwap);
  const toggleCompareSwap = useStore((s) => s.toggleCompareSwap);
  const collapsed = useStore((s) => s.collapsed);
  const compareCollapsed = useStore((s) => s.compareCollapsed);
  const toggleCollapse = useStore((s) => s.toggleCollapse);
  const toggleCompareCollapse = useStore((s) => s.toggleCompareCollapse);
  const geneColors = useStore((s) => s.geneColors);
  const compareGeneColors = useStore((s) => s.compareGeneColors);
  const labelOverrides = useStore((s) => s.labelOverrides);
  const labelOverridesById = useStore((s) => s.labelOverridesById);
  const annotations = useStore((s) => s.annotations);
  const onlyMatches = useStore((s) => s.onlyMatches);
  const compareLinked = useStore((s) => s.compareLinked);
  const setCompareLinked = useStore((s) => s.setCompareLinked);
  const locate = useStore((s) => s.locate);
  const showLegend = useStore((s) => s.showLegend);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const openFiles = useStore((s) => s.openFiles);
  const loading = useStore((s) => s.loading);
  const rendering = useStore((s) => s.rendering);
  const setHelpOpen = useStore((s) => s.setHelpOpen);
  const closePanel = useStore((s) => s.closePanel);
  const pendingMulti = useStore((s) => s.pendingMulti);
  const confirmMerge = useStore((s) => s.confirmMerge);
  const confirmTabs = useStore((s) => s.confirmTabs);
  const cancelPendingMulti = useStore((s) => s.cancelPendingMulti);
  const clearError = useStore((s) => s.clearError);
  const loadXml = useStore((s) => s.loadXml);
  const loadNestedXml = useStore((s) => s.loadNestedXml);
  const loadCompareXml = useStore((s) => s.loadCompareXml);
  const setSampleId = useStore((s) => s.setSampleId);
  const pendingRestore = useStore((s) => s.pendingRestore);
  // A closing chooser/prompt keeps its last content mounted for the exit
  // transition; the store already nulled the live value by then.
  const lastPendingMulti = useRef(pendingMulti);
  if (pendingMulti) lastPendingMulti.current = pendingMulti;
  const lastPendingRestore = useRef(pendingRestore);
  if (pendingRestore) lastPendingRestore.current = pendingRestore;
  const multiPresence = usePresence(!!pendingMulti, 200);
  const restorePresence = usePresence(!!pendingRestore, 200);
  const theme = themes[resolvedThemeId];
  const [dragOver, setDragOver] = useState(false);
  // Nested dragenter/dragleave events fire as the pointer crosses child
  // elements; a counter keeps the drop overlay stable (no flicker) until the
  // drag actually leaves the app surface or drops.
  const dragDepth = useRef(0);
  // Split orientation for nested/compare: vertical stacking wastes the wide
  // half of a landscape window, so a side-by-side arrangement is available.
  const [splitRow, setSplitRow] = useState(
    () => localStorage.getItem(SPLIT_ORIENT_KEY) !== "row",
  );
  // Presentation mode: hide both panels and give the drawing the window.
  const [presenting, setPresenting] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(() => loadPrefs().panelWidths?.sidebar ?? 360);
  const resizing = useRef(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(() => loadPrefs().panelWidths?.right ?? 400);
  const resizingRight = useRef(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [onboardVisible, setOnboardVisible] = useState(false);
  const [diffHidden, setDiffHidden] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const multiDialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(!!pendingMulti, multiDialogRef);

  // Linked-view sync between the two compare panes.
  const [viewA, setViewA] = useState<ViewSync | null>(null);
  const [viewB, setViewB] = useState<ViewSync | null>(null);
  const onPrimaryView = useCallback((v: ViewSync) => setViewA(v), []);
  const onCompareView = useCallback((v: ViewSync) => setViewB(v), []);

  const setSplitRowPersist = (row: boolean) => {
    setSplitRow(row);
    try {
      localStorage.setItem(SPLIT_ORIENT_KEY, row ? "column" : "row");
    } catch {
      // ignore
    }
  };

  const onResizeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    resizing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add("active");
  };
  const onResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizing.current) return;
    setSidebarWidth(Math.max(360, Math.min(560, e.clientX)));
  };
  const onResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    resizing.current = false;
    e.currentTarget.classList.remove("active");
    // Persist the sidebar width so it survives restarts.
    const prefs = loadPrefs();
    savePrefs({ ...prefs, panelWidths: { sidebar: sidebarWidth, right: rightPanelWidth } });
  };

  const onRightResizeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    resizingRight.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add("active");
  };
  const onRightResizeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!resizingRight.current) return;
    // The floor keeps all six analysis tabs on one row (compare mode adds
    // Diff); below it the tab bar would have to wrap or scroll.
    setRightPanelWidth(Math.max(380, Math.min(680, window.innerWidth - e.clientX)));
  };
  const onRightResizeUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    resizingRight.current = false;
    e.currentTarget.classList.remove("active");
    // Persist the right panel width so it survives restarts.
    const prefs = loadPrefs();
    savePrefs({ ...prefs, panelWidths: { sidebar: sidebarWidth, right: rightPanelWidth } });
  };

  // How the renderer will draw the tip labels, in the numbers the layout needs
  // to reserve room for them. Memoised once per document + label style, because
  // it is recomputed only when a label changes, not on every pan/zoom.
  const labelExtents = useMemo(
    () =>
      recon
        ? labelExtentsFor(recon, renderOptions, labelOverrides, labelOverridesById, annotations)
        : null,
    [recon, renderOptions, labelOverrides, labelOverridesById, annotations],
  );
  const nestedExtents = useMemo(
    () => (nested ? labelExtentsFor(nested, renderOptions, labelOverrides, labelOverridesById) : null),
    [nested, renderOptions, labelOverrides, labelOverridesById],
  );
  const compareExtents = useMemo(
    () => (compare ? labelExtentsFor(compare, renderOptions, labelOverrides, labelOverridesById) : null),
    [compare, renderOptions, labelOverrides, labelOverridesById],
  );

  const result = useMemo(
    () =>
      recon
        ? layout(recon, layoutOptions, swapped, collapsed, renderOptions.curved, labelExtents)
        : null,
    [recon, layoutOptions, swapped, collapsed, renderOptions.curved, labelExtents],
  );
  const nestedResult = useMemo(
    () =>
      // The nested (host) drawing has no independent collapse UI, so it must NOT
      // reuse the primary document's `collapsed` set: node ids are content-
      // derived, so an identical subtree would collapse in both views.
      nested
        ? layout(nested, layoutOptions, nestedSwapped, NO_COLLAPSE, renderOptions.curved, nestedExtents)
        : null,
    [nested, layoutOptions, nestedSwapped, renderOptions.curved, nestedExtents],
  );
  // The compare pane carries its OWN mirror/collapse state: A and B may not
  // even share a topology, and mirroring a branch in B used to rearrange A.
  const compareResult = useMemo(
    () =>
      compare
        ? layout(compare, layoutOptions, compareSwapped, compareCollapsed, renderOptions.curved, compareExtents)
        : null,
    [compare, layoutOptions, compareSwapped, compareCollapsed, renderOptions.curved, compareExtents],
  );
  const diff = useMemo(
    () => (recon && compare ? computeDiff(recon, compare) : null),
    [recon, compare],
  );

  // Shared memoised search/filter computation (deduplicated with RightPanel).
  const { idSet: focusPrimary, matches: focusPrimaryMatches } = useFocusMatches();
  const { idSet: focusNested } = useFocusMatchesFor(nested, recon);
  // Compare mode has its OWN document, so it needs its own match set: the ids in
  // `focusPrimary` belong to the primary document and never match a node of the
  // compared one, which made "show only matches" blank the whole second pane.
  const { idSet: focusCompare } = useFocusMatchesFor(compare, recon);

  // Panes to export (WYSIWYG): both panes in nested/compare split, else one.
  const exportPanes = useMemo<ExportPane[]>(() => {
    if (!result) return [];
    // "Show only matches" must drop (not just dim) non-matching nodes in the
    // export too, and user label renames must survive into the exported figure.
    const ho = onlyMatches && focusPrimary ? focusPrimary : null;
    const hoNested = onlyMatches && focusNested ? focusNested : null;
    const hoCompare = onlyMatches && focusCompare ? focusCompare : null;
    if (nestedResult && nested) {
      return [
        { result, highlight: focusPrimary, hideOutside: ho, labelOverrides, labelOverridesById, title: t.paneGeneSymbiont },
        { result: nestedResult, highlight: focusNested, hideOutside: hoNested, labelOverrides, labelOverridesById, title: t.paneSymbiontHost },
      ];
    }
    if (compareResult && compare && diff) {
      const hide = diffHidden ? null : diff.disagreeA;
      const hideB = diffHidden ? null : diff.disagreeB;
      return [
        { result, highlight: hide, hideOutside: ho, labelOverrides, labelOverridesById, title: fileName ?? t.paneTagA },
        { result: compareResult, highlight: hideB, hideOutside: hoCompare, labelOverrides, labelOverridesById, title: compareName ?? t.paneTagB, geneColors: compareGeneColors },
      ];
    }
    return [{ result, highlight: focusPrimary, hideOutside: ho, labelOverrides, labelOverridesById }];
  }, [
    result,
    nested,
    nestedResult,
    compare,
    compareResult,
    diff,
    diffHidden,
    focusPrimary,
    focusNested,
    focusCompare,
    compareGeneColors,
    onlyMatches,
    labelOverrides,
    labelOverridesById,
    t,
    fileName,
    compareName,
  ]);

  // Sync <html data-theme> and <html lang> with the current theme/locale.
  // lang is essential for screen readers to pronounce the document correctly.
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedThemeId;
    document.documentElement.lang = htmlLang[locale];
    document.body.style.background = theme.background;
  }, [theme, resolvedThemeId, locale]);

  // The window (and OS task switcher) should name the open document.
  useEffect(() => {
    document.title = fileName ? `${fileName} — ${APP_NAME}` : APP_NAME;
  }, [fileName]);

  // Listen for OS dark/light changes so "system" theme follows in real time.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => syncSystemTheme();
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [syncSystemTheme]);

  // Centralised keyboard shortcuts: undo/redo (⌘Z / ⌘⇧Z / ⌘Y), search (⌘F),
  // help (?) and presentation (P). Uses the shared useGlobalShortcuts hook
  // with a unified input-field guard.
  useGlobalShortcuts((e) => {
    if (isTextInput(e)) return;
    if ((e.metaKey || e.ctrlKey) && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (k === "y") {
        e.preventDefault();
        redo();
      } else if (k === "f") {
        // ⌘F: jump straight to the search field in the analysis panel.
        e.preventDefault();
        openPanel("search");
        focusSearchField();
      }
      return;
    }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === "?") {
      e.preventDefault();
      setHelpOpen(true);
    } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "p" || e.key === "P")) {
      e.preventDefault();
      setPresenting((v) => !v);
    }
  });

  // Escape collapses the analysis panel — but never while a presentation is
  // up (there it exits the presentation) and never "through" a modal. Each
  // dialog handles its own Escape. "Clear the selection" is deliberately not
  // claimed here because selection lives inside the canvas and is cleared by
  // clicking empty space.
  useGlobalShortcuts(
    (e) => {
      if (e.key !== "Escape" || isTextInput(e)) return;
      if (presenting) {
        e.preventDefault();
        setPresenting(false);
        return;
      }
      if (modalOpen()) return;
      // An open menu consumes its own Escape (closing the menu); the panel
      // must not also close on that same keypress.
      if (document.querySelector(".dropdown-menu")) return;
      e.preventDefault();
      closePanel();
      // "Close panel / clear selection": the click-driven lineage highlight and
      // the inspector live in the canvas, so Esc has to reach them explicitly.
      document.dispatchEvent(new CustomEvent("rpv:clear-selection"));
      useStore.getState().setInspector(null);
    },
    { allowInModals: true },
  );

  // Document-level navigation the help panel promises - Delete closes the
  // active tab, arrows / Home / End move between document tabs. They used to
  // fire only while a tab (or the panel tablist) held focus, so the same key
  // worked or did nothing depending on where the click happened last. A focused
  // canvas node stops propagation on its own arrow handling, so in-canvas node
  // navigation keeps precedence over tab switching.
  useGlobalShortcuts((e) => {
    if (isTextInput(e)) return;
    // Only act from a non-interactive focus (body / canvas background). A
    // focused button, tab, slider or panel tab has its OWN arrow / delete
    // semantics, and letting the document-level handler fire there too would
    // switch tabs under the user's hands.
    const ae = document.activeElement as HTMLElement | null;
    if (
      ae &&
      ae !== document.body &&
      ae.closest('button, input, select, textarea, a[href], [role], [tabindex]')
    ) {
      return;
    }
    const s = useStore.getState();
    if (e.key === "Delete") {
      e.preventDefault();
      if (s.tabs.length > 0) requestCloseTab(s.activeTabId);
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    if (s.tabs.length < 2) return;
    e.preventDefault();
    const idx = s.tabs.findIndex((tb) => tb.id === s.activeTabId);
    let next = idx;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = s.tabs.length - 1;
    else if (e.key === "ArrowRight") next = (idx + 1) % s.tabs.length;
    else next = (idx - 1 + s.tabs.length) % s.tabs.length;
    const tab = s.tabs[next];
    if (tab) s.switchTab(tab.id);
  });

  // Presentation mode is meant to be a full-screen, chrome-free view: hide the
  // menu bar and ask the browser for fullscreen (best effort - some embeds
  // refuse, and the drawing is still maximised without it).
  useEffect(() => {
    if (presenting) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [presenting]);

  // Panel widths saved on a wide screen must not crush the canvas on a small
  // one: clamp both to the current viewport. Narrow FIRST launches collapse
  // the panels outright (the old resize-crossing logic never fired on load,
  // so a 900px window opened with both panels open and a sliver of canvas).
  // Thresholds keep ≥ ~700px of canvas: at 1024 with both panels open the
  // legend, stats pill and hint chip collided three-way.
  useEffect(() => {
    let last = window.innerWidth;
    const clamp = () => {
      setSidebarWidth((w) => Math.min(w, Math.max(360, window.innerWidth - 420)));
      setRightPanelWidth((w) => Math.min(w, Math.max(380, window.innerWidth - 720)));
    };
    clamp();
    const w = window.innerWidth;
    if (w < 1180) useStore.getState().closePanel();
    if (w < 920) useStore.getState().setSidebarOpen(false);
    // Dragging the window narrower than the thresholds has to collapse the
    // same panels: the launch-only pass left a 244px canvas with both panels
    // open and the legend, stats and toolbar stacked on top of each other.
    // Only downward crossings act, so a panel the user re-opens at a narrow
    // width stays open until the window shrinks past the next threshold.
    const onResize = () => {
      clamp();
      const next = window.innerWidth;
      if (last >= 1180 && next < 1180) useStore.getState().closePanel();
      if (last >= 920 && next < 920) useStore.getState().setSidebarOpen(false);
      last = next;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Presentation mode always collapses the panels on entry and restores them
  // on exit, so Esc gives the user their workspace back. The restore branch is
  // gated on an actual presenting→false TRANSITION: run on mount it re-opened
  // both panels right after the narrow-viewport effect had collapsed them,
  // defeating the 1024px launch policy.
  const prevPanelState = useRef({ sidebar: true, panel: true });
  const wasPresenting = useRef(false);
  useEffect(() => {
    if (presenting) {
      prevPanelState.current = { sidebar: useStore.getState().sidebarOpen, panel: useStore.getState().rightPanelOpen };
      wasPresenting.current = true;
      setSidebarOpen(false);
      closePanel();
    } else if (wasPresenting.current) {
      wasPresenting.current = false;
      setSidebarOpen(prevPanelState.current.sidebar);
      if (prevPanelState.current.panel) openPanel(rightPanelTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presenting]);

  // Desktop: load files opened via OS association (double-click / "Open with"),
  // both those present at launch and those opened while already running.
  // Files that could not be read (oversized, non-UTF-8, deleted) surface as a
  // toast instead of the app silently doing nothing.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let unlistenFailed: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const pending = await desktopTakePendingFiles();
      if (!cancelled && pending.files.length > 0) {
        openInNewTab(pending.files.map((f) => ({ name: f.name, text: f.content })));
      }
      if (!cancelled && pending.failed.length > 0) {
        useStore.getState().showToast(
          t.openFailedToast.replace("{names}", pending.failed.join(", ")),
          "error",
        );
      }
      // Register the running-app listeners, but dispose of them immediately if
      // the effect was torn down (e.g. a locale change re-runs it) while the
      // async registration was still in flight. Without this, every locale
      // switch leaks a never-unsubscribed listener and one double-click opens
      // N duplicate tabs.
      unlisten = await onDesktopOpenFile((files) => {
        if (files.length > 0) openInNewTab(files.map((f) => ({ name: f.name, text: f.content })));
      });
      if (cancelled) {
        unlisten();
        unlisten = undefined;
        return;
      }
      unlistenFailed = await onDesktopOpenFailed((names) => {
        if (names.length > 0) {
          useStore.getState().showToast(
            t.openFailedToast.replace("{names}", names.join(", ")),
            "error",
          );
        }
      });
      if (cancelled) {
        unlistenFailed();
        unlistenFailed = undefined;
      }
    })();
    return () => {
      cancelled = true;
      unlisten?.();
      unlistenFailed?.();
    };
  }, [openInNewTab, t.openFailedToast]);

  // First-run tour: shown ONCE automatically (skippable) so a new user ever
  // sees it; afterwards it is opt-in from Help / Preferences. It waits for the
  // first document because a tour of the controls has nothing to point at on
  // the empty hub — every stepped surface only exists once a file is open.
  const tourPending = useRef(false);
  useEffect(() => {
    if (!isOnboarded()) tourPending.current = true;
    const onReplay = () => setOnboardVisible(true);
    document.addEventListener("rpv:replay-tour", onReplay);
    return () => document.removeEventListener("rpv:replay-tour", onReplay);
  }, []);
  useEffect(() => {
    if (tourPending.current && recon) {
      tourPending.current = false;
      setOnboardVisible(true);
    }
  }, [recon]);

  const onDrop = async (e: ReactDragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    await openFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const onErrorReopen = () => {
    if (fileInput.current) fileInput.current.click();
  };
  const onErrorSample = () => {
    // Load the first bundled sample through the heavy-task contract.
    const s = samples[0];
    const runHeavy = useStore.getState().runHeavy;
    void runHeavy(() => {
      loadXml(s.xml, t[s.labelKey]);
      if (s.nestedXml)
        loadNestedXml(s.nestedXml, s.nestedLabelKey ? t[s.nestedLabelKey] : t.paneSymbiontHost);
      if (s.compareXml)
        loadCompareXml(s.compareXml, s.compareLabelKey ? t[s.compareLabelKey] : t.paneComparison);
      setSampleId(s.id);
      useStore.getState().markDocClean();
    });
  };

  // Restore-prompt actions: restoring runs through the heavy-task contract so
  // the loading overlay covers the (synchronous) parse of a large workspace.
  const onRestoreAccept = () => {
    useStore.setState({ pendingRestore: null });
    void useStore.getState().runHeavy(() => {
      restoreAutosave();
    });
  };
  const onRestoreDecline = () => {
    clearAutosaveSnapshot();
    useStore.setState({ pendingRestore: null });
    useStore.getState().showToast(t.restoreCleared, "info");
  };
  // The restore prompt is a dead end without a third exit: Esc and an explicit
  // close both mean "start blank", so no choice locks the user out of the app.
  useEffect(() => {
    if (!pendingRestore) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onRestoreDecline();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRestore]);

  const stats = useMemo(() => {
    if (!recon) return null;
    const genes = recon.geneTrees.reduce((n, t) => n + t.nodes.length, 0);
    return {
      species: recon.species.nodes.length,
      trees: recon.geneTrees.length,
      genes,
    };
  }, [recon]);

  const splitClass = `split${splitRow ? "" : " split-row"}`;
  // The legend follows the same gentle exit as every other floating overlay;
  // `showLegend` is a persisted preference, so the panel outlives the toggle
  // for one transition.
  const legendPresence = usePresence(showLegend, 180);

  return (
    <TooltipProvider>
      <div
        className={`app${presenting ? " presenting" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          dragDepth.current++;
          setDragOver(true);
        }}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragOver(false);
        }}
        onDrop={(e) => {
          dragDepth.current = 0;
          setDragOver(false);
          void onDrop(e);
        }}
      >
      <h1 className="sr-only">{APP_NAME}</h1>
      <div className="top-bar">
        <TabBar />
        {/* View-level arrangement switch: belongs to the document view, so it
            lives in the app bar rather than floating over the panes, where it
            covered the second pane's toolbar in the side-by-side layout. */}
        {(nestedResult && nested) || (compareResult && compare) ? (
          <SplitOrientationToggle
            splitRow={splitRow}
            onChange={setSplitRowPersist}
            className="top-split-orient"
          />
        ) : null}
        <MenuBar panes={exportPanes} onOpenSettings={() => setSettingsOpen(true)} />
      </div>
      <div className="body">
        {/* The empty hub owns the whole window: with no document loaded the
            controls have nothing to govern, so both panels wait for the first
            file instead of framing a blank canvas. */}
        {recon && (sidebarOpen ? (
          <>
            <Sidebar width={sidebarWidth} />
            <div
              className="sidebar-resizer"
              role="separator"
              aria-label={t.resizeHint}
              aria-orientation="vertical"
              tabIndex={0}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 24 : 8;
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setSidebarWidth((w) => Math.max(360, w - step));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setSidebarWidth((w) => Math.min(560, w + step));
                }
              }}
              onPointerDown={onResizeDown}
              onPointerCancel={onResizeUp}
              onLostPointerCapture={onResizeUp}
              onPointerMove={onResizeMove}
              onPointerUp={onResizeUp}
            />
          </>
        ) : (
          <button
            className="rail rail-left"
            onClick={() => setSidebarOpen(true)}
            title={`${t.expand} ${t.controlsPanel}`}
            aria-label={`${t.expand} ${t.controlsPanel}`}
          >
            <span className="rail-chevron" aria-hidden="true">
              <Icon name="chevron" size={14} />
            </span>
            <span className="rail-text">{t.controlsPanel}</span>
          </button>
        ))}
        <main className={`main${legendPresence.mounted ? " main-has-legend" : ""}`}>
          {error ? (
            <div className="state-panel error" role="alert">
              <h2>{t.errorTitle}</h2>
              <p>{error}</p>
              <p className="muted">{t.errorHint}</p>
              <div className="error-actions">
                {recon && (
                  <button className="btn" onClick={clearError}>
                    {t.errorBack}
                  </button>
                )}
                <button className="btn" onClick={onErrorReopen}>
                  {t.errorRetry}
                </button>
                <button className="btn ghost" onClick={onErrorSample}>
                  {t.errorSample}
                </button>
                <input
                  ref={fileInput}
                  name="error-open-files"
                  aria-hidden="true"
                  type="file"
                  multiple
                  accept=".xml,.recphyloxml,.recphylo,.nhx,.nwk,.newick"
                  hidden
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length > 0) void openFiles(files);
                    e.target.value = "";
                  }}
                />
              </div>
            </div>
          ) : result && recon ? (
            nestedResult && nested ? (
              <div className={splitClass}>
                <div className="split-pane">
                  <Canvas
                    result={result}
                    theme={theme}
                    options={renderOptions}
                    title={t.paneGeneSymbiont}
                    paneId="primary"
                    onSpeciesClick={toggleSwap}
                    onToggleCollapse={toggleCollapse}
                    geneColors={geneColors}
                    focus={focusPrimary}
                    hideOutside={onlyMatches && focusPrimary ? focusPrimary : null}
                    labelOverridesById={labelOverridesById}
                    locate={locate}
                  />
                </div>
                <div className="split-pane">
                  <Canvas
                    result={nestedResult}
                    theme={theme}
                    options={renderOptions}
                    title={t.paneSymbiontHost}
                    paneId="nested"
                    onSpeciesClick={toggleNestedSwap}
                    geneColors={geneColors}
                    focus={focusNested}
                    hideOutside={onlyMatches && focusNested ? focusNested : null}
                    labelOverridesById={labelOverridesById}
                    locate={locate}
                  />
                </div>
                {legendPresence.mounted && <Legend theme={theme} recon={recon} state={legendPresence.phase} />}
              </div>
            ) : compareResult && compare && diff ? (
              <div className="split-outer">
              <div className={splitClass}>
                <div className="split-pane">
                  <Canvas
                    result={result}
                    theme={theme}
                    options={renderOptions}
                    title={fileName ?? t.paneTagA}
                    paneId="primary"
                    onSpeciesClick={toggleSwap}
                    onToggleCollapse={toggleCollapse}
                    geneColors={geneColors}
                    focus={diffHidden ? null : diff.disagreeA}
                    diffSet={diffHidden ? null : diff.disagreeA}
                    hideOutside={onlyMatches && focusPrimary ? focusPrimary : null}
                    labelOverridesById={labelOverridesById}
                    locate={locate}
                    syncView={compareLinked ? viewB : null}
                    onViewChange={compareLinked ? onPrimaryView : undefined}
                  />
                </div>
                <div className="split-pane">
                  <Canvas
                    result={compareResult}
                    theme={theme}
                    options={renderOptions}
                    title={compareName ?? t.paneTagB}
                    paneId="compare"
                    onSpeciesClick={toggleCompareSwap}
                    onToggleCollapse={toggleCompareCollapse}
                    geneColors={compareGeneColors}
                    focus={diffHidden ? null : diff.disagreeB}
                    diffSet={diffHidden ? null : diff.disagreeB}
                    hideOutside={onlyMatches && focusCompare ? focusCompare : null}
                    labelOverridesById={labelOverridesById}
                    locate={locate}
                    syncView={compareLinked ? viewA : null}
                    onViewChange={compareLinked ? onCompareView : undefined}
                  />
                </div>
              </div>
              {/* One bottom status bar below the pane row — a sibling of the
                  split, never an overlay: as an absolute strip it covered the
                  bottom pane's interaction-hint chip. */}
              <div className="compare-status" role="status">
                  {(() => {
                    const pct = agreementPct(diff);
                    const spct = speciesAgreementPct(diff);
                    return (
                      <>
                        <span className="compare-pct">
                          {pct === null ? t.notApplicable : t.agreePct.replace("{p}", String(pct))}
                        </span>
                        {spct !== null && (
                          <span className="compare-sub">{t.speciesAgreeShort.replace("{p}", String(spct))}</span>
                        )}
                        <span className="compare-sub">{t.diffMatched.replace("{n}", String(diff.compared))}</span>
                        <span className="compare-sub">{t.diffOnlyA.replace("{n}", String(diff.onlyA))}</span>
                        <span className="compare-sub">{t.diffOnlyB.replace("{n}", String(diff.onlyB))}</span>
                      </>
                    );
                  })()}
                  <span className="compare-spacer" />
                  <label className="compare-link">
                    <input
                      type="checkbox"
                      checked={compareLinked}
                      onChange={(e) => setCompareLinked(e.target.checked)}
                    />
                    {t.linkViews}
                  </label>
                  <button
                    className={`btn ghost diff-hide-btn${diffHidden ? " active" : ""}`}
                    aria-pressed={diffHidden}
                    aria-label={diffHidden ? t.diffShow : t.diffHide}
                    data-tooltip={diffHidden ? t.diffShow : t.diffHide}
                    onClick={() => setDiffHidden((v) => !v)}
                  >
                    <IconSwap from="eye" to="eyeOff" swapped={diffHidden} size={14} />
                  </button>
                  {!diffHidden && (
                    <span className="diff-legend-inline">
                      <span className="diff-swatch" aria-hidden="true" />
                      {t.diffLegend}
                      <button className="btn ghost diff-jump" onClick={() => openPanel("diff")}>
                        {t.panelDiff}
                        <Icon name="arrowRight" size={12} />
                      </button>
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <>
                <Canvas
                  result={result}
                  theme={theme}
                  options={renderOptions}
                  paneId="primary"
                  onSpeciesClick={toggleSwap}
                  onToggleCollapse={toggleCollapse}
                  geneColors={geneColors}
                  focus={focusPrimary}
                  labelOverridesById={labelOverridesById}
                  locate={locate}
                />
                {legendPresence.mounted && <Legend theme={theme} recon={recon} state={legendPresence.phase} />}
                {stats && (
                  <div className="stats">
                    <span>{countLabel(stats.species, t.species)}</span>
                    <span>{countLabel(stats.trees, t.geneTreeUnit)}</span>
                    <span>{countLabel(stats.genes, t.geneNodes)}</span>
                  </div>
                )}
              </>
            )
          ) : (
            <EmptyState />
          )}
          {presenting && (
            <button className="exit-presentation" onClick={() => setPresenting(false)}>
              {t.exitPresentation}
            </button>
          )}
          {dragOver && <div className="drop-overlay">{t.dropToOpen}</div>}
          {loading && <LoadingOverlay />}
          {rendering && !loading && (
            <div className="rendering-badge" role="status">
              {t.rendering}
            </div>
          )}
          {focusPrimaryMatches && focusPrimaryMatches.length > 0 && (
            <div className="match-badge" role="status">
              {countLabel(focusPrimaryMatches.length, t.matchCount)}
            </div>
          )}
          {(nestedError || compareError) && (
            <div className="nested-error" role="alert" aria-live="polite">
              {nestedError && <div>{t.nestedErrorPrefix} {nestedError}</div>}
              {compareError && <div>{t.compareErrorPrefix} {compareError}</div>}
            </div>
          )}
          {multiPresence.mounted && lastPendingMulti.current && (
            <MultiFileDialog
              files={lastPendingMulti.current}
              state={multiPresence.phase}
              onMerge={confirmMerge}
              onTabs={confirmTabs}
              onCancel={cancelPendingMulti}
              dialogRef={multiDialogRef}
            />
          )}
          {restorePresence.mounted && lastPendingRestore.current && (
            <div
              className="multi-open"
              data-state={restorePresence.phase}
              role="dialog"
              aria-modal="true"
              aria-label={t.restoreTitle}
            >
              <div className="multi-open-card" data-state={restorePresence.phase}>
                <h3>{t.restoreTitle}</h3>
                <button
                  className="panel-collapse restore-close"
                  aria-label={t.restoreDecline}
                  title={t.restoreDecline}
                  onClick={onRestoreDecline}
                >
                  <Icon name="close" size={12} />
                </button>
                <p className="muted">
                  {t.restoreBody.replace(
                    "{time}",
                    lastPendingRestore.current.savedAt
                      ? new Date(lastPendingRestore.current.savedAt).toLocaleString(intlTag[locale])
                      : t.inspNone,
                  )}
                </p>
                <div className="multi-open-actions restore-actions">
                  <button className="btn primary" onClick={onRestoreAccept}>
                    {t.restoreAccept}
                  </button>
                  <button className="btn" onClick={onRestoreDecline}>
                    {t.restoreDecline}
                  </button>
                </div>
              </div>
            </div>
          )}
          {/* NodeInspector renders INSIDE .main on purpose: it is absolutely
              positioned bottom-left, and from the app root that anchor is the
              viewport — the card used to cover the sidebar's controls. */}
          <NodeInspector />
        </main>
        {recon && rightPanelOpen && (
          <div
            className="sidebar-resizer right"
            role="separator"
            aria-label={t.analyze}
            aria-orientation="vertical"
            tabIndex={0}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 24 : 8;
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                setRightPanelWidth((w) => Math.min(680, w + step));
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                setRightPanelWidth((w) => Math.max(320, w - step));
              }
            }}
            onPointerDown={onRightResizeDown}
              onPointerCancel={onRightResizeUp}
              onLostPointerCapture={onRightResizeUp}
            onPointerMove={onRightResizeMove}
            onPointerUp={onRightResizeUp}
          />
        )}
        {/* With nothing loaded the panel has no readings to show: the empty
            hub owns the screen and the panel appears with the first document. */}
        {recon && <RightPanel width={rightPanelWidth} />}
        {recon && !rightPanelOpen && (
          <button
            className="rail rail-right"
            onClick={() => openPanel(rightPanelTab)}
            title={`${t.expand} ${t.analyze}`}
            aria-label={`${t.expand} ${t.analyze}`}
          >
            <span className="rail-chevron" aria-hidden="true">
              <Icon name="chevronLeft" size={14} />
            </span>
            <span className="rail-text">{t.analyze}</span>
          </button>
        )}
      </div>
      <AnnotationEditor />
      <HelpOverlay />
      <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Onboarding visible={onboardVisible} onClose={() => setOnboardVisible(false)} />
      <ToastSingleton />
      </div>
    </TooltipProvider>
  );
}

/**
 * The multi-file open dialog used to be three opaque buttons: nothing said
 * that merging draws every family on the FIRST file's species tree, and
 * Escape did not close it. It now lists the files, states the base-species
 * decision up front, reports species-tree conflicts, and closes on Escape.
 */
function MultiFileDialog({
  files,
  state,
  onMerge,
  onTabs,
  onCancel,
  dialogRef,
}: {
  files: { name: string; text: string }[];
  state: "enter" | "shown" | "exit";
  onMerge: () => void;
  onTabs: () => void;
  onCancel: () => void;
  dialogRef: { current: HTMLDivElement | null };
}) {
  const t = useT();
  // Lightweight species-name scan per file (names inside spTree): enough to
  // warn when the files clearly disagree, without parsing them all.
  const scan = useMemo(() => {
    const speciesOf = (text: string): Set<string> => {
      const out = new Set<string>();
      const at = text.search(/<sptree/i);
      if (at < 0) return out;
      const spTree = text.slice(at);
      const re = /<name>([^<]*)<\/name>/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(spTree)) !== null) {
        out.add(m[1].trim());
        if (out.size > 400) break;
      }
      return out;
    };
    if (files.length < 2) return { conflicts: 0 };
    const base = speciesOf(files[0].text);
    let conflicts = 0;
    for (const f of files.slice(1)) {
      const sp = speciesOf(f.text);
      if (sp.size > 0 && base.size > 0) {
        let differs = false;
        for (const n of sp) if (!base.has(n)) differs = true;
        for (const n of base) if (!sp.has(n)) differs = true;
        if (differs) conflicts++;
      }
    }
    return { conflicts };
  }, [files]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onCancel]);

  return (
    <div
      className="multi-open"
      data-state={state}
      role="dialog"
      aria-modal="true"
      aria-label={t.multiOpenTitle.replace("{n}", String(files.length))}
    >
      <div className="multi-open-card" data-state={state} ref={dialogRef}>
        <h3>{t.multiOpenTitle.replace("{n}", String(files.length))}</h3>
        <ul className="multi-open-files">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`}>
              <span className="multi-open-name">{f.name}</span>
              {i === 0 && <span className="multi-open-badge">{t.mergeBase.replace("{name}", f.name)}</span>}
            </li>
          ))}
        </ul>
        <p className="muted">
          {scan.conflicts > 0
            ? t.mergeConflict.replace("{n}", String(scan.conflicts))
            : t.mergeNoConflict}
        </p>
        <div className="multi-open-actions">
          <button className="btn primary" onClick={onMerge}>
            {t.mergeMode}
          </button>
          <button className="btn" onClick={onTabs}>
            {t.tabMode}
          </button>
          <button className="btn ghost" onClick={onCancel}>
            {t.annoCancel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Two-option view switch for split arrangements (stacked / side by side).
 *  A segmented control, not a rotating glyph: each arrangement is a stable,
 *  directly selectable state, and the pressed segment shows the current one. */
function SplitOrientationToggle({
  splitRow,
  onChange,
  className,
}: {
  splitRow: boolean;
  onChange: (row: boolean) => void;
  className?: string;
}) {
  const t = useT();
  return (
    <span
      className={`split-orient${className ? ` ${className}` : ""}`}
      role="group"
      aria-label={`${t.splitStacked} / ${t.splitSideBySide}`}
    >
      {/* `row` follows the app's stored preference: true = panes stacked
          vertically (a column of panes), false = side by side. The icons show
          the pane arrangement, so the pressed segment is the current one. */}
      <button
        type="button"
        className={splitRow ? "active" : ""}
        aria-pressed={splitRow}
        aria-label={t.splitStacked}
        data-tooltip={t.splitStacked}
        onClick={() => onChange(true)}
      >
        <Icon name="splitRows" size={14} />
      </button>
      <button
        type="button"
        className={splitRow ? "" : "active"}
        aria-pressed={!splitRow}
        aria-label={t.splitSideBySide}
        data-tooltip={t.splitSideBySide}
        onClick={() => onChange(false)}
      >
        <Icon name="splitColumns" size={14} />
      </button>
    </span>
  );
}

/** App-level singleton toast — rendered once so MenuBar and RightPanel never
 *  overlap each other's status messages. Errors use role="alert" (they must
 *  interrupt) and can be dismissed by hand. */
function ToastSingleton() {
  const toast = useStore((s) => s.toast);
  const clearToast = useStore((s) => s.clearToast);
  // The last message is kept for one exit transition: dismissing a toast
  // should slide it down and out, not blink it away.
  const last = useRef<ToastData | null>(null);
  if (toast) last.current = toast;
  const presence = usePresence(!!toast, 180);
  if (!presence.mounted || !last.current) return null;
  return (
    <ToastView
      data={last.current}
      onClose={clearToast}
      state={presence.phase}
    />
  );
}

function ToastView({
  data,
  onClose,
  state,
}: {
  data: ToastData;
  onClose: () => void;
  state: "enter" | "shown" | "exit";
}) {
  const t = useT();
  const isError = data.kind === "error";
  return (
    <div
      className={`toast ${data.kind}`}
      data-state={state}
      role={isError ? "alert" : "status"}
    >
      <span className="toast-msg">{data.msg}</span>
      <button className="toast-close" aria-label={t.close} onClick={onClose}>
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}

/** Loading overlay with a fallback message for very large files (> 800 ms). */
function LoadingOverlay() {
  const t = useT();
  const [large, setLarge] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setLarge(true), 800);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="loading-overlay" role="status">
      <span className="spinner" aria-hidden="true" />
      {large ? t.parsingLarge : t.parsing}
    </div>
  );
}
