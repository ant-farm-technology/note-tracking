import { useMemo, useState } from "react";
import type { Note, TodoItem } from "../../types";
import { ArrowLeftIcon, PinIcon } from "../icons";
import type { FocusSessionApi } from "./useFocusSession";
import { formatClock } from "./useFocusSession";

interface FocusScreenProps {
  notes: Note[];
  /** Lifted session state machine (lives in HubApp — survives unmount). */
  session: FocusSessionApi;
  onBack: () => void;
  /** Pin the hub as compact widget — the session keeps running. */
  onPin: () => void;
  onMarkTodoDone: (noteId: string, todoId: string) => void;
}

interface TaskEntry {
  note: Note;
  todo: TodoItem;
}

const DURATION_CHOICES = [15, 25, 45, 60];

const RING_RADIUS = 88;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function FocusScreen({
  notes,
  session,
  onBack,
  onPin,
  onMarkTodoDone,
}: FocusScreenProps) {
  const { phase } = session;
  const [durationChoice, setDurationChoice] = useState(25);
  const [taskKey, setTaskKey] = useState("");
  const [markedDone, setMarkedDone] = useState(false);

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

  const durationMin = phase === "idle" ? durationChoice : session.durationMin;
  const remainingSec =
    phase === "idle" ? durationChoice * 60 : session.remainingSec;
  const fraction = phase === "idle" ? 1 : session.fraction;

  const handleStart = () => {
    setMarkedDone(false);
    session.start(
      selected
        ? {
            noteId: selected.note.id,
            todoId: selected.todo.id,
            title: selected.todo.title,
          }
        : null,
      durationChoice
    );
  };

  /** "Kết thúc": log if >= 60s elapsed (incomplete), then leave. */
  const handleStopEarly = () => {
    session.stopEarly();
    onBack();
  };

  const handleNewSession = () => {
    setMarkedDone(false);
    session.reset();
  };

  const handleClose = () => {
    session.reset();
    onBack();
  };

  const sessionTask = session.task;
  const sessionTaskKey = sessionTask
    ? `${sessionTask.noteId}|${sessionTask.todoId}`
    : "";
  const doneTask = sessionTask;

  return (
    <div className="focus-screen">
      <div className="focus-header" data-tauri-drag-region>
        <button
          type="button"
          className="header-btn"
          onClick={onBack}
          title="Quay lại"
          aria-label="Quay lại"
        >
          <ArrowLeftIcon />
        </button>
        <span className="focus-header-title">Tập trung</span>
        <span className="focus-header-spacer" aria-hidden />
        <button
          type="button"
          className="header-btn"
          onClick={onPin}
          title="Ghim thu nhỏ (phiên tiếp tục chạy)"
          aria-label="Ghim thu nhỏ"
        >
          <PinIcon width={14} height={14} />
        </button>
      </div>

      <div className="focus-body">
        {phase === "done" ? (
          <div className="focus-done-panel lg-card">
            <div className="focus-done-emoji" aria-hidden>
              🎉
            </div>
            <div className="focus-done-title">
              Xong phiên {session.durationMin} phút
            </div>
            {doneTask && (
              <div className="focus-done-task">{doneTask.title}</div>
            )}
            <div className="focus-done-actions">
              {doneTask && !markedDone && (
                <button
                  type="button"
                  className="focus-btn focus-btn--primary"
                  onClick={() => {
                    onMarkTodoDone(doneTask.noteId, doneTask.todoId);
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
              <button type="button" className="focus-btn" onClick={handleClose}>
                Đóng
              </button>
            </div>
          </div>
        ) : (
          <>
            <select
              className="focus-select"
              value={phase === "idle" ? taskKey : sessionTaskKey}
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
              {phase !== "idle" &&
                sessionTask !== null &&
                !options.some(
                  (o) => `${o.note.id}|${o.todo.id}` === sessionTaskKey
                ) && (
                  <option value={sessionTaskKey}>{sessionTask.title}</option>
                )}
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
                  onClick={() => setDurationChoice(min)}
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
                  onClick={session.pause}
                >
                  Tạm dừng
                </button>
              )}
              {phase === "paused" && (
                <button
                  type="button"
                  className="focus-btn focus-btn--primary"
                  onClick={session.resume}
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
