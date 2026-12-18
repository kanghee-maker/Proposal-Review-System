import type { CSSProperties } from 'react';
import styles from './HolidayLightCurtain.module.css';

const lengths = [28, 15, 34, 22, 31, 18, 36, 24];
const twinklingBulbs = [3, 10, 17, 24, 32, 40];
const twinklingStars = [1, 7, 12];
function PineCorner({ mirrored = false }: { mirrored?: boolean }) {
  return <svg className={`${styles.pine} ${mirrored ? styles.pineRight : styles.pineLeft}`} viewBox="0 0 220 40" fill="none" focusable="false">
    <path d="M-4 4C44 9 108 10 218 2" stroke="#977744" strokeWidth="2" />
    {Array.from({ length: 11 }, (_, i) => <g key={i} transform={`translate(${i * 20} ${4 + Math.sin(i * .65) * 3}) rotate(${-9 + i * 2})`}>
      <path d="M0 0Q-11 2-18 15Q-3 13 6 2" fill={i % 2 ? '#2f6547' : '#194a36'} />
      <path d="M3 1Q5 10 17 17Q17 7 10 1" fill="#376d4d" />
      <path d="M0 0Q-5-8-17-10Q-10 1 0 3" fill="#4f7855" />
    </g>)}
    <g transform="translate(41 11)">
      <path d="M0 0C-28-14-31 13-6 7L0 3C29 16 31-11 5-2Z" fill="#a22338" stroke="#d6af65" strokeWidth=".8" />
      <path d="M-3 4L-13 22L-4 19L1 23L4 4M4 4L16 20L17 15L25 17L10 2" fill="#a22338" stroke="#d6af65" strokeWidth=".6" />
      <ellipse cx="2" cy="2" rx="4" ry="5" fill="#d5ac60" />
    </g>
    <circle cx="123" cy="14" r="4" fill="#b82c3e" /><circle cx="132" cy="12" r="3" fill="#d24747" /><circle cx="128" cy="20" r="3" fill="#8d2034" />
  </svg>;
}

export default function HolidayLightCurtain() {
  return <div className={styles.anchor} aria-hidden="true">
    <div className={styles.canopy}>
      <svg className={styles.wire} viewBox="0 0 1440 18" preserveAspectRatio="none" fill="none" focusable="false"><path d="M0 2Q180 16 360 2T720 2T1080 2T1440 2" stroke="#c4a262" strokeWidth="1.1" /></svg>
      <PineCorner /><PineCorner mirrored />
      {Array.from({ length: 44 }, (_, i) => <span key={i} className={styles.drop} style={{ left: `${(i + .5) / 44 * 100}%`, '--drop-length': `${lengths[i % lengths.length]}px`, '--delay': `${-twinklingBulbs.indexOf(i) * 14 / twinklingBulbs.length}s` } as CSSProperties}>
        <span className={styles.socket} />
        <span className={`${styles.bulb} ${twinklingBulbs.includes(i) ? styles.bulbTwinkle : ''}`}><span className={styles.glint} /></span>
      </span>)}
      {Array.from({ length: 15 }, (_, i) => <span key={i} className={`${styles.star} ${twinklingStars.includes(i) ? styles.starTwinkle : ''}`} style={{ left: `${3 + i * 6.7}%`, top: `${13 + i % 3 * 7}px`, '--delay': `${-twinklingStars.indexOf(i) * 6 - 2}s` } as CSSProperties}>✦</span>)}
    </div>
  </div>;
}
