import styles from "./DepartureList.module.css";

export default function DepartureRouteBadge({ route }) {
  const color = /^\d{3}$/.test(route) ? styles.routeBadgeBlue : styles.routeBadgeYellow;

  return <span className={`${styles.routeBadge} ${color}`}>{route}</span>;
}
