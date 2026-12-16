import { useMemo, useRef } from "react";
import { formatConfidence, useT, type Dict } from "../i18n";
import { useStore, type PaneId } from "../state/store";
import { APP_NAME, APP_VERSION } from "../version";
import type { GeneNode } from "../model/types";
import { resolveDonor, transferArrivals } from "../model/transfers";
import { Icon } from "./Icon";
import { usePresence } from "./hooks";

/**
 * A dockable node inspector: click a gene glyph or a transfer arc and this
 * card shows the scientific detail a reviewer needs - every event with its
 * species, time slice, confidence, the transfer's donor and recipient, branch
 * length, family, parent/children counts and the user annotation. The hover
 * tooltip stays a lightweight preview; this is the "read one event properly"
 * surface the app lacked.
 */
function supportLabel(type: string, t: Dict): string {
  switch (type) {
    case "bootstrap":
      return t.supportBootstrap;
    case "posterior":
      return t.supportPosterior;
    case "alrt":
      return t.supportAlrt;
    default:
      return t.supportUnknown;
  }
}

export function NodeInspector() {
  const t = useT();
  const inspector = useStore((s) => s.inspector);
  const setInspector = useStore((s) => s.setInspector);
  const recon = useStore((s) => s.recon);
  const nested = useStore((s) => s.nested);
  const compare = useStore((s) => s.compare);
  const annotations = useStore((s) => s.annotations);
  const setAnnotating = useStore((s) => s.setAnnotating);
  const locateGene = useStore((s) => s.locateGene);

  const info = useMemo(() => {
    if (!inspector) return null;
    const pools: { label: string; pane: PaneId; recon: typeof recon }[] = [
      { label: t.scopePrimary, pane: "primary", recon },
      { label: t.paneSymbiontHost, pane: "nested", recon: nested },
      { label: t.paneComparison, pane: "compare", recon: compare },
    ];
    for (const pool of pools) {
      if (!pool.recon) continue;
      if (inspector.kind === "gene") {
        for (const tree of pool.recon.geneTrees) {
          const g = tree.nodes.find((n) => n.id === inspector.id);
          if (g) return { pane: pool.label, paneId: pool.pane, gene: g, family: tree.name || `${t.geneTree} ${tree.index + 1}`, transfer: null as null | { donor: string; recipient: string } };
        }
      } else {
        // A transfer id names the ARRIVAL node and, after "@", which of that
        // node's arrivals was clicked ("tr-<nodeId>@<n>"; a bare
        // "tr-<nodeId>" means the first one).
        const m = /^tr-(.+?)(?:@(\d+))?$/.exec(inspector.id);
        const nodeId = m ? m[1] : inspector.id.replace(/^tr-/, "");
        const wanted = m && m[2] ? Number(m[2]) : 0;
        for (const tree of pool.recon.geneTrees) {
          const g = tree.nodes.find((n) => n.id === nodeId);
          if (g) {
            const arrivals = transferArrivals(g);
            const arr = arrivals[Math.min(wanted, arrivals.length - 1)];
            if (arr) {
              return {
                pane: pool.label,
                paneId: pool.pane,
                gene: g,
                family: tree.name ?? `#${tree.index + 1}`,
                transfer: {
                  donor:
                    arr.speciesLocation ||
                    resolveDonor(g)?.speciesId ||
                    t.inspNone,
                  recipient: arr.destinationSpecies || g.speciesId || t.inspNone,
                },
              };
            }
          }
        }
      }
    }
    return null;
  }, [inspector, recon, nested, compare, t]);

  // The card keeps its last node while it fades out; `inspector` is already
  // null by the time the exit transition runs.
  const lastInfo = useRef(info);
  if (info) lastInfo.current = info;
  const presence = usePresence(!!info);
  if (!presence.mounted || !lastInfo.current) return null;
  const shown = lastInfo.current;
  const g: GeneNode = shown.gene;
  const note = annotations[g.id];

  const rows: [string, string][] = [];
  rows.push([t.inspSpecies, g.speciesId || g.endEvent.speciesLocation || g.endEvent.destinationSpecies || t.inspNone]);
  rows.push([t.inspFamily, shown.family]);
  if (shown.transfer) {
    rows.push([t.inspDonor, shown.transfer.donor]);
    rows.push([t.inspRecipient, shown.transfer.recipient]);
  }
  if (g.endEvent.timeSlice != null) rows.push([t.inspTimeSlice, String(g.endEvent.timeSlice)]);
  if (g.endEvent.confidence != null) rows.push([t.inspConfidence, formatConfidence(g.endEvent.confidence)]);
  else if (g.support) rows.push([t.inspSupport, `${g.support.value}${g.support.type ? ` (${supportLabel(g.support.type, t)})` : ""}`]);
  for (const e of g.events) {
    if (e.type === "transferBack") {
      rows.push([
        t.event.transferBack,
        `${e.speciesLocation || t.inspNone} → ${e.destinationSpecies || t.inspNone}`,
      ]);
      if (e.timeSlice != null) rows.push([t.inspTimeSlice, String(e.timeSlice)]);
      if (e.confidence != null) rows.push([t.inspConfidence, formatConfidence(e.confidence)]);
    }
  }
  if (g.branchLength != null) rows.push([t.inspBranch, String(g.branchLength)]);
  rows.push([t.inspParent, g.parent ? g.parent.name || t.event[g.parent.endEvent.type] : t.inspNone]);
  rows.push([t.inspChildren, String(g.children.length)]);

  const copyDetails = () => {
    const text = [
      `${t.inspectorTitle} — ${APP_NAME} ${APP_VERSION}`,
      `id: ${g.id}`,
      ...rows.map(([k, v]) => `${k}: ${v}`),
      ...(note ? [`${t.inspAnnotation}: ${note.text}`] : []),
    ].join("\n");
    void navigator.clipboard?.writeText(text);
  };

  return (
    <div
      className="node-inspector"
      data-state={presence.phase}
      role="complementary"
      aria-label={t.inspectorTitle}
    >
      <div className="ni-head">
        <strong>{g.name || g.endEvent.geneName || t.inspNone}</strong>
        <span className="ni-spacer" />
        <button aria-label={t.close} onClick={() => setInspector(null)}>
          <Icon name="close" size={12} />
        </button>
      </div>
      <div className="ni-meta">
        <span className="ni-event">{t.event[g.endEvent.type]}</span>
        <span className="ni-pane">{shown.pane}</span>
      </div>
      <dl className="ni-rows">
        {rows.map(([k, v]) => (
          <div key={k} className="ni-row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {note && (
        <p className="ni-note">
          <strong>{t.inspAnnotation}:</strong> {note.text}
        </p>
      )}
      <div className="ni-actions">
        <button className="btn ghost" onClick={() => locateGene(g.id, shown.paneId)}>
          {t.inspLocate}
        </button>
        <button
          className="btn ghost"
          onClick={() => setAnnotating({ id: g.id, name: g.name || g.endEvent.geneName || g.id })}
        >
          {t.annoTitle}
        </button>
        <button className="btn ghost" onClick={copyDetails}>
          {t.inspCopy}
        </button>
      </div>
    </div>
  );
}
