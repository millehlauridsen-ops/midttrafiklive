import { useEffect, useState } from "react";
import {
  DEPARTURE_REFRESH_MS,
  getUpcomingDepartures,
} from "../services/departures.js";
import DepartureRouteBadge from "./DepartureRouteBadge.jsx";
import styles from "./BusGameDeparture.module.css";

function orderDepartures(departures) {
  return departures
    .map((departure) => ({
      ...departure,
      timestamp: Date.parse(departure.departure_at),
    }))
    .filter(({ timestamp }) => Number.isFinite(timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);
}

export default function BusGameDeparture({ stop, initialDepartures }) {
  const [departures, setDepartures] = useState(() => orderDepartures(initialDepartures));
  const [now, setNow] = useState(Date.now);
  const [status, setStatus] = useState("loading");
  const next = departures.find(({ timestamp }) => timestamp > now);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let loading = false;

    async function refresh() {
      if (loading) return;
      loading = true;
      try {
        const data = await getUpcomingDepartures(stop.stop_id, { signal });
        if (signal.aborted) return;
        setDepartures(orderDepartures(data));
        setStatus("ready");
      } catch {
        if (!signal.aborted) setStatus("error");
      } finally {
        loading = false;
        if (!signal.aborted) setNow(Date.now());
      }
    }

    refresh();
    const refreshTimer = window.setInterval(refresh, DEPARTURE_REFRESH_MS);
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000);

    return () => {
      controller.abort();
      window.clearInterval(refreshTimer);
      window.clearInterval(clockTimer);
    };
  }, [stop.stop_id]);

  const message = {
    loading: "Henter afgange…",
    error: "Kunne ikke hente afgange",
    ready: "Ingen kommende afgange",
  }[status];

  return (
    <div className={styles.departure} aria-label="Næste afgang">
      {next && <DepartureRouteBadge route={next.route_short_name} />}
      <div className={styles.details}>
        <strong className={styles.stopName} title={stop.stop_name}>{stop.stop_name}</strong>
        <span className={styles.countdown}>
          {next ? (
            <>
              Næste afgang om{" "}
              <time dateTime={next.departure_at}>
                {Math.ceil((next.timestamp - now) / 60_000)} min.
              </time>
            </>
          ) : message}
        </span>
      </div>
    </div>
  );
}
