import type { CycleRecord } from "../core/state";
import { formatAddress, forwardingPaths, type PredictionView } from "./cycleView";
import { Mark } from "./Prediction";
import { CounterScale } from "./Predictor";
import { counterLabel, direction, type PredictorView } from "./predictorView";

type Props = {
  record: CycleRecord | undefined;
  prediction: PredictionView | null;
  predictor: PredictorView;
  exitPc: number;
  done: boolean;
};

function BranchResult({ result }: { result: NonNullable<PredictionView["last"]> }) {
  return (
    <div className="verdict" data-correct={result.correct}>
      <strong className="marked">
        <Mark correct={result.correct} />
        {result.title}
      </strong>
      <span>
        {result.pc} · EX {result.cycle}
      </span>
      <span>
        Predicted {result.predicted.address} → Actual {result.actual.address}
      </span>
      <strong>
        {result.discarded && result.discarded + " · "}
        {result.cost}
      </strong>
    </div>
  );
}

export function CycleDetails({ record, prediction, predictor, exitPc, done }: Props) {
  const { last, adaptive, value, slot } = predictor;
  const ex = record?.stages.EX;
  const forecast = slot?.prediction;
  const counter = last?.resolution?.training;
  const state = adaptive && value !== null ? counterLabel(adaptive, value) : null;
  const next = record?.nextPc;
  const forwarding = record ? forwardingPaths(record) : [];
  return (
    <section className="cycle-details" aria-label="Cycle details">
      <div className="cycle-info">
        <strong>{record ? "Cycle " + record.cycle : "Ready"}</strong>
        {ex && record && (
          <span>
            EX · {formatAddress(ex.pc)} {ex.instruction.op} · fetched in {record.cycle - 2}
          </span>
        )}
        <span>
          {done
            ? "Run complete"
            : next === null
              ? "Fetch blocked"
              : next === exitPc
                ? "Draining pipeline"
                : "Next fetch " + formatAddress(next ?? 0)}
        </span>
      </div>
      {prediction?.last && <BranchResult result={prediction.last} />}
      {!prediction && last && (
        <div className="wait-result">
          <strong>Branch {formatAddress(last.slot.pc)}</strong>
          <span>
            EX {last.cycle} · {direction(last.actual.taken)}
          </span>
          <span>Actual {formatAddress(last.actual.nextPc)}</span>
          <span>{last.waits} fetch waits</span>
        </div>
      )}
      {forecast && (
        <div className="training-summary">
          <span>
            IF {forecast.cycle}
            {adaptive && forecast.counter !== null && (
              <>
                {" "}
                read <b>{counterLabel(adaptive, forecast.counter).bits}</b>
              </>
            )}{" "}
            · predicted {direction(forecast.taken)}
          </span>
          {last && (
            <span>
              EX {last.cycle} · {direction(last.actual.taken)}
            </span>
          )}
          {counter && adaptive && (
            <span>
              Counter{" "}
              <b>
                {counterLabel(adaptive, counter.before).bits} →{" "}
                {counterLabel(adaptive, counter.after).bits}
              </b>
            </span>
          )}
        </div>
      )}
      {state && adaptive && value !== null && (
        <div className="state-summary">
          <CounterScale policy={adaptive} value={value} />
          <strong>{state.name}</strong>
          {slot && <span>{formatAddress(slot.pc)}</span>}
        </div>
      )}
      {(!forecast || !adaptive || forecast.cycle !== last?.fetchCycle) && (
        <p className="rule">{predictor.detail}</p>
      )}
      {forwarding.map((path) => (
        <p key={path.source} className="forward">
          <strong>{path.source} → EX</strong> · forward x{path.register} = {path.value}
        </p>
      ))}
    </section>
  );
}
