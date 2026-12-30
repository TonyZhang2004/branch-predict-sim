import { WORD_BYTES, type Program } from "../core/instruction";
import { formatAddress, formatInstruction } from "./cycleView";

export function ProgramList({
  program,
  activePc,
}: {
  program: Program;
  activePc: number | undefined;
}) {
  return (
    <section aria-label="Program" className="program">
      <h2>Program</h2>
      <ol>
        {program.instructions.map((instruction, index) => {
          const pc = index * WORD_BYTES;
          const address = formatAddress(pc);
          return (
            <li key={pc} data-pc={address} className={pc === activePc ? "highlight" : undefined}>
              <span>{address}</span> <span>{formatInstruction(instruction)}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
