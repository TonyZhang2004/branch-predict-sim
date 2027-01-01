export function Mark({ correct }: { correct: boolean }) {
  return (
    <svg className="mark" aria-hidden="true" viewBox="0 0 16 16">
      <path d={correct ? "M2 9 6 13 14 3" : "M3 3 13 13 M3 13 13 3"} />
    </svg>
  );
}
