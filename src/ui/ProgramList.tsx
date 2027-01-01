import { useState } from "react";
import { WORD_BYTES } from "../core/instruction";
import { branchDemo } from "../examples/programs";
import type { PlaybackController, PlaybackSnapshot } from "../playback/controller";
import { formatAddress, formatInstruction } from "./cycleView";
import { ProgramPicker } from "./PlaybackControls";

type Props = {
  controller: PlaybackController;
  snapshot: PlaybackSnapshot;
  hoverPc: number | undefined;
  onHover: (pc: number | undefined) => void;
};

export function ProgramList({ controller, snapshot, hoverPc, onHover }: Props) {
  const { program } = snapshot;
  const [size, setSize] = useState(14);
  const comments =
    program === branchDemo
      ? ["Test the input", "Fall-through path", null, "Branch target"]
      : ["Set counter", "Loop body", null, "After the loop"];
  return (
    <section aria-label="Program" id="source-pane" className="program">
      <div className="pane-heading">
        <h2>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 2h10l4 4v16H5zM14 2v5h5M8 12h8m-8 4h5" />
          </svg>
          Program
        </h2>
        <span>Read only</span>
      </div>
      <div className="pane-tools">
        <ProgramPicker controller={controller} snapshot={snapshot} />
        <div className="font-controls">
          <button
            aria-label="Smaller program text"
            disabled={size <= 12}
            onClick={() => setSize(size - 1)}
          >
            A−
          </button>
          <button
            aria-label="Larger program text"
            disabled={size >= 18}
            onClick={() => setSize(size + 1)}
          >
            A+
          </button>
        </div>
      </div>
      <ol style={{ fontSize: size }}>
        {program.instructions.map((instruction, index) => {
          const pc = index * WORD_BYTES;
          const operands = formatInstruction(instruction)
            .slice(instruction.op.length + 1)
            .split(", ");
          return (
            <li key={pc} data-pc={formatAddress(pc)}>
              {comments[index] && <span className="comment"># {comments[index]}</span>}
              <div
                className="source-line"
                data-hover={hoverPc === pc || undefined}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") onHover(pc);
                }}
                onPointerLeave={() => onHover(undefined)}
              >
                <span className="address">{formatAddress(pc)}</span>
                <span className="assembly">
                  <b>{instruction.op}</b>{" "}
                  {operands.map((operand, i) => (
                    <span key={i}>
                      {i > 0 && ", "}
                      <span className={operand.startsWith("x") ? "reg" : "number"}>{operand}</span>
                    </span>
                  ))}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
