import { useLocation, useNavigate } from "react-router";
import BusClimbGame from "../components/BusClimbGame.jsx";
import BusGameDeparture from "../components/BusGameDeparture.jsx";
import Icon from "../components/Icon.jsx";
import styles from "./BusGamePage.module.css";

export default function BusGamePage() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const stop = state?.stop;

  function goBack() {
    if (state?.fromApp) navigate(-1);
    else navigate("/", { replace: true });
  }

  return (
    <main className={styles.page}>
      <div className={styles.toolbar}>
        <button type="button" className={styles.back} onClick={goBack} aria-label="Tilbage">
          <Icon name="arrow-left" size={20} />
          {!stop && "Tilbage"}
        </button>
        {stop && (
          <BusGameDeparture
            key={stop.stop_id}
            stop={stop}
            initialDepartures={state.departures ?? []}
          />
        )}
      </div>
      <div className={styles.playfield}>
        <BusClimbGame />
      </div>
    </main>
  );
}
