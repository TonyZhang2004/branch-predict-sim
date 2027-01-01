import { useState, type ReactNode } from "react";

const initialWidth = 33;
const minWidth = 26;
const maxWidth = 50;

/** Both the pointer and the keyboard move the same pane boundary. */
export function Workspace({ program, children }: { program: ReactNode; children: ReactNode }) {
  const [width, setWidth] = useState(initialWidth);
  function resize(percent: number) {
    setWidth(Math.min(maxWidth, Math.max(minWidth, Math.round(percent))));
  }
  return (
    <div
      className="workspace"
      style={{ gridTemplateColumns: `minmax(244px, ${width}%) 6px minmax(0, 1fr)` }}
    >
      {program}
      <div
        className="divider"
        role="separator"
        tabIndex={0}
        aria-label="Program width"
        aria-orientation="vertical"
        aria-controls="source-pane"
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        aria-valuetext={width + "%"}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const divider = event.currentTarget;
          if (!divider.hasPointerCapture(event.pointerId)) return;
          const box = divider.parentElement!.getBoundingClientRect();
          resize((100 * (event.clientX - box.left)) / box.width);
        }}
        onDoubleClick={() => resize(initialWidth)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") resize(width - 2);
          else if (event.key === "ArrowRight") resize(width + 2);
          else if (event.key === "Home") resize(minWidth);
          else if (event.key === "End") resize(maxWidth);
          else return;
          event.preventDefault();
        }}
      />
      <section className="output" aria-label="Execution">
        {children}
      </section>
    </div>
  );
}
