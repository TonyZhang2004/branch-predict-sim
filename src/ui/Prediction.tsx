import type { Speculation } from "../core/state";
import type { PredictionView } from "./cycleView";

export function Mark({ correct }: { correct: boolean }) {
  return (
    <svg className="mark" aria-hidden="true" viewBox="0 0 16 16">
      <path d={correct ? "M2 9 6 13 14 3" : "M3 3 13 13 M3 13 13 3"} />
    </svg>
  );
}

export function SlotMarker({ state }: { state: NonNullable<Speculation> }) {
  if (state === "pending") return <span>Pending</span>;
  const keep = state === "keep";
  return (
    <span className="marked">
      <Mark correct={keep} />
      {keep ? "Keep" : "Flushed"}
    </span>
  );
}

export function PredictionHeading({ view, cycle }: { view: PredictionView; cycle: number }) {
  const { title, current } = view;
  return (
    <div className="prediction-heading">
      <strong className="marked" data-correct={current?.correct}>
        {current && <Mark correct={current.correct} />}
        {title}
      </strong>
      <strong>Cycle {cycle}</strong>
    </div>
  );
}

export function PredictionCaption({ view }: { view: PredictionView }) {
  const { current, last, detail } = view;
  if (!last) return <p className="prediction-caption">{detail}</p>;
  return (
    <div className="prediction-caption" data-history={!current || undefined}>
      <p className="paths">
        <span>
          Predicted {last.predicted.address} <small>({last.predicted.direction})</small>
        </span>
        <span>
          Actual {last.actual.address} <small>({last.actual.direction})</small>
        </span>
        <span>{last.cost}</span>
      </p>
      <p className="consequence">
        {current ? (
          <span>Branch {last.pc}</span>
        ) : (
          <span>
            <strong data-correct={last.correct}>{last.title}</strong> at {last.pc}, cycle{" "}
            {last.cycle}
          </span>
        )}
        {last.discarded && <span>{last.discarded}</span>}
        {current && <span>{last.action}</span>}
      </p>
    </div>
  );
}
