import { useLayoutEffect, useRef, useState } from "react";
import type { CycleRecord } from "../core/state";
import { buildTimeline, formatAddress } from "./cycleView";

export function Timeline({ records }: { records: readonly CycleRecord[] }) {
  const [open, setOpen] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [open, records]);

  return (
    <details className="timeline" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Cycle timeline</summary>
      {open &&
        (records.length === 0 ? (
          <p>Play or step to record the first cycle.</p>
        ) : (
          <div
            className="table-scroll"
            ref={scroll}
            tabIndex={0}
            role="region"
            aria-label="Recorded cycles"
          >
            <table aria-label="Cycle timeline">
              <thead>
                <tr>
                  <th scope="col">Instruction</th>
                  {records.map(({ cycle }) => (
                    <th scope="col" key={cycle}>
                      {cycle}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {buildTimeline(records).map(({ slot, fetchedAt, stages, flushedAt }) => (
                  <tr key={slot.id}>
                    <th scope="row">
                      {formatAddress(slot.pc)} {slot.instruction.op}
                      <span className="sr-only"> fetched in cycle {fetchedAt}</span>
                    </th>
                    {stages.map((stage, i) => {
                      const flushed = records[i]!.cycle === flushedAt;
                      return (
                        <td
                          key={i}
                          className={stage === "EX" ? "highlight" : undefined}
                          data-flushed={flushed || undefined}
                        >
                          {stage}
                          {flushed && (
                            <>
                              <span aria-hidden="true"> ×</span>
                              <span className="sr-only"> flushed</span>
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              {records.some((record) => record.fetchStatus === "blocked") && (
                <tfoot>
                  <tr>
                    <th scope="row">Fetch waits</th>
                    {records.map(({ cycle, fetchStatus }) => (
                      <td key={cycle}>{fetchStatus === "blocked" ? "Wait" : null}</td>
                    ))}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        ))}
    </details>
  );
}
