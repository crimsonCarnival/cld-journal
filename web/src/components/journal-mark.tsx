/** Open pages under a crescent moon (same drawing as mobile). */
export function JournalMark({ width = 112 }: { width?: number }) {
  return (
    <svg width={width} height={width * 0.72} viewBox="0 0 112 81" aria-hidden>
      <circle cx="56" cy="42" r="36" className="fill-glow-violet" opacity={0.5} />
      <g className="fill-accent">
        <path d="M62 9a14 14 0 1 0 9 21A15 15 0 0 1 62 9Z" />
        <path d="m34 17 1.6 6.4L42 25l-6.4 1.6L34 33l-1.6-6.4L26 25l6.4-1.6ZM80 10l1 5 5 1-5 1-1 5-1-5-5-1 5-1Z" />
        <circle cx="75" cy="37" r="1.7" />
        <circle cx="43" cy="12" r="1.4" />
      </g>
      <g className="stroke-accent" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
        <path
          className="fill-glow-blue"
          d="M9 45q28-4 47 11 19-15 47-11v26q-28-5-47 5-19-10-47-5Z"
        />
        <path
          className="fill-surface"
          d="M16 38q26 0 40 16 14-16 40-16v26q-25 0-40 11-15-11-40-11Z"
        />
        <path
          fill="none"
          d="M56 54v20M24 47q14 1 24 9m-24-2q14 1 24 8m40-15q-14 1-24 9m24-2q-14 1-24 8"
        />
      </g>
    </svg>
  );
}
