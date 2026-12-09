import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";
import { select as d3select } from "d3-selection";
import { zoom as d3zoom, zoomIdentity, zoomTransform, type ZoomBehavior } from "d3-zoom";
import { countLabel, useT } from "../i18n";
import type { LayoutResult } from "../layout";
import type { GeneNode } from "../model/types";
import { lineageIds } from "../model/traverse";
import { Scene, type CullRect } from "../render/Scene";
import { makeProjector, type Orientation } from "../render/geometry";
import { detailLevelForZoom, type RenderOptions } from "../render/options";
import { type Theme } from "../render/theme";
import { useStore, type PaneId } from "../state/store";
import { useGlobalShortcuts, isTextInput, usePresence } from "./hooks";
import { Icon } from "./Icon";
import { nextStamp, sameView, shouldPublish } from "./view-sync";

/** Above this gene-node count the canvas virtualizes (culls off-screen gene
 *  elements) so panning/zooming a very large tree stays responsive. */
const CULL_THRESHOLD = 1500;

interface View {
  k: number;
  x: number;
  y: number;
}

interface Tip {
  text: string;
  sub: string;
  x: number;
  y: number;
  /** Whether the hovered node supports collapse (internal node). */
  canCollapse: boolean;
}

export interface ViewSync {
  k: number;
  x: number;
  y: number;
  /** Pane that produced the transform, so a pane never echoes back its own. */
  from: PaneId;
  /** Global ordering token; a pane ignores anything older than its own last
   *  broadcast, so simultaneous refits converge instead of trading places. */
  nonce: number;
}

