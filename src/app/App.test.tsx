import { describe, it, expect, beforeEach, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { App } from "./App";
import { useStore } from "../state/store";

/** jsdom lacks a few browser APIs the app uses; stub the ones touched on mount. */
beforeEach(() => {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
  (globalThis as Record<string, unknown>).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  localStorage.clear();
  useStore.setState({
    xml: null, fileName: null, recon: null, error: null, warnings: [],
    nested: null, nestedName: null, nestedXml: null, nestedError: null,
    compare: null, compareName: null, compareXml: null, compareError: null,
    swapped: new Set(), nestedSwapped: new Set(), collapsed: new Set(),
    geneColors: {}, annotations: {}, annotating: null,
    sampleId: null, searchQuery: "", searchRegex: false, onlyMatches: false,
    eventFilter: { speciation: true, duplication: true, loss: true, transfer: true, leaf: true },
    familyFilter: null, confidenceMin: 0, confidenceMax: 1, locate: null,
    past: [], future: [], pendingMulti: null,
  });
});

async function renderApp(host: HTMLDivElement) {
  const root = createRoot(host);
  await act(async () => {
    root.render(<App />);
    // Wait past the ~350ms "rendering" flash timer and the initial layout
    // effect so their store updates happen inside act() (React test hygiene).
    await new Promise((r) => setTimeout(r, 400));
  });
  return root;
}

async function unmountAndRemove(root: ReturnType<typeof createRoot>, host: HTMLDivElement) {
  await act(async () => {
    root.unmount();
  });
  host.remove();
}

describe("compare mode wiring", () => {
  const COMPARE_NHX =
    "((alpha_g1[&&NHX:S=Alpha:D=N],alpha_g2[&&NHX:S=Alpha:D=N])[&&NHX:S=Alpha:D=Y],beta_g[&&NHX:S=Beta:D=N])[&&NHX:S=Root:D=N];";
  const PRIMARY_NHX =
    "((gamma_g1[&&NHX:S=Alpha:D=N],gamma_g2[&&NHX:S=Alpha:D=N])[&&NHX:S=Alpha:D=Y],gamma_g3[&&NHX:S=Beta:D=N])[&&NHX:S=Root:D=N];";

  async function loadBoth() {
    await act(async () => {
      useStore.getState().loadXml(PRIMARY_NHX, "primary.nhx");
      useStore.getState().loadCompareXml(COMPARE_NHX, "compare.nhx");
    });
  }

  it("M-1: 'show only matches' keeps the compared document's own matches", async () => {
    await loadBoth();
    await act(async () => {
      useStore.setState({ searchQuery: "beta_g", onlyMatches: true });
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    // `beta_g` exists only in the compared document. The second pane used to be
    // filtered by the PRIMARY document's match ids - which can never name a node
    // of the compared document - so it was blanked to an empty drawing.
    const panes = Array.from(host.querySelectorAll(".split-pane"));
    expect(panes.length).toBe(2);
    expect(panes[1].textContent ?? "").toContain("beta_g");
    await unmountAndRemove(root, host);
  });

  it("L-9: the inspector locates a node in the pane that owns it", async () => {
    await loadBoth();
    const compare = useStore.getState().compare!;
    const node = compare.geneTrees[0].nodes.find((n) => n.endEvent.geneName === "beta_g")!;
    await act(async () => {
      useStore.setState({ inspector: { kind: "gene", id: node.id } });
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    const locateBtn = Array.from(host.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim() === "Locate",
    );
    expect(locateBtn).toBeDefined();
    await act(async () => {
      locateBtn!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    // Without the pane, the locate ring was drawn in the PRIMARY pane (where the
    // id belongs to nothing) and the compared pane never showed it.
    expect(useStore.getState().locate?.pane).toBe("compare");
    expect(useStore.getState().locate?.geneId).toBe(node.id);
    await unmountAndRemove(root, host);
  });
});

describe("App smoke render", () => {
  it("renders menu bar, sidebar and the empty-state hub without crashing", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    expect(host.querySelector(".menu-bar")).not.toBeNull();
    expect(host.querySelector(".state-panel.empty-hub")).not.toBeNull();
    // Nothing to control and nothing to analyse: both panels stay out of the
    // way until a document exists, so the hub owns the window.
    expect(host.querySelector(".sidebar")).toBeNull();
    expect(host.querySelector(".right-panel")).toBeNull();
    await unmountAndRemove(root, host);
  });

  it("renders an error panel with recovery actions after a parse failure", async () => {
    await act(async () => {
      useStore.getState().loadXml("<broken", "bad.xml");
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    expect(host.querySelector(".state-panel.error")).not.toBeNull();
    // The recovery actions must be present (reopen / sample / back).
    expect(host.querySelector(".error-actions")).not.toBeNull();
    await unmountAndRemove(root, host);
  });

  it("renders the canvas once a valid document is loaded", async () => {
    const NHX =
      "((rabbit_g1[&&NHX:S=Rabbit:D=N],rabbit_g2[&&NHX:S=Rabbit:D=N])[&&NHX:S=Rabbit:D=Y],platypus_g[&&NHX:S=Platypus:D=N])[&&NHX:S=Mammalia:D=N];";
    await act(async () => {
      useStore.getState().loadXml(NHX, "good.nhx");
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    expect(host.querySelector(".canvas")).not.toBeNull();
    // The canvas control cluster (zoom, fit, undo/redo, annotate, panel).
    expect(host.querySelector(".float-toolbar")).not.toBeNull();
    await unmountAndRemove(root, host);
  });

  it("makes interactive gene nodes keyboard-reachable real tab stops", async () => {
    const NHX =
      "((rabbit_g1[&&NHX:S=Rabbit:D=N],rabbit_g2[&&NHX:S=Rabbit:D=N])[&&NHX:S=Rabbit:D=Y],platypus_g[&&NHX:S=Platypus:D=N])[&&NHX:S=Mammalia:D=N];";
    await act(async () => {
      useStore.getState().loadXml(NHX, "good.nhx");
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    const canvas = host.querySelector(".canvas") as HTMLElement;
    const buttons = Array.from(canvas.querySelectorAll<SVGElement>('g[role="button"]'));
    // The gene layer has to be keyboard reachable, but making EVERY glyph a tab
    // stop would turn a real reconciliation into thousands of stops before focus
    // could leave the canvas. The layer is a roving single stop with arrow-key
    // traversal, so the assertions are: more than one interactive node exists,
    // exactly one is in the tab order, and arrowing moves that stop to a
    // sibling instead of stranding the handler.
    expect(buttons.length).toBeGreaterThan(1);
    const stops = buttons.filter((b) => b.getAttribute("tabindex") === "0");
    expect(stops).toHaveLength(1);
    const start = stops[0];
    const next = start.nextElementSibling as SVGElement | null;
    expect(next?.tagName).toBe("g");
    expect(next?.getAttribute("tabindex")).toBe("-1");
    await act(async () => {
      start.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
      );
    });
    expect(start.getAttribute("tabindex")).toBe("-1");
    expect(next!.getAttribute("tabindex")).toBe("0");
    await unmountAndRemove(root, host);
  });

  /**
   * STYLE-GUIDE-UI §5.2 / §5.1: the BCP-47 tag written to `<html lang>` comes
   * from the single-source `htmlLang` map in `src/i18n.ts`, not from a
   * `locale === "zh" ? "zh-CN" : "en"` ternary in the component (the same map
   * `main.tsx` uses for the pre-paint write). The tags are spelled out
   * literally per locale, so a swapped or dropped lookup fails here instead of
   * quietly following whatever the map holds.
   */
  it.each([
    ["en", "en"],
    ["zh", "zh-CN"],
  ] as const)(
    'announces the %s interface to assistive tech with <html lang="%s">',
    async (locale, tag) => {
      const prev = useStore.getState().locale;
      useStore.setState({ locale });
      const host = document.createElement("div");
      document.body.appendChild(host);
      try {
        const root = await renderApp(host);
        expect(document.documentElement.lang).toBe(tag);
        await unmountAndRemove(root, host);
      } finally {
        useStore.setState({ locale: prev });
      }
    },
  );
});

describe("modal escape routes", () => {
  it("closes the About dialog on Escape", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    await act(async () => {
      host.querySelector<HTMLButtonElement>('.menu-bar-item[aria-label="Help"]')!.click();
    });
    await act(async () => {
      [...host.querySelectorAll<HTMLButtonElement>("#menu-help button")]
        .find((b) => /About/.test(b.textContent ?? ""))!
        .click();
    });
    expect(host.querySelector('[aria-label="About PhyloRecViewer"]')).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host.querySelector('[aria-label="About PhyloRecViewer"]')).toBeNull();
    await unmountAndRemove(root, host);
  });

  it("closes the restore-session prompt on Escape (start blank)", async () => {
    await act(async () => {
      useStore.setState({ pendingRestore: { savedAt: Date.now() } });
    });
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = await renderApp(host);
    expect(host.querySelector('[aria-label="Restore last session?"]')).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(host.querySelector('[aria-label="Restore last session?"]')).toBeNull();
    await unmountAndRemove(root, host);
  });
});
