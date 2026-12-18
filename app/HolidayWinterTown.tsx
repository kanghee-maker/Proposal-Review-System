import styles from './HolidayWinterTown.module.css';

export default function HolidayWinterTown() {
  return <div className={styles.town} aria-hidden="true">
    <svg className={styles.panorama} viewBox="0 302 2171 422" width="2171" height="422" preserveAspectRatio="xMidYMax meet" focusable="false">
      <image href="/images/winter-panorama-coherent-20261218.png" x="0" y="0" width="2171" height="724" />
    </svg>
  </div>;
}
