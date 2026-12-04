/** JXCode's flat monogram. Original artwork remains in the upstream assets. */
export function JXCodeMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="jxcode-mark">
      <rect width="40" height="40" rx="8" fill="#18222F" />
      <g fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 12h8v12a4 4 0 0 1-8 0" stroke="#F7F9FC" />
        <path d="m24 14 8 12m0-12-8 12" stroke="#78A9FF" />
      </g>
    </svg>
  );
}
