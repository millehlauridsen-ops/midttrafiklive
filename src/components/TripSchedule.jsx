import { useEffect, useRef, useState } from "react";
import styles from "./TripSchedule.module.css";

export default function TripSchedule({
  selectedTrip,
  selectedStop,
  tripStops,
  loading,
  error,
  listRef,
}) {
  const selectedStopRef = useRef(null);
  const [currentTime, setCurrentTime] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(Date.now()), 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (loading || error || tripStops.length === 0) return;
    const container = listRef.current;
    if (!container) return;

    let target = selectedStopRef.current;
    if (selectedTrip.scrollToNextStop) {
      const now = Date.now();
      const nextStopIndex = tripStops.findIndex(
        (stop) => Date.parse(stop.scheduled_at) >= now,
      );
      target = container.querySelectorAll(`.${styles.tripStop}`)[nextStopIndex];
    }

    if (!target) return;
    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    // Vis det valgte stoppested som første række i den scrollbare liste.
    const targetScrollTop =
      container.scrollTop + targetRect.top - containerRect.top;
    const maxScrollTop = container.scrollHeight - container.clientHeight;

    // Giv plads under de sidste stop, så også de kan starte øverst.
    container.style.paddingBottom = `${Math.max(0, targetScrollTop - maxScrollTop)}px`;
    container.scrollTop = targetScrollTop;

    return () => {
      container.style.paddingBottom = "";
    };
  }, [loading, error, tripStops, listRef, selectedTrip.scrollToNextStop]);

  return (
    <>
      <div className={styles.tripHeading}>
        <strong>Linje {selectedTrip.route_short_name}</strong>
        <span>Mod {selectedTrip.destination}</span>
      </div>
      {loading && <p className={styles.departureMessage}>Henter køreplan...</p>}
      {error && (
        <p className={styles.departureMessage} role="alert">
          {error}
        </p>
      )}
      {!loading && !error && tripStops.length === 0 && (
        <p className={styles.departureMessage}>Ingen stoppesteder fundet.</p>
      )}
      {!loading &&
        !error &&
        tripStops.map((stop) => {
          const passed = new Date(stop.scheduled_at).getTime() < currentTime;
          const isSelectedStop = stop.stop_id === selectedStop.stop_id;
          return (
            <div
              key={`${stop.stop_id}-${stop.stop_sequence}`}
              ref={isSelectedStop ? selectedStopRef : null}
              className={`${styles.tripStop} ${passed ? styles.tripStopPassed : ""}`}
            >
              <span>{stop.stop_name}</span>
              <time dateTime={stop.scheduled_at}>
                {new Intl.DateTimeFormat("da-DK", {
                  timeZone: "Europe/Copenhagen",
                  hour: "2-digit",
                  minute: "2-digit",
                }).format(new Date(stop.scheduled_at))}
              </time>
            </div>
          );
        })}
    </>
  );
}