export function Canvas({
  result,
  theme,
  options,
  title,
  paneId = "primary",
  onSpeciesClick,
  onToggleCollapse,
  geneColors,
  labelOverridesById,
  focus,
  hideOutside: hideOutsideProp,
  diffSet,
  locate,
  syncView,
  onViewChange,
}: {
  result: LayoutResult;
  theme: Theme;
  options: RenderOptions;
  title?: string;
  /** Identifies which pane this canvas is, so locate requests route correctly. */
  paneId?: PaneId;
  onSpeciesClick?: (name: string) => void;
  onToggleCollapse?: (geneId: string) => void;
  geneColors?: Record<number, string>;
  /** User renames keyed by node id (per-node rename). */
  labelOverridesById?: Record<string, string>;
  /** Search/filter focus set: nodes outside it are dimmed. */
  focus?: Set<string> | null;
  /** Nodes to hide outright ("show only matches"), independent of `focus` so a
   *  compare pane can dim its diff set AND respect the search hide at once. */
  hideOutside?: Set<string> | null;
  /** Nodes highlighted with a ring instead of dimming (compare disagreements). */
  diffSet?: Set<string> | null;
  /** Center-on-node request (routes by pane). */
  locate?: { geneId: string; nonce: number; pane?: PaneId } | null;
  /** Incoming transform from the linked pane (compare "Link views"). */
  syncView?: ViewSync | null;
  /** Reports this pane's transform so the linked pane can follow. */
  onViewChange?: (v: ViewSync) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const reconRef = useRef<unknown>(null);
  const orientRef = useRef<string | null>(null);
  const lastLocate = useRef(0);
  const lastSize = useRef({ w: result.width, h: result.height });
  const t = useT();
  const minimap = useStore((s) => s.minimap);
  // The navigator fades/slides out instead of vanishing the frame the toggle
  // flips; a re-toggle mid-exit turns the transition back around.
  const minimapPresence = usePresence(minimap, 180);
  const annotations = useStore((s) => s.annotations);
  const labelOverrides = useStore((s) => s.labelOverrides);
  const setLabelOverride = useStore((s) => s.setLabelOverride);
  const setAnnotating = useStore((s) => s.setAnnotating);
  const setInspector = useStore((s) => s.setInspector);
  const onlyMatches = useStore((s) => s.onlyMatches);
  // Canvas-level actions (undo/redo + the analysis panel toggle). They act on
  // the document, not on one level, so every pane renders them.
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const rightPanelOpen = useStore((s) => s.rightPanelOpen);
  const rightPanelTab = useStore((s) => s.rightPanelTab);
  const openPanel = useStore((s) => s.openPanel);
  const closePanel = useStore((s) => s.closePanel);
  const [view, setView] = useState<View>({ k: 1, x: 0, y: 0 });
  const lastPublished = useRef(0);
  const lastAppliedSync = useRef(0);
  // The transform this pane last took from its linked peer. A transform that
  // arrived from the peer must never be published back: each echo re-enters the
  // other pane, and because the panes apply the peer mid-gesture the two
  // viewports end up rolling each other back frame by frame (the "link views"
  // jitter). Only transforms the user produced here may be broadcast.
  const lastSynced = useRef<{ k: number; x: number; y: number } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [tip, setTip] = useState<Tip | null>(null);
  const [highlight, setHighlight] = useState<Set<string> | null>(null);
  const [annotateMode, setAnnotateMode] = useState(false);
  const [editingLabel, setEditingLabel] = useState<{
    originalLabel: string;
    nodeId?: string;
    x: number;
    y: number;
  } | null>(null);
  const setLabelOverrideById = useStore((s) => s.setLabelOverrideById);
  // How many drawn labels share the clicked text: >1 enables the
  // "rename ALL same-named labels" choice in the editor (the default rename
  // targets exactly the clicked node, so renaming one of several paralogs no
  // longer silently rewrites the others).
  const sameNameCount = useCallback(
    (text: string) => {
      if (!text) return 0;
      let n = 0;
      for (const tr of result.reconciliation.geneTrees) {
        for (const g of tr.nodes) {
          const label = g.endEvent.type === "leaf" ? g.endEvent.geneName || g.name : g.name;
          if (label === text) n++;
        }
      }
      for (const sp of result.reconciliation.species.nodes) {
        if (sp.name === text) n++;
      }
      return n;
    },
    [result],
  );

  const fit = useCallback(() => {
    const el = containerRef.current;
    const zb = zoomRef.current;
    if (!el || !zb) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    // The projector reports the on-screen bounding box (swapped for left/right),
    // so fit against that rather than the raw layout size.
    const proj = makeProjector(options.orientation, result.width, result.height);
    const cw0 = proj.width;
    const ch0 = proj.height;
    // Guard against a zero/NaN projected size (e.g. a single-leaf species tree
    // with margin 0): Math.min(...) can yield Infinity or NaN, which is truthy
    // and would poison the transform with translate(NaN,NaN). Require a finite,
    // positive scale before applying it.
    const rawK = (cw0 > 0 && ch0 > 0 ? Math.min(cw / cw0, ch / ch0) : 1) * 0.92;
    const k = Number.isFinite(rawK) && rawK > 0 ? rawK : 1;
    const x = (cw - cw0 * k) / 2;
    const y = (ch - ch0 * k) / 2;
    d3select(el).call(zb.transform, zoomIdentity.translate(x, y).scale(k));
  }, [result.width, result.height, options.orientation]);

  // Attach the d3-zoom behavior once; it drives wheel-zoom and drag-pan and
  // reports the transform back into React state (which applies the CSS matrix).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const zb = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([0.03, 10])
      .on("zoom", (ev) => {
        const t = ev.transform;
        setView({ k: t.k, x: t.x, y: t.y });
      });
    zoomRef.current = zb;
    const sel = d3select(el);
    sel.call(zb);
    // Disable d3-zoom's default double-click-to-zoom so it never interferes
    // with label click-to-edit or other double-click interactions.
    sel.on("dblclick.zoom", null);
    return () => {
      sel.on(".zoom", null);
    };
  }, []);

  // Report pan/zoom to the linked pane (compare "Link views"). Fires after
  // every transform change the user made here; a transform that came in
  // through syncView is echoed back by nobody (see lastSynced).
  useEffect(() => {
    if (!onViewChange) {
      // Unlinked: forget the peer value so a later link starts from scratch.
      lastSynced.current = null;
      return;
    }
    if (!shouldPublish(view, lastSynced.current)) return;
    lastPublished.current = nextStamp();
    onViewChange({ k: view.k, x: view.x, y: view.y, from: paneId, nonce: lastPublished.current });
    // Anything this pane sends is its own from now on; the peer's value that
    // used to sit in lastSynced must not suppress the next real move here.
    lastSynced.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.k, view.x, view.y]);

  // Apply the linked pane's transform. Skipping echoes of our own is not
  // enough: the peer may already sit on this transform, and re-applying a
  // one-frame-old value in the middle of a wheel/drag rolls the gesture back
  // and forth. So applying is also skipped when the value is already here,
  // and whatever ends up on this pane is recorded as "not mine to publish".
  useEffect(() => {
    if (!syncView || syncView.from === paneId) return;
    if (syncView.nonce <= lastPublished.current) return;
    if (syncView.nonce === lastAppliedSync.current) return;
    lastAppliedSync.current = syncView.nonce;
    const el = containerRef.current;
    const zb = zoomRef.current;
    if (!el || !zb) return;
    if (sameView(zoomTransform(el), syncView)) return;
    d3select(el).call(
      zb.transform,
      zoomIdentity.translate(syncView.x, syncView.y).scale(syncView.k),
    );
    const applied = zoomTransform(el);
    lastSynced.current = { k: applied.k, x: applied.x, y: applied.y };
  }, [syncView, paneId]);

  // Track the container size so the culling viewport can be derived from it.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit when a new reconciliation is loaded or the orientation changes (both
  // reshape the drawing) - never on other option tweaks, so adjusting level
  // height / gene spacing does not rescale the drawing.
  useEffect(() => {
    if (
      reconRef.current !== result.reconciliation ||
      orientRef.current !== options.orientation
    ) {
      reconRef.current = result.reconciliation;
      orientRef.current = options.orientation;
      fit();
    }
  }, [result, fit, options.orientation]);

  // Auto-adapt: when layout options make the drawing grow significantly (e.g.
  // increasing level height / species width), refit so the tree never silently
  // runs off the viewport.
  useEffect(() => {
    const prev = lastSize.current;
    const area = result.width * result.height;
    const prevArea = prev.w * prev.h;
    lastSize.current = { w: result.width, h: result.height };
    if (prevArea > 0 && area > prevArea * 1.35 && view.k > 0.5) {
      // The drawing grew a lot; refit if the user was zoomed in beyond the new
      // fit scale (i.e. content would overflow the viewport).
      fit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.width, result.height]);

  // Clear the click-driven lineage highlight when the underlying reconciliation
  // changes (file / tab / nested / compare switch) so a stale node-id set never
  // dims an unrelated tree.
  useEffect(() => {
    setHighlight(null);
  }, [result.reconciliation]);

  // Esc ("clear selection") is a global shortcut, but the click-driven lineage
  // highlight is canvas-local state: listen for the app-level request so the
  // promised key actually clears it (and any annotation / rename mode).
  useEffect(() => {
    const clear = () => {
      setHighlight(null);
      setAnnotateMode(false);
      setEditingLabel(null);
      setTip(null);
    };
    document.addEventListener("rpv:clear-selection", clear);
    return () => document.removeEventListener("rpv:clear-selection", clear);
  }, []);

  const zoomBy = (factor: number) => {
    const el = containerRef.current;
    const zb = zoomRef.current;
    if (el && zb) d3select(el).call(zb.scaleBy, factor);
  };

  // ⌘/Ctrl+0: back to 100%. The zoom level is kept centred on whatever the
  // middle of the viewport currently shows, so resetting never flings the
  // drawing off screen.
  const resetZoom = () => {
    const el = containerRef.current;
    const zb = zoomRef.current;
    if (!el || !zb) return;
    const k = 1;
    const px = (el.clientWidth / 2 - view.x) / view.k;
    const py = (el.clientHeight / 2 - view.y) / view.k;
    d3select(el).call(
      zb.transform,
      zoomIdentity.translate(el.clientWidth / 2 - px * k, el.clientHeight / 2 - py * k).scale(k),
    );
  };

  // Keyboard: F = fit to view, Cmd/Ctrl +/- = zoom in/out (ignored while typing
  // in a field). Uses the shared useGlobalShortcuts hook.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const zoomByRef = useRef(zoomBy);
  zoomByRef.current = zoomBy;
  const resetZoomRef = useRef(resetZoom);
  resetZoomRef.current = resetZoom;
  useGlobalShortcuts((e) => {
    if (isTextInput(e)) return;
    if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+")) {
      e.preventDefault();
      zoomByRef.current(1.2);
    } else if ((e.metaKey || e.ctrlKey) && e.key === "-") {
      e.preventDefault();
      zoomByRef.current(1 / 1.2);
    } else if ((e.metaKey || e.ctrlKey) && (e.key === "0" || e.code === "Numpad0")) {
      e.preventDefault();
      resetZoomRef.current();
    } else if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === "f" || e.key === "F")) {
      e.preventDefault();
      fitRef.current();
    }
  });

  // Center the viewport on a specific gene node (used by search "locate").
  const centerOnGene = useCallback(
    (geneId: string) => {
      const el = containerRef.current;
      const zb = zoomRef.current;
      if (!el || !zb) return;
      const gp = result.positions.gene.get(geneId);
      if (!gp) return;
      const proj = makeProjector(options.orientation, result.width, result.height);
      const sx = proj.x(gp.x, gp.y);
      const sy = proj.y(gp.x, gp.y);
      // Keep the CURRENT zoom when it already shows the node; jumping to 100%
      // used to yank the user out of an overview and lose all context. Only a
      // very deep zoom-out (<20%) is lifted, so the target is actually visible.
      const k = Math.max(view.k, 0.2);
      const x = el.clientWidth / 2 - sx * k;
      const y = el.clientHeight / 2 - sy * k;
      d3select(el).call(zb.transform, zoomIdentity.translate(x, y).scale(k));
    },
    [result, options.orientation, view.k],
  );

  // When the active document changes (tab switch loads a different
  // reconciliation), adopt the incoming locate nonce as already-seen so we do
  // NOT re-run that document's last search on mount — only genuinely new
  // locate requests (a nonce increment) should center the view.
  const lastResultRef = useRef(result);
  useEffect(() => {
    if (lastResultRef.current !== result) {
      lastResultRef.current = result;
      lastLocate.current = locate?.nonce ?? 0;
    }
  }, [result, locate?.nonce]);

  // Fire the center-on-node request whenever its nonce changes, but only when
  // the request targets this pane (or is pane-agnostic, i.e. the primary).
  useEffect(() => {
    if (!locate || locate.nonce === lastLocate.current) return;
    if (locate.pane && locate.pane !== paneId) return;
    lastLocate.current = locate.nonce;
    centerOnGene(locate.geneId);
  }, [locate, paneId, centerOnGene]);

  // Center the viewport on a content-space (projected) point (minimap drag).
  const navTo = useCallback(
    (cxProj: number, cyProj: number) => {
      const el = containerRef.current;
      const zb = zoomRef.current;
      if (!el || !zb) return;
      const k = view.k;
      const x = el.clientWidth / 2 - cxProj * k;
      const y = el.clientHeight / 2 - cyProj * k;
      d3select(el).call(zb.transform, zoomIdentity.translate(x, y).scale(k));
    },
    [view.k],
  );

  const onTransferClick = useCallback(
    // The id names the ARRIVAL node and that node's arrival ordinal, so a clade
    // with several transfers opens the arc the user actually clicked.
    (edge: { to: { id: string }; arrivalIndex: number }) => {
      setInspector({ kind: "transfer", id: `tr-${edge.to.id}@${edge.arrivalIndex}` });
    },
    [setInspector],
  );

  const onCanvasClick = (e: ReactMouseEvent) => {
    // d3-zoom suppresses the click that ends a drag, so a real click here is a
    // background click: clear the lineage highlight unless a gene was clicked.
    const t = e.target as Element;
    if (t.closest && t.closest(".gene-layer")) return;
    setHighlight(null);
    useStore.getState().clearLocate();
  };

  // The located node keeps an outline until the user locates or clicks
  // elsewhere: pan-to-it alone left search hits and QC findings unfindable.
  const locateSet = useMemo(() => {
    if (!locate) return null;
    const routed = locate.pane ? locate.pane === paneId : paneId === "primary";
    return routed ? new Set([locate.geneId]) : null;
  }, [locate, paneId]);

  const onGeneEnter = useCallback(
    (node: GeneNode, evt: ReactMouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const where =
        node.endEvent.speciesLocation ??
        node.endEvent.destinationSpecies ??
        node.speciesId;
      setTip({
        text: node.name || t.event[node.endEvent.type],
        sub: `${t.event[node.endEvent.type]}${where ? ` @ ${where}` : ""}`,
        x: evt.clientX,
        y: evt.clientY,
        canCollapse: node.children.length > 0,
      });
      // Cursor-as-hint: annotate mode shows a "mark" cursor; internal nodes
      // show pointer (already handled by the glyph) — keep it explicit here.
      if (annotateMode) el.style.cursor = "copy";
      else el.style.cursor = "";
    },
    [t, annotateMode],
  );

  const onGeneLeave = useCallback(() => {
    setTip(null);
    const el = containerRef.current;
    if (el) el.style.cursor = "";
  }, []);

  const onLabelClick = useCallback(
    (originalLabel: string, nodeId: string | undefined, evt: ReactMouseEvent) => {
      setEditingLabel({
        originalLabel,
        nodeId,
        x: evt.clientX,
        y: evt.clientY,
      });
    },
    [],
  );

  const onGeneClick = useCallback(
    (node: GeneNode, evt: ReactMouseEvent) => {
      // Annotate mode: a plain click annotates (no Shift needed).
      if (annotateMode) {
        setAnnotating({ id: node.id, name: node.name || node.endEvent.geneName || node.id });
        return;
      }
      // Shift-click opens the annotation editor for this node.
      if (evt.shiftKey) {
        setAnnotating({ id: node.id, name: node.name || node.endEvent.geneName || node.id });
        return;
      }
      // A collapsed clade is expanded by a plain click as well: the wedge is
      // the only visible part of the whole subtree, so requiring a modifier on
      // a target that small made the documented expand gesture undiscoverable.
      if (result.collapsedIds.has(node.id) && onToggleCollapse) {
        onToggleCollapse(node.id);
        return;
      }
      // Alt/⌥- or ⌘(metaKey)-click collapses or expands an internal clade.
      // Ctrl is deliberately NOT a trigger, and the copy says so (STYLE §3.3).
      if ((evt.altKey || evt.metaKey) && node.children.length > 0 && onToggleCollapse) {
        onToggleCollapse(node.id);
        return;
      }
      setHighlight(lineageIds(node));
      // Plain click also opens the inspector: "select a node and read it".
      setInspector({ kind: "gene", id: node.id });
    },
    [annotateMode, onToggleCollapse, setAnnotating, setInspector, result.collapsedIds],
  );

  // Keyboard access to nodes (A11Y): Enter = highlight lineage, Shift+Enter =
  // annotate, Alt+Enter = collapse — same semantics as the mouse gestures.
  const onGeneKeyDown = useCallback(
    (node: GeneNode, evt: ReactKeyboardEvent) => {
      if (evt.key !== "Enter" && evt.key !== " ") return;
      evt.preventDefault();
      evt.stopPropagation();
      if (evt.shiftKey || annotateMode) {
        setAnnotating({ id: node.id, name: node.name || node.endEvent.geneName || node.id });
      } else if (result.collapsedIds.has(node.id) && onToggleCollapse) {
        // Enter/Space on a collapsed marker expands it, matching the mouse.
        onToggleCollapse(node.id);
      } else if (evt.altKey && node.children.length > 0 && onToggleCollapse) {
        onToggleCollapse(node.id);
      } else {
        setHighlight(lineageIds(node));
      }
    },
    [annotateMode, onToggleCollapse, setAnnotating, result.collapsedIds],
  );

  const gridStep = 24 * view.k;
  const gridColor = theme.gridline;
  const showGrid = gridStep >= 6;
  // Level of detail follows the zoom: heavily zoomed-out views drop
  // labels/glyphs for legibility and rendering speed.
  const detail = detailLevelForZoom(view.k);
  // A click-driven lineage highlight takes precedence over the search/filter
  // focus; clearing the click returns to whatever the filter dims.
  const effectiveHighlight = highlight ?? focus ?? null;
  // "Show only matches": hide every node outside the focus set entirely. In a
  // compare pane the caller supplies the hide set directly (the search focus),
  // because this pane's dimming belongs to the diff, not the search.
  const hideOutside = hideOutsideProp ?? (onlyMatches && focus !== null ? focus : null);

  // Virtualization: on very large trees, derive a projected-space viewport rect
  // (rounded + margined so it only changes in chunks) and let the Scene skip
  // gene elements outside it. Small trees pass null -> nothing is culled.
  const geneCount = useMemo(
    () => result.reconciliation.geneTrees.reduce((n, tr) => n + tr.nodes.length, 0),
    [result],
  );
  const ariaSummary = `${countLabel(result.reconciliation.species.nodes.length, t.species)}, ${countLabel(result.reconciliation.geneTrees.length, t.geneTreeUnit)}, ${countLabel(geneCount, t.geneNodes)}`;
  const cullRef = useRef<CullRect | null>(null);
  const viewport = useMemo<CullRect | null>(() => {
    if (geneCount <= CULL_THRESHOLD || size.w === 0) return null;
    const k = view.k;
    const mx = (size.w / k) * 0.5;
    const my = (size.h / k) * 0.5;
    const STEP = 64;
    const round = (v: number) => Math.round(v / STEP) * STEP;
    const r: CullRect = {
      x0: round(-view.x / k - mx),
      y0: round(-view.y / k - my),
      x1: round((size.w - view.x) / k + mx),
      y1: round((size.h - view.y) / k + my),
    };
    const p = cullRef.current;
    if (p && p.x0 === r.x0 && p.y0 === r.y0 && p.x1 === r.x1 && p.y1 === r.y1) return p;
    cullRef.current = r;
    return r;
  }, [geneCount, size.w, size.h, view.k, view.x, view.y]);

  return (
    <div
      ref={containerRef}
      className="canvas"
      onClick={onCanvasClick}
      style={{
        backgroundColor: theme.background,
        backgroundImage: showGrid
          ? `radial-gradient(circle, ${gridColor} 1px, transparent 1px)`
          : undefined,
        backgroundSize: showGrid ? `${gridStep}px ${gridStep}px` : undefined,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      {title && <div className="pane-label">{title}</div>}
      <Scene
        result={result}
        theme={theme}
        options={options}
        highlight={effectiveHighlight}
        hideOutside={hideOutside}
        diffSet={diffSet ?? null}
        locateSet={locateSet}
        interactive
        detail={detail}
        eventLabels={t.event}
        collapsedWord={t.collapsedClade}
        leavesWord={t.leavesUnit}
        expandHint={t.expandHint}
        mirrorWord={t.mirrorHint}
        viewportMode
        contentTransform={`translate(${view.x},${view.y}) scale(${view.k})`}
        onGeneEnter={onGeneEnter}
        onGeneLeave={onGeneLeave}
        onGeneClick={onGeneClick}
        onGeneKeyDown={onGeneKeyDown}
        onSpeciesClick={onSpeciesClick}
        labelOverrides={labelOverrides}
        labelOverridesById={labelOverridesById}
        onLabelClick={onLabelClick}
        onTransferClick={onTransferClick}
        geneColors={geneColors}
        annotations={annotations}
        showBackground={false}
        viewport={viewport}
        ariaLabel={ariaSummary}
      />

      {tip && createPortal(
        <div
          className="tooltip"
          style={{
            position: "fixed",
            left: Math.min(tip.x + 14, window.innerWidth - 280),
            top: Math.min(tip.y + 14, window.innerHeight - 120),
          }}
        >
          <strong>{tip.text}</strong>
          <span>{tip.sub}</span>
          <div className="tooltip-hint">
            <span><kbd>{t.hintClickHighlight}</kbd> {t.hintHighlightAction}</span>
            <span><kbd>{t.hintShiftAnnotate}</kbd> {t.annoTitle}</span>
            {tip.canCollapse && <span><kbd>{t.hintAltCollapse}</kbd> {t.collapseExpandAction}</span>}
          </div>
        </div>,
        document.body,
      )}

      {editingLabel && createPortal(
        <LabelEditor
          currentLabel={labelOverrides[editingLabel.originalLabel] ?? editingLabel.originalLabel}
          x={editingLabel.x}
          y={editingLabel.y}
          sameNameCount={editingLabel.nodeId ? sameNameCount(editingLabel.originalLabel) : 0}
          onCommit={(value, all) => {
            if (all || !editingLabel.nodeId) setLabelOverride(editingLabel.originalLabel, value);
            else setLabelOverrideById(editingLabel.nodeId, value);
            setEditingLabel(null);
          }}
          onCancel={() => setEditingLabel(null)}
        />,
        document.body,
      )}

      {detail === "low" && (
        <div className="overview-chip" role="status">
          {t.overviewMode}
        </div>
      )}

      {minimapPresence.mounted && (
        <MiniMap
          result={result}
          orientation={options.orientation}
          theme={theme}
          view={view}
          container={containerRef.current}
          onNav={navTo}
          state={minimapPresence.phase}
        />
      )}

      {/* Unified canvas control cluster (top-left): zoom out, zoom level,
          zoom in, fit-to-view, undo/redo, annotate, the analysis panel toggle.
          There is no fullscreen button here: presentation mode is an app-level
          shortcut (P, see App.tsx) that collapses the panels rather than asking
          the browser for fullscreen, and HelpOverlay lists it as such. Every
          pane gets the full set — undo/redo and the panel act on the document,
          not on one level, so hiding them on the nested and compare panes only
          made those views feel inert. The keyboard equivalents of these buttons
          are the ones actually bound: ⌘/Ctrl +/- zoom and F fit in this canvas,
          ⌘Z / ⌘⇧Z / ⌘Y undo-redo in App.tsx. */}
      <div className="float-toolbar">
        <button
          data-tooltip={
            view.k <= 0.030001
              ? `${t.zoomOut} (⌘/Ctrl -) — ${t.zoomLimit}`
              : `${t.zoomOut} (⌘/Ctrl -)`
          }
          aria-label={t.zoomOut}
          disabled={view.k <= 0.030001}
          onClick={() => zoomBy(1 / 1.2)}
        >
          <Icon name="minus" />
        </button>
        <span className="zoom-level" aria-label={`${t.zoomLevel} ${Math.round(view.k * 100)}%`}>{Math.round(view.k * 100)}%</span>
        <button
          data-tooltip={
            view.k >= 9.99999
              ? `${t.zoomIn} (⌘/Ctrl +) — ${t.zoomLimit}`
              : `${t.zoomIn} (⌘/Ctrl +)`
          }
          aria-label={t.zoomIn}
          disabled={view.k >= 9.99999}
          onClick={() => zoomBy(1.2)}
        >
          <Icon name="plus" />
        </button>
        <div className="ft-divider" />
        <button data-tooltip={`${t.fit} (F)`} aria-label={t.fit} onClick={fit}>
          <Icon name="fit" />
        </button>
        <button
          data-tooltip={`${t.undo} (⌘/Ctrl Z)`}
          aria-label={t.undo}
          disabled={!canUndo}
          onClick={undo}
        >
          <Icon name="undo" />
        </button>
        <button
          data-tooltip={`${t.redo} (⌘/Ctrl ⇧Z)`}
          aria-label={t.redo}
          disabled={!canRedo}
          onClick={redo}
        >
          <Icon name="redo" />
        </button>
        <div className="ft-divider" />
        <button
          className={annotateMode ? "active" : ""}
          data-tooltip={t.annoTitle}
          aria-label={t.annoTitle}
          aria-pressed={annotateMode}
          onClick={() => setAnnotateMode((v) => !v)}
        >
          <Icon name="pencil" />
        </button>
        <button
          className={rightPanelOpen ? "active" : ""}
          data-tooltip={t.analyze}
          aria-label={t.analyze}
          aria-pressed={rightPanelOpen}
          disabled={!result}
          onClick={() => (rightPanelOpen ? closePanel() : openPanel(rightPanelTab))}
        >
          <Icon name="panel" />
        </button>
      </div>
    </div>
  );
}

/**
 * Bottom-left overview thumbnail: draws the species skeleton at small scale and
 * a draggable viewport rectangle. Pointer handling is native (attached to the
 * SVG) so it does not trigger the canvas's d3-zoom pan/zoom behind it.
 */
function MiniMap({
  result,
  orientation,
  theme,
  view,
  container,
  onNav,
  state,
}: {
  result: LayoutResult;
  orientation: Orientation;
  theme: Theme;
  view: View;
  container: HTMLDivElement | null;
  onNav: (cxProj: number, cyProj: number) => void;
  state: "enter" | "shown" | "exit";
}) {
  const t = useT();
  const svgRef = useRef<SVGSVGElement>(null);
  const proj = useMemo(
    () => makeProjector(orientation, result.width, result.height),
    [orientation, result.width, result.height],
  );
  const MW = 168;
  const MH = 120;
  const ms = Math.min(MW / proj.width, MH / proj.height) || 1;
  const mapW = Math.max(1, proj.width * ms);
  const mapH = Math.max(1, proj.height * ms);

  const onNavRef = useRef(onNav);
  onNavRef.current = onNav;
  const msRef = useRef(ms);
  msRef.current = ms;

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let dragging = false;
    const toContent = (e: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      return { cx: (e.clientX - r.left) / msRef.current, cy: (e.clientY - r.top) / msRef.current };
    };
    const down = (e: PointerEvent) => {
      e.stopPropagation();
      e.preventDefault();
      dragging = true;
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      const p = toContent(e);
      onNavRef.current(p.cx, p.cy);
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      e.stopPropagation();
      const p = toContent(e);
      onNavRef.current(p.cx, p.cy);
    };
    const up = (e: PointerEvent) => {
      dragging = false;
      try {
        svg.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    const stop = (e: Event) => e.stopPropagation();
    svg.addEventListener("pointerdown", down);
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerup", up);
    svg.addEventListener("wheel", stop, { passive: false });
    svg.addEventListener("click", stop);
    return () => {
      svg.removeEventListener("pointerdown", down);
      svg.removeEventListener("pointermove", move);
      svg.removeEventListener("pointerup", up);
      svg.removeEventListener("wheel", stop);
      svg.removeEventListener("click", stop);
    };
  }, []);

  // The species outline is static during pan/zoom, so memoize it (only the
  // viewport indicator below tracks `view`). Branches that collapse to under a
  // pixel at minimap scale are dropped - invisible anyway, and on a huge species
  // tree this culls the bulk of the elements.
  const lines = useMemo(() => {
    const out: JSX.Element[] = [];
    for (const n of result.reconciliation.species.nodes) {
      if (!n.parent) continue;
      const p = result.positions.species.get(n.parent.id);
      const c = result.positions.species.get(n.id);
      if (!p || !c) continue;
      const x1 = proj.x(p.x, p.y) * ms;
      const y1 = proj.y(p.x, p.y) * ms;
      const x2 = proj.x(c.x, c.y) * ms;
      const y2 = proj.y(c.x, c.y) * ms;
      if (Math.abs(x2 - x1) < 0.6 && Math.abs(y2 - y1) < 0.6) continue;
      out.push(
        <line
          key={n.id}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={theme.speciesStroke}
          strokeWidth={1}
          strokeLinecap="round"
        />,
      );
    }
    return out;
  }, [result, theme, ms, proj]);

  const cw = container?.clientWidth ?? 0;
  const ch = container?.clientHeight ?? 0;
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const vx = clamp((-view.x / view.k) * ms, 0, mapW);
  const vy = clamp((-view.y / view.k) * ms, 0, mapH);
  const vw = clamp((cw / view.k) * ms, 2, mapW - vx);
  const vh = clamp((ch / view.k) * ms, 2, mapH - vy);

  // Keyboard operation: the minimap used to be a focusable dead end
  // (tabIndex=0, no handlers). Arrows pan the viewport, Enter recenters.
  const onKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const step = 24 / ms; // content units
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onNavRef.current(proj.width / 2, proj.height / 2);
      return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
    // Convert the viewport-center delta into a content-space target.
    const cx = (-view.x / view.k) + (cw / view.k) / 2 + dx;
    const cy = (-view.y / view.k) + (ch / view.k) / 2 + dy;
    onNavRef.current(cx, cy);
  };

  return (
    <div className="minimap" data-state={state} title={t.minimap} aria-label={t.minimap}>
      <svg
        ref={svgRef}
        width={mapW}
        height={mapH}
        tabIndex={0}
        role="group"
        aria-label={t.minimap}
        onKeyDown={onKeyDown}
        style={{ display: "block", cursor: "grab", touchAction: "none" }}
      >
        <rect x={0} y={0} width={mapW} height={mapH} fill={theme.background} />
        {lines}
        <rect
          x={vx}
          y={vy}
          width={vw}
          height={vh}
          fill={theme.id === "dark" ? "#baa7ff" : "#6550b9"}
          fillOpacity={0.12}
          stroke={theme.id === "dark" ? "#baa7ff" : "#6550b9"}
          strokeWidth={0.5}
        />
      </svg>
    </div>
  );
}

