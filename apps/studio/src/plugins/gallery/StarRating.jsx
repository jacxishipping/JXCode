export default function StarRating({ value = 4.5, max = 5, size = 22, color = "#FF9F0A", showNumber = true }) {
  const v = Math.max(0, Math.min(max, Number(value) || 0));
  return (
    <span role="img" aria-label={`${v} out of ${max} stars`} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
      {Array.from({ length: max }, (_, i) => {
        const fill = Math.max(0, Math.min(1, v - i));
        return (
          <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
            <defs><linearGradient id={`sr-${i}-${Math.round(fill * 100)}`}><stop offset={`${fill * 100}%`} stopColor={color} /><stop offset={`${fill * 100}%`} stopColor={color} stopOpacity="0.22" /></linearGradient></defs>
            <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.5 1.3 6.6L12 17.2 6.1 20.5l1.3-6.6L2.5 9.4l6.6-.8z" fill={`url(#sr-${i}-${Math.round(fill * 100)})`} />
          </svg>
        );
      })}
      {showNumber && <span style={{ marginLeft: 6, fontWeight: 700 }}>{v.toFixed(1)}</span>}
    </span>
  );
}
