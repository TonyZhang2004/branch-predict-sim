import { useLayoutEffect, useRef } from "react";
import type { CycleRecord, Slot, Speculation } from "../core/state";
import { PredictionCaption, PredictionHeading, SlotMarker } from "./Prediction";
import {
  formatAddress,
  forwardingPaths,
  stageNames,
  stageOrder,
  type ForwardingPath,
  type PredictionView,
  type Stage,
} from "./cycleView";

type Props = {
  record: CycleRecord | undefined;
  prediction: PredictionView | null;
  exitPc: number;
  summary: string | null;
  paused: boolean;
  onFocusStage: (stage: Stage | null) => void;
};

function Forwarding({ paths }: { paths: readonly ForwardingPath[] }) {
  // In the 760-unit layout the centers of EX, MEM and WB are 380, 536 and 692.
  const both = paths.length === 2;
  return (
    <svg
      className="forwarding"
      viewBox={both ? "0 0 760 88" : "0 0 760 60"}
      role="img"
      aria-hidden={!paths.length}
      aria-label={paths
        .map((p) => `${p.source} forwards x${p.register} = ${p.value} to EX`)
        .join(", ")}
    >
      {paths.map(({ source, register, value }) => {
        const mem = source === "MEM";
        const from = mem ? 536 : 692;
        const to = both ? (mem ? 392 : 368) : 380;
        const depth = both ? (mem ? 20 : 60) : 31;
        return (
          <g key={source}>
            <path d={`M${from} 0 V${depth} H${to} V10`} />
            <polygon points={`${to},0 ${to - 6},11 ${to + 6},11`} />
            <text x={(from + to) / 2} y={depth + 19} textAnchor="middle">
              Forward x{register} = {value}
            </text>
            <text className="forward-left" x={to - 18} y={depth + 5} textAnchor="end">
              {source} forwards x{register} = {value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

function slotDetail(stage: Stage, record: CycleRecord, paths: readonly ForwardingPath[]) {
  if (stage === "EX" && record.branch) return record.branch.taken ? "Taken" : "Not taken";
  if (stage === "WB" && record.write) return `x${record.write.rd} = ${record.write.value}`;
  const path = paths.find((p) => p.source === stage);
  return path && `x${path.register} = ${path.value}`;
}

function Instruction({
  slot,
  detail,
  speculation,
}: {
  slot: Slot;
  detail: string | undefined;
  speculation: Speculation;
}) {
  return (
    <div className="slot instruction" data-speculation={speculation ?? undefined}>
      <strong>
        {formatAddress(slot.pc)} {slot.instruction.op}
      </strong>
      {speculation ? <SlotMarker state={speculation} /> : detail && <span>{detail}</span>}
    </div>
  );
}

function Caption({ record, exitPc, summary }: Pick<Props, "record" | "exitPc" | "summary">) {
  if (summary) return summary;
  if (!record) return <>Next fetch {formatAddress(0)}</>;
  if (record.nextPc === null) {
    return record.fetchStatus === "blocked"
      ? "Fetch blocked while the branch resolves"
      : "Branch fetched";
  }
  const end = record.nextPc === exitPc;
  return (
    <>
      {record.branch && (
        <>
          {record.branch.taken ? "Branch taken" : "Branch not taken"}
          <svg viewBox="0 0 20 16" aria-hidden="true">
            <path d="M1 8h17 M12 2l6 6-6 6" />
          </svg>
        </>
      )}
      <span>{end ? "Draining pipeline" : `Next fetch ${formatAddress(record.nextPc)}`}</span>
    </>
  );
}

export function Pipeline(props: Props) {
  const { record, prediction, paused, onFocusStage } = props;
  const paths = record ? forwardingPaths(record) : [];
  const track = useRef<HTMLDivElement>(null);
  const firstActive = record?.resolution
    ? "IF"
    : (stageOrder.find((stage) => record?.stages[stage]) ?? "IF");

  // On phones, follow the leading occupied slot as the pipeline fills and drains.
  // Scroll just this region, leaving the controls and caption in place.
  useLayoutEffect(() => {
    const row = track.current;
    const viewport = row?.parentElement;
    const leading = row?.querySelector<HTMLElement>(`[data-stage="${firstActive}"]`);
    if (!viewport || !leading) return;
    function align(view: HTMLElement, stage: HTMLElement) {
      if (!view.contains(document.activeElement)) view.scrollLeft = stage.offsetLeft;
    }
    const observer = new ResizeObserver(() => align(viewport, leading));
    observer.observe(viewport);
    align(viewport, leading);
    return () => observer.disconnect();
  }, [firstActive, record?.resolution]);

  // Pausing mid-transition leaves a fully readable, settled frame.
  useLayoutEffect(() => {
    if (paused) {
      track.current?.getAnimations({ subtree: true }).forEach((animation) => animation.finish());
    }
  }, [paused, record]);

  return (
    <section className="pipeline" aria-label="Pipeline">
      {prediction && <PredictionHeading view={prediction} cycle={record?.cycle ?? 0} />}
      <div className="pipeline-scroll" role="region" aria-label="Pipeline stages" tabIndex={0}>
        <div className="track" ref={track} data-leading={firstActive}>
          <div className="stages">
            {stageOrder.map((stage) => {
              const slot = record?.stages[stage];
              const status = stage === "IF" && record?.fetchStatus;
              return (
                <div
                  key={stage}
                  data-stage={stage}
                  className="station"
                  tabIndex={slot ? 0 : undefined}
                  onFocus={() => onFocusStage(stage)}
                  onBlur={() => onFocusStage(null)}
                >
                  <h2>{stage}</h2>
                  <span>{stageNames[stage]}</span>
                  {slot && record ? (
                    <Instruction
                      key={slot.id}
                      slot={slot}
                      detail={slotDetail(stage, record, paths)}
                      speculation={
                        stage === "IF" || stage === "ID" ? record.speculation[stage] : null
                      }
                    />
                  ) : status === "blocked" ? (
                    <div className="slot blocked">Blocked</div>
                  ) : status === "end" ? (
                    <div className="slot end">End</div>
                  ) : (
                    <div className="slot empty">
                      <span className="sr-only">Empty</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {(!prediction || paths.length > 0) && <Forwarding paths={paths} />}
        </div>
      </div>
      {prediction ? (
        <PredictionCaption view={prediction} />
      ) : (
        <p className="caption">
          <Caption {...props} />
        </p>
      )}
    </section>
  );
}