/**
 * Inline label editor: a small input overlay positioned at the clicked label's
 * screen position. Enter commits, Escape cancels, blur commits.
 */
function LabelEditor({
  currentLabel,
  x,
  y,
  sameNameCount,
  onCommit,
  onCancel,
}: {
  currentLabel: string;
  x: number;
  y: number;
  /** How many labels share this text (0 = unknown); >1 shows the scope choice. */
  sameNameCount: number;
  onCommit: (value: string, allSameName: boolean) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [value, setValue] = useState(currentLabel);
  const [all, setAll] = useState(false);
  const done = useRef(false);
  const finish = (commit: boolean) => {
    if (done.current) return;
    done.current = true;
    if (commit) onCommit(value, all);
    else onCancel();
  };
  return (
    <div className="label-edit-pop" style={{ position: "fixed", left: x, top: y }}>
      <input
        className="label-edit-input"
        value={value}
        autoFocus
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); finish(true); }
          else if (e.key === "Escape") { e.preventDefault(); finish(false); }
        }}
        onBlur={() => finish(true)}
        aria-label={t.renameLabel}
      />
      {sameNameCount > 1 && (
        <label className="label-edit-scope">
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => setAll(e.target.checked)}
          />
          {t.renameAllSameName.replace("{n}", String(sameNameCount))}
        </label>
      )}
    </div>
  );
}
