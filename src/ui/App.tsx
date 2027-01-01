import { useMemo, useState, type KeyboardEvent } from "react";
import { WORD_BYTES } from "../core/instruction";
import { branchDemo } from "../examples/programs";
import { CycleDetails } from "./CycleDetails";
import { predictionView, referencedRegisters } from "./cycleView";
import { PlaybackControls, PolicyPicker } from "./PlaybackControls";
import { BranchHistory, Predictor } from "./Predictor";
import { predictorView } from "./predictorView";
import { ProgramList } from "./ProgramList";
import { Registers } from "./Registers";
import { RecoveryTrace } from "./RecoveryTrace";
import { StageMatrix } from "./StageMatrix";
import { usePlayback } from "./usePlayback";
import { Workspace } from "./Workspace";

const panels = ["Details", "Branches", "Registers", "Predictor"] as const;
type Panel = (typeof panels)[number];

export function App() {
  const { controller, snapshot } = usePlayback();
  const { cpu, records, program, runId } = snapshot;
  const [panel, setPanel] = useState<Panel>("Details");
  const [hoverPc, setHoverPc] = useState<number>();
  // A pinned view belongs to the run and live cycle at which playback paused.
  const [pin, setPin] = useState<{ run: number; live: number; cycle: number } | null>(null);
  const inspected = pin?.run === runId && pin.live === cpu.cycle ? pin.cycle : null;
  const exitPc = program.instructions.length * WORD_BYTES;
  const waiting = cpu.policy === "wait";
  const shown = useMemo(
    () => (inspected === null ? records : records.slice(0, inspected)),
    [records, inspected],
  );
  const record = shown.at(-1);
  const registers = record?.registers ?? cpu.registers;
  const done = cpu.done && inspected === null;
  const prediction = useMemo(
    () => (waiting ? null : predictionView(shown, exitPc, done)),
    [waiting, shown, exitPc, done],
  );
  const predictor = useMemo(
    () =>
      predictorView(
        {
          policy: cpu.policy,
          table: record?.table ?? cpu.table,
          stats: record?.stats ?? cpu.stats,
        },
        shown,
      ),
    [cpu, record, shown],
  );

  function inspect(cycle: number | null) {
    if (cycle !== null) controller.pause();
    setPin(cycle === null ? null : { run: runId, live: cpu.cycle, cycle });
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target !== event.currentTarget) return;
    if (event.key !== " " && event.key !== "ArrowRight") return;
    event.preventDefault();
    if (event.key === "ArrowRight") controller.step();
    else if (!event.repeat) {
      if (snapshot.status === "playing") controller.pause();
      else controller.play();
    }
  }

  return (
    <main
      className="simulator"
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-keyshortcuts="Space ArrowRight"
    >
      <PlaybackControls
        controller={controller}
        snapshot={snapshot}
        prediction={prediction}
        inspected={inspected}
      />
      <Workspace
        program={
          <ProgramList
            controller={controller}
            snapshot={snapshot}
            hoverPc={hoverPc}
            onHover={setHoverPc}
          />
        }
      >
        <div className="pane-heading">
          <h2>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <rect x="3" y="4" width="18" height="16" rx="1" />
              <path d="M3 10h18M3 15h18M10 4v16" />
            </svg>
            Stage history
          </h2>
          {inspected !== null && <span>Inspecting cycle {inspected}</span>}
        </div>
        <div className="pane-tools">
          <div className="policy">
            Predictor <PolicyPicker controller={controller} snapshot={snapshot} />
          </div>
          <dl className="regline" aria-label="Register values">
            {referencedRegisters(program).map((index) => (
              <div
                key={index}
                data-register={"x" + index}
                data-written={index === record?.write?.rd || undefined}
              >
                <dt>x{index}</dt> <dd>{registers[index]}</dd>
              </div>
            ))}
          </dl>
        </div>
        <StageMatrix
          key={runId}
          records={records}
          waiting={waiting}
          inspected={inspected}
          onInspect={inspect}
          hoverPc={hoverPc}
          onHover={setHoverPc}
        />
        <div className="panels" role="group" aria-label="Inspection panels">
          {panels.map((name) => (
            <button key={name} aria-pressed={panel === name} onClick={() => setPanel(name)}>
              {name}
            </button>
          ))}
        </div>
        {panel === "Details" && (
          <CycleDetails
            record={record}
            prediction={prediction}
            predictor={predictor}
            exitPc={exitPc}
            done={done}
          />
        )}
        {panel === "Predictor" && <Predictor policy={cpu.policy} view={predictor} />}
        {panel === "Branches" && <BranchHistory policy={cpu.policy} visits={predictor.history} />}
        {panel === "Registers" && (
          <Registers program={program} values={registers} written={record?.write?.rd} />
        )}
        {program === branchDemo && cpu.done && <RecoveryTrace />}
      </Workspace>
    </main>
  );
}
