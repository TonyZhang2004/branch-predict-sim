export type StaticPolicy = "wait" | "always-taken" | "always-not-taken" | "btfnt";

/** A null direction holds fetch until the branch resolves in EX. */
export function predictDirection(policy: StaticPolicy, pc: number, target: number): boolean | null {
  switch (policy) {
    case "wait":
      return null;
    case "always-taken":
      return true;
    case "always-not-taken":
      return false;
    case "btfnt":
      return target < pc;
  }
}
