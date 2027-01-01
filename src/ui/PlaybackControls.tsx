import { branchDemo, countdown, longLoop } from "../examples/programs";
import { speeds, type PlaybackController, type PlaybackSnapshot } from "../playback/controller";
import { isAdaptive, type PredictionPolicy } from "../predictors/predictor";
import type { PredictionView } from "./cycleView";
import { counterLabel, direction, policyLabels } from "./predictorView";

const programs = [
  { label: "Countdown", program: countdown },
  { label: "Branch demo", program: branchDemo },
  { label: "Long loop (64)", program: longLoop },
];

const speedOptions = speeds.map((value) => ({ label: value + "×" }));

const policies = (Object.keys(policyLabels) as PredictionPolicy[]).map((value) => ({
  value,
  label: policyLabels[value],
}));

const statusLabels = {
  ready: "Ready",
  playing: "Playing",
  paused: "Paused",
  complete: "Complete",
};

type Props = {
  controller: PlaybackController;
  snapshot: PlaybackSnapshot;
  prediction: PredictionView | null;
  inspected: number | null;
};

function Picker({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: readonly { label: string }[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  return (
    <label className="picker">
      <span className="sr-only">{label}</span>
      <select value={selected} onChange={(event) => onSelect(event.currentTarget.selectedIndex)}>
        {options.map((option, index) => (
          <option value={index} key={option.label}>
            {option.label}
          </option>
        ))}
      </select>
      <svg aria-hidden="true" viewBox="0 0 16 16">
        <path d="m3 6 5 5 5-5" />
      </svg>
    </label>
  );
}

type SelectionProps = Pick<Props, "controller" | "snapshot">;

export function ProgramPicker({ controller, snapshot }: SelectionProps) {
  return (
    <Picker
      label="Program"
      options={programs}
      selected={programs.findIndex((item) => item.program === snapshot.program)}
      onSelect={(index) => controller.load(programs[index]!.program)}
    />
  );
}

export function PolicyPicker({ controller, snapshot }: SelectionProps) {
  return (
    <Picker
      label="Prediction"
      options={policies}
      selected={policies.findIndex((item) => item.value === snapshot.cpu.policy)}
      onSelect={(index) => controller.setPolicy(policies[index]!.value)}
    />
  );
}

export function PlaybackControls({ controller, snapshot, prediction, inspected }: Props) {
  const { cpu, speed, status } = snapshot;
  const playing = status === "playing";
  const action = playing ? "Pause" : cpu.done ? "Replay" : "Play";
  const result = prediction?.current;
  const announcement = result
    ? [`${result.title} at ${result.pc}`, result.discarded, result.action, result.cost]
    : [prediction?.title];
  const record = snapshot.records.at((inspected ?? cpu.cycle) - 1);
  const context =
    inspected === null
      ? `${statusLabels[status]}, cycle ${cpu.cycle}`
      : `Inspecting cycle ${inspected}, live cycle ${cpu.cycle}`;
  const change = record?.resolution?.training;
  if (change && isAdaptive(cpu.policy)) {
    const before = counterLabel(cpu.policy, change.before).name;
    const after = counterLabel(cpu.policy, change.after).name;
    announcement.push(`Counter trained from ${before} to ${after}`);
  } else if (!prediction && record?.branch) {
    announcement.push(`Branch ${direction(record.branch.taken)}`);
  }

  return (
    <header className="playback">
      <h1>
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="5" cy="5" r="2.7" />
          <circle cx="5" cy="19" r="2.7" />
          <circle cx="19" cy="5" r="2.7" />
          <path d="M5 8v8m0 0c0-7 14 0 14-8" />
        </svg>
        Branch Simulator
      </h1>
      <div className="readout">
        <span>{statusLabels[status]}</span>
        <strong>Cycle {cpu.cycle}</strong>
      </div>
      <span className="sr-only" role="status">
        {playing ? "Playing" : [context, ...announcement].filter(Boolean).join(". ")}
      </span>
      <div className="transport">
        <button className="primary" onClick={playing ? controller.pause : controller.play}>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path
              fill="currentColor"
              stroke="none"
              d={playing ? "M2 2h4v12H2z M10 2h4v12h-4z" : "M3 1 14 8 3 15z"}
            />
          </svg>
          {action}
        </button>
        <button onClick={controller.step} disabled={cpu.done}>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="M2 2 11 8 2 14Z M14 2v12" />
          </svg>
          Step
        </button>
        <button onClick={controller.reset}>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="M14 6a6.2 6.2 0 1 0 0 4M14 2v4h-4" />
          </svg>
          Reset
        </button>
        <Picker
          label="Playback speed"
          options={speedOptions}
          selected={speeds.indexOf(speed)}
          onSelect={(index) => controller.setSpeed(speeds[index]!)}
        />
      </div>
    </header>
  );
}
