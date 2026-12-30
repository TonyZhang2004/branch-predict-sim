import { branchDemo, countdown } from "../examples/programs";
import { speeds, type PlaybackController, type PlaybackSnapshot } from "../playback/controller";

const programs = [
  { label: "Countdown", program: countdown },
  { label: "Branch demo", program: branchDemo },
];

const statusLabels = {
  ready: "Ready",
  playing: "Playing",
  paused: "Paused",
  complete: "Complete",
};

type Props = { controller: PlaybackController; snapshot: PlaybackSnapshot };

export function PlaybackControls({ controller, snapshot }: Props) {
  const { cpu, program, speed, status } = snapshot;
  const playing = status === "playing";
  const action = playing ? "Pause" : cpu.done ? "Replay" : "Play";

  return (
    <header>
      <div className="heading">
        <h1>Pipeline</h1>
        <div className="program-picker">
          <select
            aria-label="Program"
            value={programs.findIndex((item) => item.program === program)}
            onChange={(event) =>
              controller.load(programs[event.currentTarget.selectedIndex]!.program)
            }
          >
            {programs.map(({ label }, index) => (
              <option value={index} key={label}>
                {label}
              </option>
            ))}
          </select>
          <svg aria-hidden="true" viewBox="0 0 16 16">
            <path d="m3 6 5 5 5-5" />
          </svg>
        </div>
        <div className="readout">
          <span>Cycle {cpu.cycle}</span>
          <span>{statusLabels[status]}</span>
        </div>
        <span className="sr-only" role="status">
          {playing ? "Playing" : `${statusLabels[status]}, cycle ${cpu.cycle}`}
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
