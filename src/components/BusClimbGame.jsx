import { useEffect, useRef, useState } from "react";
import Phaser from "phaser";
import BusClimbScene from "../lib/BusClimbScene.js";
import styles from "./BusClimbGame.module.css";

const RECORD_KEY = "midttrafik.busClimb.record";
const KEY_ACTION = { ArrowLeft: "reverse", ArrowRight: "forward" };

function readRecord() {
  try {
    const value = Number(localStorage.getItem(RECORD_KEY));
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

export default function BusClimbGame() {
  const host = useRef(null);
  const scene = useRef(null);
  const best = useRef(null);
  const pointers = useRef(new Map());
  const keys = useRef(new Set());
  const [record, setRecord] = useState(readRecord);
  const [run, setRun] = useState({ distance: 0, crashed: false });
  const [held, setHeld] = useState({});
  const [unavailable, setUnavailable] = useState(false);

  function syncControls() {
    const active = [...pointers.current.values(), ...keys.current];
    setHeld({ reverse: active.includes("reverse"), forward: active.includes("forward") });
  }

  function clearControls() {
    pointers.current.clear();
    keys.current.clear();
    setHeld({});
  }

  useEffect(() => {
    const parent = host.current;
    let game;
    let saveTimer;
    let disposed = false;
    best.current = readRecord();

    function save() {
      window.clearTimeout(saveTimer);
      saveTimer = undefined;
      try {
        const value = Math.max(readRecord(), best.current);
        localStorage.setItem(RECORD_KEY, String(value));
      } catch {
        // Keep the in-session record when storage is unavailable.
      }
    }

    function report(distance, crashed) {
      if (disposed) return;
      setRun({ distance, crashed });
      if (distance > best.current) {
        best.current = distance;
        setRecord(distance);
        saveTimer ??= window.setTimeout(save, 750);
      }
      if (crashed) {
        clearControls();
        save();
      }
    }

    // Defer boot so StrictMode's setup/cleanup probe never starts a second game.
    const boot = window.requestAnimationFrame(() => {
      const current = new BusClimbScene({
        active: (action) =>
          keys.current.has(action) || [...pointers.current.values()].includes(action),
      }, report);
      scene.current = current;
      try {
        game = new Phaser.Game({
          type: Phaser.CANVAS,
          parent,
          width: Math.max(1, parent.clientWidth),
          height: Math.max(1, parent.clientHeight),
          scene: current,
          audio: { noAudio: true },
          scale: { mode: Phaser.Scale.NONE },
          fps: { target: 60 },
          physics: {
            default: "matter",
            matter: { autoUpdate: false, gravity: { x: 0, y: 0.9775 }, positionIterations: 8 },
          },
        });
        game.canvas?.setAttribute("aria-hidden", "true");
      } catch (error) {
        console.error("Bus Climb kunne ikke starte", error);
        setUnavailable(true);
      }
    });
    const resize = new ResizeObserver(() => {
      if (game?.isBooted && parent.clientWidth && parent.clientHeight) {
        game.scale.resize(parent.clientWidth, parent.clientHeight);
      }
    });
    resize.observe(parent);

    function onKey(event) {
      const action = KEY_ACTION[event.key];
      if (!action) return;
      event.preventDefault();
      if (event.type === "keyup") keys.current.delete(action);
      else if (!event.repeat) keys.current.add(action);
      syncControls();
    }

    function onVisibilityChange() {
      if (document.hidden) {
        clearControls();
        if (saveTimer !== undefined) save();
      }
    }

    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", clearControls);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(boot);
      resize.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", clearControls);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (saveTimer !== undefined) save();
      pointers.current.clear();
      keys.current.clear();
      scene.current = null;
      game?.destroy(true);
    };
  }, []);

  function hold(event, action) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, action);
    syncControls();
  }

  function release(event) {
    if (pointers.current.delete(event.pointerId)) syncControls();
  }

  function restart() {
    clearControls();
    scene.current?.scene.restart();
  }

  return (
    <div className={styles.game}>
      <div className={styles.canvas} ref={host} />
      <header className={styles.hud}>
        <h1>Bus Climb</h1>
        <dl className={styles.stats}>
          <div><dt>Distance</dt><dd>{run.distance} m</dd></div>
          <div><dt>Rekord</dt><dd>{record} m</dd></div>
        </dl>
      </header>

      {run.crashed && (
        <div className={styles.overlay}>
          <div className={styles.result}>
            <h2>Bussen væltede</h2>
            <p>Du nåede {run.distance} m.</p>
            <button type="button" onClick={restart} autoFocus>Spil igen</button>
          </div>
        </div>
      )}
      {unavailable && <p className={styles.error} role="alert">Spillet kunne ikke indlæses.</p>}

      <div className={styles.controls}>
        {[["reverse", "←", "Tilbage"], ["forward", "→", "Frem"]].map(([action, arrow, label]) => (
          <button
            key={action}
            type="button"
            disabled={run.crashed || unavailable}
            className={styles[action]}
            data-held={held[action] || undefined}
            onPointerDown={(event) => hold(event, action)}
            onPointerUp={release}
            onPointerCancel={release}
            onLostPointerCapture={release}
            aria-keyshortcuts={action === "reverse" ? "ArrowLeft" : "ArrowRight"}
          >
            <span aria-hidden="true">{arrow}</span> {label}
          </button>
        ))}
      </div>
    </div>
  );
}
