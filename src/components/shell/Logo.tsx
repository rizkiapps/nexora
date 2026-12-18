export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="nx-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2f63e8" />
          <stop offset="1" stopColor="#0b1a3f" />
        </linearGradient>
        <linearGradient id="nx-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0d79a" />
          <stop offset="1" stopColor="#c49a45" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#nx-g)" />
      <rect x="1" y="1" width="46" height="22" rx="12" fill="white" opacity="0.16" />
      <path d="M13 34V14l22 20V14" fill="none" stroke="url(#nx-gold)" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-[family-name:var(--font-display)] text-[19px] font-bold tracking-[0.18em] text-fg">NEXORA</span>
    </span>
  );
}
