import styles from './HolidayWinterTown.module.css';

export default function HolidayWinterTown() {
  return <div className={styles.town} aria-hidden="true">
    <svg className={styles.panorama} viewBox="0 0 6200 800" width="6200" height="800" preserveAspectRatio="xMidYMax meet" focusable="false">
      <defs>
        <linearGradient id="winter-ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#f2f7fb" /></linearGradient>
        <linearGradient id="winter-forest-edge"><stop offset="0" stopColor="#000" /><stop offset=".12" stopColor="#fff" /><stop offset=".9" stopColor="#fff" /><stop offset="1" stopColor="#000" /></linearGradient>
        <mask id="winter-forest-mask" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#winter-forest-edge)" /></mask>
      </defs>
      <path d="M0 587Q600 565 1180 645T2380 650T3580 640T4780 640T6200 584V800H0Z" fill="url(#winter-ground)" />
      <path d="M1470 800Q1900 665 2450 747T3450 734Q4000 635 4680 777" fill="none" stroke="#e9f0f5" strokeWidth="33" opacity=".7" />
      <image href="/images/winter-town-20261218.png" x="-60" y="60" width="2700" height="740" preserveAspectRatio="xMinYMax meet" />
      <image href="/images/winter-street-unique-20261218.png" x="1950" y="320" width="2750" height="450" preserveAspectRatio="xMidYMax meet" />
      <image href="/images/winter-grove-reference-20261218.png" x="4030" y="150" width="2170" height="650" preserveAspectRatio="xMidYMax meet" mask="url(#winter-forest-mask)" />
      <path d="M0 784Q850 758 1550 784T3100 784T4650 784T6200 784V800H0Z" fill="#fff" />
      {Array.from({ length: 15 }, (_, i) => <g key={i} transform={`translate(${2070 + i * 113} ${756 - Math.sin(i * .55) * 15}) rotate(-9)`} fill="#cedce6" opacity=".44"><ellipse cx="0" cy="0" rx="8" ry="3" /><ellipse cx="24" cy="11" rx="8" ry="3" /></g>)}
    </svg>
  </div>;
}
