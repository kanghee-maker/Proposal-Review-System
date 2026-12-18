import styles from './Stage1HolidayBadge.module.css';

export default function Stage1HolidayBadge() {
  return <span className={styles.badge}>
    <span aria-hidden="true" className={styles.icon}>🎅</span>
    <span className={styles.label}>심사 진행 중</span>
    <span aria-hidden="true" className={styles.icon}>🎄</span>
    <span className={styles.newYear}>HAPPY NEW YEAR</span>
  </span>;
}
