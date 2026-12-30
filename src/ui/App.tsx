import { useState, type KeyboardEvent } from "react";
import { WORD_BYTES } from "../core/instruction";
import type { PlaybackSnapshot } from "../playback/controller";
import type { Stage } from "./cycleView";
import { Pipeline } from "./Pipeline";
import { PlaybackControls } from "./PlaybackControls";
import { ProgramList } from "./ProgramList";
import { Registers } from "./Registers";
import { Timeline } from "./Timeline";
import { usePlayback } from "./usePlayback";

function RunView({ snapshot }: { snapshot: PlaybackSnapshot }) {
  const { cpu, records, program, status } = snapshot;
  const [focused, setFocused] = useState<Stage | null>(null);
  const record = records.at(-1);
  const active = record?.stages[focused ?? "EX"] ?? record?.stages.EX;

  return (
    <>
      <Pipeline
        record={record}
        exitPc={program.instructions.length * WORD_BYTES}
        summary={
          cpu.done
            ? `${cpu.retired} retired · ${records.filter((r) => r.fetchStatus === "blocked").length} fetch waits`
            : null
        }
        paused={status === "paused"}
        onFocusStage={setFocused}
      />
      <div className="inspection">
        <ProgramList program={program} activePc={active?.pc} />
        <Registers
          program={program}
          values={record?.registers ?? cpu.registers}
          written={record?.write?.rd}
        />
      </div>
    </>
  );
}

export function App() {
  const { controller, snapshot } = usePlayback();

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== " " && event.key !== "ArrowRight") return;
    const target = event.target as HTMLElement;
    if (target !== event.currentTarget && !target.matches(".station")) return;
    event.preventDefault();
    // A step can empty the focused slot, and Replay replaces the whole run.
    event.currentTarget.focus({ preventScroll: true });
    if (event.key === " ") {
      if (event.repeat) return;
      if (snapshot.status === "playing") controller.pause();
      else controller.play();
    } else {
      controller.step();
    }
  }

  return (
    <main
      className="simulator"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-keyshortcuts="Space ArrowRight"
    >
      <PlaybackControls controller={controller} snapshot={snapshot} />
      <RunView key={snapshot.runId} snapshot={snapshot} />
      <Timeline records={snapshot.records} />
    </main>
  );
}
