/** ScoutIssues mark: a red-pen loop circling a carbon dot. */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path
        d="M30 7.5C19.5 4.8 7 9.6 6.6 22.4 6.2 34 16.4 42.2 27.3 41c10.3-1.1 16.4-9.6 14.3-18.6C40 15.6 33.8 10.8 25 10.3"
        fill="none"
        stroke="#E63926"
        stroke-width="4.5"
        stroke-linecap="round"
      />
      <circle cx="24" cy="25" r="5.5" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span class="si-wordmark" style={{ fontSize: `${size}px` }}>
      <LogoMark size={size * 1.35} />
      <span>
        Scout<b>Issues</b>
      </span>
    </span>
  );
}
