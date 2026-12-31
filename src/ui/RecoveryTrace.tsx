import { useState } from "react";
import type { CycleRecord } from "../core/state";
import { branchDemoTraces } from "../examples/recovery";
import { recoveryPath } from "./cycleView";
import { Mark } from "./Prediction";
import { CycleHeader, InstructionRow } from "./Timeline";

function Outcome({
  path,
  axis,
}: {
  path: ReturnType<typeof recoveryPath>;
  axis: readonly CycleRecord[];
}) {
  const correct = path.resolution.directionCorrect;
  return (
    <tbody>
      <tr>
        <th colSpan={axis.length + 1} scope="rowgroup">
          <div className="outcome">
            <span className="marked" data-correct={correct}>
              <Mark correct={correct} />
              {correct ? "Correct prediction" : "Misprediction"}
            </span>
            <span>Write-back in cycle {path.writeBackAt}</span>
          </div>
        </th>
      </tr>
      {path.rows.map((row) => (
        <InstructionRow key={row.slot.id} row={row} records={axis} comparison />
      ))}
    </tbody>
  );
}

function Comparison() {
  const [{ taken, notTaken }] = useState(branchDemoTraces);
  const hit = recoveryPath(taken);
  const miss = recoveryPath(notTaken);
  return (
    <>
      <table aria-label="Recovery trace">
        <CycleHeader records={notTaken} comparison />
        <Outcome path={hit} axis={notTaken} />
        <Outcome path={miss} axis={notTaken} />
      </table>
      <div className="trace-cost">
        <strong className="marked" data-correct={false}>
          <Mark correct={false} /> Flushed in cycle {miss.resolvedAt}
        </strong>
        <strong>+{miss.resolution.lostCycles} cycles</strong>
      </div>
    </>
  );
}

/** Keep the completed comparison independent from the live, elapsed-only timeline. */
export function RecoveryTrace() {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="timeline comparison"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        <span>Recovery trace</span> <span>Branch demo</span>
      </summary>
      {open && (
        <>
          <p>Fixed comparison · Always taken vs. Always not taken</p>
          <Comparison />
        </>
      )}
    </details>
  );
}
