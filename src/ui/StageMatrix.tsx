import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { CycleRecord } from "../core/state";
import { formatAddress, stageNames, stageOrder, type Stage } from "./cycleView";
import { historyWindow, stageTrace, visibleCycles } from "./historyWindow";

type Props = {
  records: readonly CycleRecord[];
  waiting: boolean;
  inspected: number | null;
  onInspect: (cycle: number | null) => void;
  hoverPc: number | undefined;
  onHover: (pc: number | undefined) => void;
};

const marks = { flushed: "×", kept: "✓", recovered: "↳", pending: "" };

export function StageMatrix({ records, waiting, inspected, onInspect, hoverPc, onHover }: Props) {
  const matrix = useRef<HTMLDivElement>(null);
  const [hoveredVisit, setHoveredVisit] = useState<number>();
  const hoveringCell = useRef(false);
  const [span, setSpan] = useState(8);
  const [pageEnd, setPageEnd] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSpan(visibleCycles(entry.contentRect.width));
    });
    observer.observe(matrix.current!);
    return () => observer.disconnect();
  }, []);

  const { columns, start, end, earlier, later, selected } = historyWindow(
    records,
    span,
    inspected,
    pageEnd,
  );
  // A page change or reset can remove the cell before pointerleave fires.
  // Only clear matrix-owned hover, never a highlight from the program pane.
  useLayoutEffect(() => {
    return () => {
      if (hoveringCell.current) {
        hoveringCell.current = false;
        setHoveredVisit(undefined);
        onHover(undefined);
      }
    };
  }, [start, end, onHover]);

  const grid = {
    "--columns": columns.length || 1,
    "--selected-column": selected - start + 2,
  } as CSSProperties;

  function inspect(cycle: number, page = end) {
    setPageEnd(page);
    onInspect(cycle === records.length ? null : cycle);
  }

  function stageCell(record: CycleRecord, stage: Stage, index: number) {
    const { cycle, stages } = record;
    const slot = stages[stage];
    if (!slot) {
      return (
        <td key={cycle} data-cycle={cycle}>
          {stage === "IF" && record.fetchStatus === "blocked" ? "Wait" : null}
        </td>
      );
    }
    const address = formatAddress(slot.pc);
    const trace = stageTrace(records, record, stage);
    // Every occupied slot advances one stage per cycle. Wait stalls only fetch.
    const fetched = cycle - index;
    const outcome = trace === "recovered" ? "recovery fetch" : trace;
    const label = `Cycle ${cycle}, ${stage} ${address} ${slot.instruction.op}, fetched in cycle ${fetched}${outcome ? `, ${outcome}` : ""}`;
    return (
      <td
        key={cycle}
        data-cycle={cycle}
        data-pc={address}
        data-trace={trace ?? undefined}
        data-hover={
          (hoverPc === slot.pc && (hoveredVisit === undefined || hoveredVisit === slot.id)) ||
          undefined
        }
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse") return;
          hoveringCell.current = true;
          setHoveredVisit(slot.id);
          onHover(slot.pc);
        }}
        onPointerLeave={() => {
          hoveringCell.current = false;
          setHoveredVisit(undefined);
          onHover(undefined);
        }}
      >
        <button aria-label={label} title={label} onClick={() => inspect(cycle)}>
          {address}
          {trace && marks[trace] && <b aria-hidden="true">{marks[trace]}</b>}
        </button>
      </td>
    );
  }

  return (
    <section className="stage-matrix" aria-label="Cycle history">
      <div className="matrix-toolbar">
        <strong>Cycles</strong>
        <button
          aria-label="Earlier cycles"
          disabled={earlier === null}
          onClick={() => earlier !== null && inspect(earlier, earlier)}
        >
          ‹
        </button>
        <span className="matrix-range">{end ? `${start}–${end}` : "—"}</span>
        <button
          aria-label="Later cycles"
          disabled={later === null}
          onClick={() => later !== null && inspect(later, later)}
        >
          ›
        </button>
        <button aria-pressed={inspected === null} onClick={() => onInspect(null)}>
          Latest
        </button>
      </div>
      <div className="matrix-grid" ref={matrix} style={grid} data-active={end > 0 || undefined}>
        <table aria-label="Stage history">
          <thead>
            <tr>
              <th scope="col">Stage</th>
              {!end && <th scope="col">Play or step to begin</th>}
              {columns.map(({ cycle }) => (
                <th
                  scope="col"
                  key={cycle}
                  data-cycle={cycle}
                  aria-current={selected === cycle ? "step" : undefined}
                >
                  <button aria-label={`Inspect cycle ${cycle}`} onClick={() => inspect(cycle)}>
                    {cycle}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {stageOrder.map((stage, index) => (
              <tr key={stage} data-stage={stage}>
                <th scope="row" title={stageNames[stage]}>
                  {stage}
                </th>
                {!end && <td />}
                {columns.map((record) => stageCell(record, stage, index))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" title={waiting ? "Fetch waits" : "Cycles lost"}>
                {waiting ? "Waits" : "Lost"}
              </th>
              {!end && <td />}
              {columns.map(({ cycle, resolution, fetchStatus }) => (
                <td key={cycle} data-cycle={cycle} data-cost={resolution?.lostCycles || undefined}>
                  {resolution ? `+${resolution.lostCycles}` : fetchStatus === "blocked" ? 1 : null}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      {!waiting && (
        <div className="matrix-legend">
          <span data-trace="kept">✓ Kept</span>
          <span data-trace="flushed">× Flushed</span>
          <span data-trace="recovered">↳ Recovery</span>
        </div>
      )}
    </section>
  );
}
