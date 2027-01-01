import type { CycleRecord } from "../core/state";
import { formatAddress, traceState, type TimelineRow } from "./cycleView";

type GridProps = {
  records: readonly CycleRecord[];
};

export function CycleHeader({ records }: GridProps) {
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
            >
              {cycle}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

export function InstructionRow({ row, records }: GridProps & { row: TimelineRow }) {
  const { slot, fetchedAt, stages } = row;
  return (
    <tr>
      <th scope="row">
        {formatAddress(slot.pc)} {slot.instruction.op}
        <span className="sr-only"> fetched in cycle {fetchedAt}</span>
      </th>
      {records.map(({ cycle }, i) => {
        const stage = stages[i];
        const trace = traceState(row, cycle);
        const flushed = trace === "flushed";
        return (
          <td key={cycle} data-trace={trace ?? undefined} data-flushed={flushed || undefined}>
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
  );
}
