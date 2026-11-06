export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg border border-line bg-surface-2"
      style={{ width: size, height: size }}
      aria-hidden
    >
      <svg viewBox="0 0 32 32" width={size * 0.7} height={size * 0.7}>
        <path
          d="M16 25c0-6 0-9 0-11m0 3c-4.5 0-7-2.5-7-7 4.5 0 7 2.5 7 7Zm0 0c4.5 0 7-2.5 7-7-4.5 0-7 2.5-7 7Z"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
