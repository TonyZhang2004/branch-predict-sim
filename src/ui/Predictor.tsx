import { useState } from "react";
import type { BranchStats } from "../core/statistics";
import {
  isAdaptive,
  type AdaptivePolicy,
  type Counter,
  type PredictionPolicy,
} from "../predictors/predictor";
import { formatAddress } from "./cycleView";
import { Mark } from "./Prediction";
import {
  counterLabel,
  direction,
  policyLabels,
  type BranchVisit,
  type PredictorView,
} from "./predictorView";

function Arrow() {
  return (
    <>
      <svg viewBox="0 0 20 16" aria-hidden="true" className="state-arrow">
        <path d="M1 8h17 M12 2l6 6-6 6" />
      </svg>
      <span className="sr-only"> to </span>
    </>
  );
}

function CounterScale({ policy, value }: { policy: AdaptivePolicy; value: Counter }) {
  const states = policy === "two-bit" ? ([0, 1, 2, 3] as const) : ([0, 1] as const);
  return (
    <div className="counter-scale">
      <span>State</span>
      <ol aria-label="Counter states">
        {states.map((state) => {
          const { bits, name } = counterLabel(policy, state);
          return (
            <li key={state} aria-current={state === value ? "true" : undefined} title={name}>
              {bits}
              <span className="sr-only"> {name}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function StateLabel({ policy, value }: { policy: AdaptivePolicy; value: Counter }) {
  const { bits, name } = counterLabel(policy, value);
  return (
    <span className="state-label">
      <strong>{bits}</strong> <span>{name}</span>
    </span>
  );
}

function Decision({ view }: { view: PredictorView }) {
  const { adaptive, value, slot, last } = view;
  const lookup = slot?.prediction;
  const change = last?.resolution?.training;

  return (
    <>
      {adaptive && value !== null && !lookup && (
        <div className="initial-state">
          <span>Initial state</span>
          <StateLabel policy={adaptive} value={value} />
        </div>
      )}
      {slot && lookup && (
        <div className="decision lookup">
          <span>IF cycle {lookup.cycle}</span>
          <strong>{formatAddress(slot.pc)}</strong>
          <div className="decision-values">
            {adaptive && lookup.counter !== null && (
              <>
                <StateLabel policy={adaptive} value={lookup.counter} />
                <Arrow />
              </>
            )}
            <span>Predicted {direction(lookup.taken)}</span>
          </div>
        </div>
      )}
      {adaptive && last && change && (
        <div className="decision training">
          <span>EX cycle {last.cycle}</span>
          <strong>{formatAddress(last.slot.pc)}</strong>
          <div className="decision-values">
            <StateLabel policy={adaptive} value={change.before} />
            <Arrow />
            <StateLabel policy={adaptive} value={change.after} />
          </div>
        </div>
      )}
    </>
  );
}

export function Predictor({
  policy,
  view,
  stats,
}: {
  policy: PredictionPolicy;
  view: PredictorView;
  stats: BranchStats;
}) {
  const waiting = policy === "wait";
  return (
    <section aria-label="Predictor" className="predictor">
      <div className="predictor-heading">
        <h2>
          Predictor <span>{policyLabels[policy]}</span>
        </h2>
        {view.adaptive && view.value !== null && (
          <CounterScale policy={view.adaptive} value={view.value} />
        )}
      </div>
      <Decision view={view} />
      <p className="predictor-detail">{view.detail}</p>
      <dl className="branch-stats" aria-label="Run statistics">
        <div data-stat="resolved">
          <dt>Resolved</dt>
          <dd>{stats.resolved}</dd>
        </div>
        <div data-stat="misses">
          <dt>Misses</dt>
          <dd>{waiting ? "—" : stats.misses}</dd>
        </div>
        <div data-stat="accuracy">
          <dt>Accuracy</dt>
          <dd aria-description={view.accuracy.description} title={view.accuracy.description}>
            {view.accuracy.percent}
          </dd>
        </div>
        {waiting ? (
          <div data-stat="fetchWaits">
            <dt>Fetch waits</dt>
            <dd>{stats.fetchWaits}</dd>
          </div>
        ) : (
          <div data-stat="lostCycles">
            <dt>Cycles lost</dt>
            <dd>{stats.lostCycles}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

type HistoryProps = { policy: PredictionPolicy; visits: readonly BranchVisit[] };

function HistoryTable({ policy, visits }: HistoryProps) {
  const adaptive = isAdaptive(policy);
  return (
    <div className="table-scroll" role="region" aria-label="Resolved branches" tabIndex={0}>
      <table aria-label="Branch history">
        <thead>
          <tr>
            <th scope="col">Branch</th>
            <th scope="col">IF cycle</th>
            <th scope="col">EX cycle</th>
            {adaptive && <th scope="col">Lookup</th>}
            <th scope="col">Forecast</th>
            <th scope="col">Actual</th>
            {adaptive && <th scope="col">Training</th>}
            <th scope="col">{policy === "wait" ? "Fetch waits" : "Cycles lost"}</th>
          </tr>
        </thead>
        <tbody>
          {visits.map(({ slot, fetchCycle, cycle, actual, resolution, waits }) => {
            const change = resolution?.training;
            const lookup = resolution?.prediction.counter;
            return (
              <tr key={slot.id}>
                <th scope="row">{formatAddress(slot.pc)}</th>
                <td>{fetchCycle}</td>
                <td>{cycle}</td>
                {adaptive && <td>{lookup != null && counterLabel(policy, lookup).bits}</td>}
                <td>
                  <span className="marked" data-correct={resolution?.directionCorrect}>
                    {resolution && (
                      <>
                        <Mark correct={resolution.directionCorrect} />
                        <span className="sr-only">
                          {resolution.directionCorrect ? "Correct prediction" : "Misprediction"}
                        </span>
                      </>
                    )}
                    {resolution ? direction(resolution.prediction.taken) : "Unscored"}
                  </span>
                </td>
                <td>{direction(actual.taken)}</td>
                {adaptive && (
                  <td>
                    {change && (
                      <span className="marked">
                        {counterLabel(policy, change.before).bits}
                        <Arrow />
                        {counterLabel(policy, change.after).bits}
                      </span>
                    )}
                  </td>
                )}
                <td>{resolution?.lostCycles ?? waits}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function BranchHistory({ policy, visits }: HistoryProps) {
  const [open, setOpen] = useState(false);
  return (
    <details
      className="timeline branch-history"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Branch history</summary>
      {open &&
        (visits.length > 0 ? (
          <HistoryTable policy={policy} visits={visits} />
        ) : (
          <p>Branches appear here when they resolve in EX.</p>
        ))}
    </details>
  );
}
