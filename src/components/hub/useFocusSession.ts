import { useEffect, useRef, useState } from "react";
import { addFocusSession, sendNotification } from "../../api";

export type FocusPhase = "idle" | "running" | "paused" | "done";

/** Task snapshotted at start — immune to list refreshes mid-session. */
export interface FocusTask {
  noteId: string;
  todoId: string;
  title: string;
}

export interface FocusSessionApi {
  phase: FocusPhase;
  task: FocusTask | null;
  durationMin: number;
  /** Seconds left (duration when idle, 0 at completion). */
  remainingSec: number;
  /** 0..1 fraction of time remaining (1 when idle). */
  fraction: number;
  start: (task: FocusTask | null, durationMin: number) => void;
  pause: () => void;
  resume: () => void;
  /** End early: logs an incomplete session if >= 60s elapsed, then resets to idle. */
  stopEarly: () => void;
  /** Dismiss the done panel / reset everything back to idle. */
  reset: () => void;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** "MM:SS" from a seconds total. */
export function formatClock(totalSec: number): string {
  const sec = Math.max(0, totalSec);
  return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
}

/**
 * Pomodoro state machine, lifted to HubApp so a session survives navigation,
 * closing FocusScreen and pin mode. Timing is Date.now-based — never relies
 * on tick counts.
 */
export default function useFocusSession(
  onSessionLogged: () => void
): FocusSessionApi {
  const [phase, setPhase] = useState<FocusPhase>("idle");
  const [durationMin, setDurationMin] = useState(25);
  const [task, setTask] = useState<FocusTask | null>(null);

  const [startAt, setStartAt] = useState<number | null>(null);
  const [pausedMs, setPausedMs] = useState(0);
  const [pauseStartAt, setPauseStartAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const finishedRef = useRef(false);
  const onLoggedRef = useRef(onSessionLogged);
  onLoggedRef.current = onSessionLogged;

  const totalMs = durationMin * 60_000;

  const elapsedMs = (() => {
    if (startAt === null) return 0;
    const end = pauseStartAt ?? nowMs;
    return Math.max(0, end - startAt - pausedMs);
  })();

  const remainingSec =
    phase === "idle"
      ? durationMin * 60
      : Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));

  const fraction =
    phase === "idle" ? 1 : Math.max(0, Math.min(1, 1 - elapsedMs / totalMs));

  // Tick while running.
  useEffect(() => {
    if (phase !== "running") return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [phase]);

  // Natural completion: notify + persist + refresh totals.
  useEffect(() => {
    if (phase !== "running" || finishedRef.current) return;
    if (elapsedMs < totalMs) return;
    finishedRef.current = true;
    setPhase("done");

    const title = task?.title ?? "";
    sendNotification(
      "Hoàn thành phiên tập trung",
      `${durationMin} phút${title ? ` · ${title}` : ""}`
    ).catch((err) => console.error("sendNotification failed:", err));

    addFocusSession({
      id: crypto.randomUUID(),
      todoId: task?.todoId ?? null,
      noteId: task?.noteId ?? null,
      todoTitle: title,
      startedAt: new Date(startAt ?? Date.now()).toISOString(),
      durationSec: durationMin * 60,
      completed: true,
    })
      .catch((err) => console.error("addFocusSession failed:", err))
      .finally(() => onLoggedRef.current());
  }, [phase, elapsedMs, totalMs, durationMin, startAt, task]);

  const start = (nextTask: FocusTask | null, min: number) => {
    finishedRef.current = false;
    setTask(nextTask);
    setDurationMin(min);
    setStartAt(Date.now());
    setPausedMs(0);
    setPauseStartAt(null);
    setNowMs(Date.now());
    setPhase("running");
  };

  const pause = () => {
    if (phase !== "running") return;
    setPauseStartAt(Date.now());
    setPhase("paused");
  };

  const resume = () => {
    if (phase !== "paused") return;
    if (pauseStartAt !== null) {
      setPausedMs((p) => p + (Date.now() - pauseStartAt));
    }
    setPauseStartAt(null);
    setNowMs(Date.now());
    setPhase("running");
  };

  const reset = () => {
    finishedRef.current = false;
    setTask(null);
    setStartAt(null);
    setPausedMs(0);
    setPauseStartAt(null);
    setPhase("idle");
  };

  const stopEarly = () => {
    if (phase !== "running" && phase !== "paused") return;
    finishedRef.current = true;
    const elapsedSec = Math.floor(elapsedMs / 1000);
    if (elapsedSec >= 60) {
      addFocusSession({
        id: crypto.randomUUID(),
        todoId: task?.todoId ?? null,
        noteId: task?.noteId ?? null,
        todoTitle: task?.title ?? "",
        startedAt: new Date(startAt ?? Date.now()).toISOString(),
        durationSec: elapsedSec,
        completed: false,
      })
        .catch((err) => console.error("addFocusSession failed:", err))
        .finally(() => onLoggedRef.current());
    }
    reset();
  };

  return {
    phase,
    task,
    durationMin,
    remainingSec,
    fraction,
    start,
    pause,
    resume,
    stopEarly,
    reset,
  };
}
