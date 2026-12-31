import { useState, type KeyboardEvent } from "react";
import { WORD_BYTES } from "../core/instruction";
import { branchDemo } from "../examples/programs";
import type { PlaybackSnapshot } from "../playback/controller";
import { predictionView, type PredictionView, type Stage } from "./cycleView";
import { Pipeline } from "./Pipeline";
import { PlaybackControls } from "./PlaybackControls";
import { BranchHistory, Predictor } from "./Predictor";
import { predictorView, type PredictorView } from "./predictorView";
import { ProgramList } from "./ProgramList";
import { Registers } from "./Registers";
import { RecoveryTrace } from "./RecoveryTrace";
import { Timeline } from "./Timeline";
import { usePlayback } from "./usePlayback";

function RunView({
  snapshot,
  prediction,
  predictor,
  exitPc,
}: {
  snapshot: PlaybackSnapshot;
  prediction: PredictionView | null;
  predictor: PredictorView;
  exitPc: number;
}) {
  const { cpu, records, program, status } = snapshot;
  const [focused, setFocused] = useState<Stage | null>(null);
  const record = records.at(-1);
  const active = record?.stages[focused ?? "EX"] ?? record?.stages.EX;

  return (
    <>
      <Pipeline
        record={record}
        exitPc={exitPc}
        prediction={prediction}
        summary={
          cpu.done && !prediction
            ? `${cpu.retired} retired · ${cpu.stats.fetchWaits} fetch waits`
            : null
        }
        paused={status === "paused"}
        onFocusStage={setFocused}
      />
      <Predictor policy={cpu.policy} view={predictor} stats={cpu.stats} />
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
  const exitPc = snapshot.program.instructions.length * WORD_BYTES;
  const predictor = predictorView(snapshot.cpu, snapshot.records);
  const prediction =
    snapshot.cpu.policy === "wait"
      ? null
      : predictionView(snapshot.records, exitPc, snapshot.cpu.done);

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
      <PlaybackControls controller={controller} snapshot={snapshot} prediction={prediction} />
      <RunView
        key={snapshot.runId}
        snapshot={snapshot}
        prediction={prediction}
        predictor={predictor}
        exitPc={exitPc}
      />
      <BranchHistory policy={snapshot.cpu.policy} visits={predictor.history} />
      <Timeline records={snapshot.records} />
      {snapshot.program === branchDemo && snapshot.cpu.done && <RecoveryTrace />}
    </main>
  );
}
