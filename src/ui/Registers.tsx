import { useState } from "react";
import type { Program } from "../core/instruction";
import { referencedRegisters } from "./cycleView";

type Props = {
  program: Program;
  values: readonly number[];
  written: number | undefined;
};

export function Registers({ program, values, written }: Props) {
  const [all, setAll] = useState(false);
  const visible = all ? [...values.keys()] : referencedRegisters(program);

  return (
    <section aria-label="Registers" className="registers">
      <div className="register-heading">
        <h2>Registers</h2>
        <button aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "Show used" : "Show all"}
        </button>
      </div>
      <dl>
        {visible.map((index) => (
          <div
            key={index}
            data-register={`x${index}`}
            className={written === index ? "highlight" : undefined}
          >
            <dt>x{index}</dt> <dd>{values[index]}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
