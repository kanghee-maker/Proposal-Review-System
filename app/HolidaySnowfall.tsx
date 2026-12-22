import type { CSSProperties } from 'react';
import styles from './HolidaySnowfall.module.css';

function SnowCrystal({ variant }: { variant: number }) {
  const arms = [
    'M18 18V3M18 9L12.5 5M18 9L23.5 5',
    'M18 18V3M18 8L14 4M18 8L22 4M18 13L14 10M18 13L22 10',
    'M18 18V3M18 7L15 4M18 7L21 4M18 12L13.5 8.5M18 12L22.5 8.5',
  ];
  return <svg className={styles.crystal} viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" focusable="false">
    {Array.from({ length: 6 }, (_, arm) => <path key={arm} transform={`rotate(${arm * 60} 18 18)`} d={arms[variant % arms.length]} />)}
    {variant % 3 === 0 && <path d="M18 13L22.3 15.5V20.5L18 23L13.7 20.5V15.5Z" strokeWidth="1" />}
  </svg>;
}

export default function HolidaySnowfall() {
  return <div className={styles.snowfall} aria-hidden="true">
    {Array.from({ length: 36 }, (_, i) => <span key={i} className={styles.fall} style={{
      left: `${(i * 37.618 + 1.5) % 100}%`,
      '--size': `${[14, 20, 26, 18, 34, 22, 16, 28][i % 8]}px`,
      '--duration': `${18 + i % 7 * 1.5}s`,
      '--delay': `${-(i * 2.73 % 32)}s`,
      '--opacity': .42 + i % 4 * .07,
      '--sway': `${i % 2 ? 24 : -26}px`,
      '--sway-duration': `${3.8 + i % 5 * .65}s`,
      '--turn': `${-35 + i % 7 * 17}deg`,
    } as CSSProperties}><span className={styles.flake}><SnowCrystal variant={i} /></span></span>)}
  </div>;
}

export function HolidaySnowBank() {
  return <div className={styles.bankAnchor} aria-hidden="true">
    <svg className={styles.snowBank} viewBox="0 0 1440 24" preserveAspectRatio="none" focusable="false">
      <path d="M0 7Q40-1 83 9Q145 18 205 9Q260 1 315 11Q400 19 475 10Q535 2 600 10Q675 20 750 12Q825 3 900 10Q990 19 1080 11Q1150 3 1215 10Q1290 19 1350 9Q1395 1 1440 7V24H0Z" fill="#f8fcff" stroke="#dbe9f3" strokeWidth="1" />
      <path d="M0 17Q90 10 180 17T360 17T540 17T720 17T900 17T1080 17T1260 17T1440 17V24H0Z" fill="#fff" />
      <path d="M102 13Q126 9 150 13M387 14Q413 10 439 14M798 14Q825 10 850 13M1163 13Q1184 9 1206 13" fill="none" stroke="#e7f1f8" strokeWidth="1" strokeLinecap="round" />
    </svg>
  </div>;
}

export function CardSnowCap({ variant = 0 }: { variant?: number }) {
  const tops = [
    'M5 8Q12 2 24 5Q35-1 49 4Q62 1 76 5Q92 0 106 5Q121 2 134 6Q150 0 164 4Q178 1 189 5Q206 0 219 5Q231 2 237 8',
    'M5 8Q17 0 29 5Q43 2 56 6Q72 0 85 4Q98 1 114 5Q129-1 143 4Q157 1 170 5Q185 2 199 6Q218 0 237 8',
    'M5 8Q18 2 31 5Q47 0 61 4Q74 1 90 6Q105 2 118 5Q135-1 151 4Q165 1 179 5Q191 0 207 4Q225 1 237 8',
    'M5 8Q21 0 35 5Q52 2 68 6Q85 0 99 4Q113 1 128 5Q145 0 159 4Q174 2 187 6Q203 1 217 4Q229 2 237 8',
  ];
  return <svg className={styles.cardSnow} style={{ '--settle-delay': `${variant % 4 * 2}s` } as CSSProperties} viewBox="0 0 242 15" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d={`${tops[variant % tops.length]}Q234 12 221 10Q213 16 205 10Q187 12 175 10Q165 15 157 10Q140 12 124 10Q113 15 104 10Q85 12 69 10Q58 15 51 10Q30 12 16 10Q7 12 5 8Z`} fill="#fff" stroke="#dce8f0" strokeWidth=".65" />
  </svg>;
}
