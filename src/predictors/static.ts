export type PredictionPolicy = "wait" | "always-taken" | "always-not-taken";

/** A null direction holds fetch until the branch resolves in EX. */
export function predictDirection(policy: PredictionPolicy): boolean | null {
  if (policy === "wait") return null;
  return policy === "always-taken";
}
