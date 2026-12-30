import { useLayoutEffect, useRef, useState } from "react";
import type { CycleRecord } from "../core/state";
import { buildTimeline, formatAddress, traceState, type TimelineRow } from "./cycleView";
import { Mark } from "./Prediction";

type GridProps = {
  records: readonly CycleRecord[];
  comparison?: boolean;
};

export function CycleHeader({ records, comparison }: GridProps) {
  return (
    <thead>
      <tr>
        <th scope="col">Instruction</th>
        {records.map(({ cycle, resolution }) => {
          const label = resolution
            ? `Cycle ${cycle}, branch at ${formatAddress(resolution.pc)} resolves`
            : undefined;
          return (
            <th
              scope="col"
              key={cycle}
              aria-label={label}
              title={label}
              data-resolution={resolution ? true : undefined}
              aria-current={!comparison && cycle === records.at(-1)?.cycle ? "step" : undefined}
            >
              {cycle}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function InstructionRow({ row, records, comparison }: GridProps & { row: TimelineRow }) {
  const { slot, fetchedAt, keptAt, stages } = row;
  return (
    <tr>
      <th scope="row">
        {formatAddress(slot.pc)} {slot.instruction.op}
        <span className="sr-only"> fetched in cycle {fetchedAt}</span>
      </th>
      {records.map(({ cycle, resolution }, i) => {
        const stage = stages[i];
        const trace = traceState(row, cycle);
        const flushed = trace === "flushed";
        const confirmed = !comparison && keptAt === cycle;
        const restarted = !comparison && trace === "recovered" && stage === "IF";
        return (
          <td
            key={cycle}
            className={stage === "EX" && !trace ? "highlight" : undefined}
            data-resolution={resolution && !comparison ? true : undefined}
            data-trace={trace ?? undefined}
            data-flushed={flushed || undefined}
          >
            {stage}
            {flushed && (
              <>
                <span aria-hidden="true"> ×</span>
                <span className="sr-only"> flushed</span>
              </>
            )}
            {confirmed && (
              <>
                <Mark correct />
                <span className="sr-only"> kept</span>
              </>
            )}
            {restarted && (
              <>
                <Restart />
                <span className="sr-only"> recovery fetch</span>
              </>
            )}
            {trace === "pending" && <span className="sr-only"> pending</span>}
          </td>
        );
      })}
    </tr>
  );
}

function Restart() {
  return (
    <svg className="mark" aria-hidden="true" viewBox="0 0 16 16">
      <path d="M2 2v8h12m-4-4 4 4-4 4" />
    </svg>
  );
}

export function Timeline({ records }: { records: readonly CycleRecord[] }) {
  const [open, setOpen] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [open, records]);

  const predicting = records.some((record) => record.stages.IF?.prediction);
  return (
    <details className="timeline" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Cycle timeline</summary>
      {open &&
        (records.length === 0 ? (
          <p>Play or step to record the first cycle.</p>
        ) : (
          <>
            <div
              className="table-scroll"
              ref={scroll}
              tabIndex={0}
              role="region"
              aria-label="Recorded cycles"
            >
              <table aria-label="Cycle timeline">
                <CycleHeader records={records} />
                <tbody>
                  {buildTimeline(records).map((row) => (
                    <InstructionRow key={row.slot.id} row={row} records={records} />
                  ))}
                </tbody>
                {records.some((record) => record.branch || record.fetchStatus === "blocked") && (
                  <tfoot>
                    <tr>
                      <th scope="row">{predicting ? "Cycles lost" : "Fetch waits"}</th>
                      {records.map(({ cycle, fetchStatus, resolution }) => (
                        <td key={cycle} data-resolution={resolution ? true : undefined}>
                          {resolution
                            ? `+${resolution.lostCycles}`
                            : fetchStatus === "blocked"
                              ? "Wait"
                              : null}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {predicting && (
              <div className="trace-key">
                <span>
                  <i aria-hidden="true" /> Pending
                </span>
                <span className="kept">
                  <Mark correct /> Kept
                </span>
                <span className="flushed">
                  <Mark correct={false} /> Flushed
                </span>
                <span className="recovered">
                  <Restart /> Recovery fetch
                </span>
              </div>
            )}
          </>
        ))}
    </details>
  );
}
