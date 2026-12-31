import { branchDemo, countdown } from "../examples/programs";
import { speeds, type PlaybackController, type PlaybackSnapshot } from "../playback/controller";
import { isAdaptive, type PredictionPolicy } from "../predictors/predictor";
import type { PredictionView } from "./cycleView";
import { accuracy, counterLabel, direction, policyLabels } from "./predictorView";

const programs = [
  { label: "Countdown", program: countdown },
  { label: "Branch demo", program: branchDemo },
];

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
      {label}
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

export function PlaybackControls({ controller, snapshot, prediction }: Props) {
  const { cpu, program, speed, status } = snapshot;
  const playing = status === "playing";
  const action = playing ? "Pause" : cpu.done ? "Replay" : "Play";
  const result = prediction?.current;
  const announcement = result
    ? [`${result.title} at ${result.pc}`, result.discarded, result.action, result.cost]
    : [prediction?.title];
  const record = snapshot.records.at(-1);
  const change = record?.resolution?.training;
  if (change && isAdaptive(cpu.policy)) {
    const before = counterLabel(cpu.policy, change.before).name;
    const after = counterLabel(cpu.policy, change.after).name;
    announcement.push(`Counter trained from ${before} to ${after}`);
  } else if (!prediction && record?.branch) {
    announcement.push(`Branch ${direction(record.branch.taken)}`);
  }
  if (cpu.done) {
    const { resolved, misses } = cpu.stats;
    announcement.push(`${resolved} ${resolved === 1 ? "branch" : "branches"} resolved`);
    if (prediction) {
      announcement.push(
        `${misses} ${misses === 1 ? "miss" : "misses"}`,
        accuracy(cpu.stats).description,
      );
    } else {
      announcement.push(`${cpu.stats.fetchWaits} fetch waits`);
    }
  }

  return (
    <header>
      <div className="heading">
        <h1>Pipeline</h1>
        <div className="pickers">
          <Picker
            label="Program"
            options={programs}
            selected={programs.findIndex((item) => item.program === program)}
            onSelect={(index) => controller.load(programs[index]!.program)}
          />
          <Picker
            label="Prediction"
            options={policies}
            selected={policies.findIndex((item) => item.value === cpu.policy)}
            onSelect={(index) => controller.setPolicy(policies[index]!.value)}
          />
        </div>
        <div className="readout">
          {!prediction && <span>Cycle {cpu.cycle}</span>}
          <span>{statusLabels[status]}</span>
        </div>
        <span className="sr-only" role="status">
          {playing
            ? "Playing"
            : [`${statusLabels[status]}, cycle ${cpu.cycle}`, ...announcement]
                .filter(Boolean)
                .join(". ")}
        </span>
      </div>
      <div className="toolbar">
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
        </div>
        <div className="speed" role="group" aria-label="Playback speed">
          Speed
          <div className="speed-options">
            {speeds.map((value) => (
              <button
                key={value}
                aria-pressed={speed === value}
                onClick={() => controller.setSpeed(value)}
              >
                {value}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
