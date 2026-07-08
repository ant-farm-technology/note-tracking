import { useEffect, useMemo, useRef, useState } from "react";
import { addFocusSession, sendNotification } from "../../api";
import type { Note, TodoItem } from "../../types";
import { ArrowLeftIcon } from "../icons";

interface FocusScreenProps {
  notes: Note[];
  onBack: () => void;
  /** Called after a session is persisted so the parent can refresh totals. */
  onSessionLogged: () => void;
  onMarkTodoDone: (noteId: string, todoId: string) => void;
}

type Phase = "idle" | "running" | "paused" | "done";

interface TaskEntry {
  note: Note;
  todo: TodoItem;
}

const DURATION_CHOICES = [15, 25, 45, 60];

const RING_RADIUS = 88;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatClock(totalSec: number): string {
  const sec = Math.max(0, totalSec);
  return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
}

export default function FocusScreen({
  notes,
  onBack,
  onSessionLogged,
  onMarkTodoDone,
}: FocusScreenProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [durationMin, setDurationMin] = useState(25);
  const [taskKey, setTaskKey] = useState("");
  const [markedDone, setMarkedDone] = useState(false);

  // Timing — Date.now based, never relies on tick counts.
  const [startAt, setStartAt] = useState<number | null>(null);
  const [pausedMs, setPausedMs] = useState(0);
  const [pauseStartAt, setPauseStartAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  /** Task snapshotted at "Bắt đầu" — immune to list refreshes mid-session. */
  const sessionTaskRef = useRef<TaskEntry | null>(null);
  const finishedRef = useRef(false);

  const options = useMemo<TaskEntry[]>(
    () =>
      notes.flatMap((note) =>
        note.todos
          .filter((t) => t.status !== "done")
          .map((todo) => ({ note, todo }))
      ),
    [notes]
  );

  const selected =
    options.find((o) => `${o.note.id}|${o.todo.id}` === taskKey) ?? null;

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

  // Natural completion.
  useEffect(() => {
    if (phase !== "running" || finishedRef.current) return;
    if (elapsedMs < totalMs) return;
    finishedRef.current = true;
    setPhase("done");

    const task = sessionTaskRef.current;
    const title = task?.todo.title ?? "";
    sendNotification(
      "Hoàn thành phiên tập trung",
      `${durationMin} phút${title ? ` · ${title}` : ""}`
    ).catch((err) => console.error("sendNotification failed:", err));

    addFocusSession({
      id: crypto.randomUUID(),
      todoId: task?.todo.id ?? null,
      noteId: task?.note.id ?? null,
      todoTitle: title,
      startedAt: new Date(startAt ?? Date.now()).toISOString(),
      durationSec: durationMin * 60,
      completed: true,
    })
      .catch((err) => console.error("addFocusSession failed:", err))
      .finally(onSessionLogged);
  }, [phase, elapsedMs, totalMs, durationMin, startAt, onSessionLogged]);

  const handleStart = () => {
    sessionTaskRef.current = selected;
    finishedRef.current = false;
    setMarkedDone(false);
    setStartAt(Date.now());
    setPausedMs(0);
    setPauseStartAt(null);
    setNowMs(Date.now());
    setPhase("running");
  };

  const handlePause = () => {
    setPauseStartAt(Date.now());
    setPhase("paused");
  };

  const handleResume = () => {
    if (pauseStartAt !== null) {
      setPausedMs((p) => p + (Date.now() - pauseStartAt));
    }
    setPauseStartAt(null);
    setNowMs(Date.now());
    setPhase("running");
  };

  /** "Kết thúc" / back while running: log if >= 60s elapsed, then leave. */
  const handleStopEarly = () => {
    finishedRef.current = true;
    const elapsedSec = Math.floor(elapsedMs / 1000);
    if (elapsedSec >= 60) {
      const task = sessionTaskRef.current;
      addFocusSession({
        id: crypto.randomUUID(),
        todoId: task?.todo.id ?? null,
        noteId: task?.note.id ?? null,
        todoTitle: task?.todo.title ?? "",
        startedAt: new Date(startAt ?? Date.now()).toISOString(),
        durationSec: elapsedSec,
        completed: false,
      })
        .catch((err) => console.error("addFocusSession failed:", err))
        .finally(onSessionLogged);
    }
    onBack();
  };

  const handleBack = () => {
    if (phase === "running" || phase === "paused") {
      handleStopEarly();
      return;
    }
    onBack();
  };

  const handleNewSession = () => {
    finishedRef.current = false;
    sessionTaskRef.current = null;
    setMarkedDone(false);
    setStartAt(null);
    setPausedMs(0);
    setPauseStartAt(null);
    setPhase("idle");
  };

  const doneTask = sessionTaskRef.current;

  return (
    <div className="focus-screen">
      <div className="focus-header" data-tauri-drag-region>
        <button
          type="button"
          className="header-btn"
          onClick={handleBack}
          title="Quay lại"
          aria-label="Quay lại"
        >
          <ArrowLeftIcon />
        </button>
        <span className="focus-header-title">Tập trung</span>
        <span className="focus-header-spacer" aria-hidden />
      </div>

      <div className="focus-body">
        {phase === "done" ? (
          <div className="focus-done-panel lg-card">
            <div className="focus-done-emoji" aria-hidden>
              🎉
            </div>
            <div className="focus-done-title">
              Xong phiên {durationMin} phút
            </div>
            {doneTask && (
              <div className="focus-done-task">{doneTask.todo.title}</div>
            )}
            <div className="focus-done-actions">
              {doneTask && !markedDone && (
                <button
                  type="button"
                  className="focus-btn focus-btn--primary"
                  onClick={() => {
                    onMarkTodoDone(doneTask.note.id, doneTask.todo.id);
                    setMarkedDone(true);
                  }}
                >
                  Đánh dấu hoàn thành
                </button>
              )}
              {doneTask && markedDone && (
                <div className="focus-done-marked">✓ Đã hoàn thành việc</div>
              )}
              <button
                type="button"
                className="focus-btn"
                onClick={handleNewSession}
              >
                Phiên mới
              </button>
              <button type="button" className="focus-btn" onClick={onBack}>
                Đóng
              </button>
            </div>
          </div>
        ) : (
          <>
            <select
              className="focus-select"
              value={taskKey}
              onChange={(e) => setTaskKey(e.target.value)}
              disabled={phase !== "idle"}
              aria-label="Chọn việc để tập trung"
            >
              <option value="">— Không gắn việc —</option>
              {options.map(({ note, todo }) => (
                <option key={todo.id} value={`${note.id}|${todo.id}`}>
                  {(note.title || "Ghi chú chưa đặt tên") + " · " + todo.title}
                </option>
              ))}
            </select>

            <div className="focus-chips" role="radiogroup" aria-label="Thời lượng">
              {DURATION_CHOICES.map((min) => (
                <button
                  key={min}
                  type="button"
                  role="radio"
                  aria-checked={durationMin === min}
                  className={`focus-chip ${
                    durationMin === min ? "focus-chip--active" : ""
                  }`}
                  disabled={phase !== "idle"}
                  onClick={() => setDurationMin(min)}
                >
                  {min} phút
                </button>
              ))}
            </div>

            <div className="focus-ring-wrap">
              <svg
                className="focus-ring"
                viewBox="0 0 200 200"
                aria-hidden
              >
                <circle
                  className="focus-ring-track"
                  cx="100"
                  cy="100"
                  r={RING_RADIUS}
                />
                <circle
                  className="focus-ring-progress"
                  cx="100"
                  cy="100"
                  r={RING_RADIUS}
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE * (1 - fraction)}
                  transform="rotate(-90 100 100)"
                />
              </svg>
              <div className="focus-time">{formatClock(remainingSec)}</div>
            </div>

            <div className="focus-actions">
              {phase === "idle" && (
                <button
                  type="button"
                  className="focus-btn focus-btn--primary"
                  onClick={handleStart}
                >
                  Bắt đầu
                </button>
              )}
              {phase === "running" && (
                <button
                  type="button"
                  className="focus-btn"
                  onClick={handlePause}
                >
                  Tạm dừng
                </button>
              )}
              {phase === "paused" && (
                <button
                  type="button"
                  className="focus-btn focus-btn--primary"
                  onClick={handleResume}
                >
                  Tiếp tục
                </button>
              )}
              {(phase === "running" || phase === "paused") && (
                <button
                  type="button"
                  className="focus-btn focus-btn--danger"
                  onClick={handleStopEarly}
                >
                  Kết thúc
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
