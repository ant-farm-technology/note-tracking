import { useMemo, useState } from "react";
import { ACCENTS } from "../../colors";
import type { Note } from "../../types";
import { ExternalIcon } from "../icons";

interface NotesTabProps {
  notes: Note[];
  onOpen: (noteId: string) => void;
}

/** Vietnamese relative time from an ISO timestamp. */
function relativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

export default function NotesTab({ notes, onOpen }: NotesTabProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...notes].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
    if (!q) return sorted;
    return sorted.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.todos.some((t) => t.title.toLowerCase().includes(q))
    );
  }, [notes, query]);

  return (
    <div className="hub-notes">
      <div className="hub-notes-search-row">
        <input
          className="hub-notes-search"
          type="text"
          placeholder="Tìm kiếm..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Tìm kiếm ghi chú"
        />
      </div>

      <div className="hub-notes-list">
        {notes.length === 0 ? (
          <div className="hub-notes-empty">
            Chưa có ghi chú nào — bấm ＋ để tạo
          </div>
        ) : filtered.length === 0 ? (
          <div className="hub-notes-empty">Không tìm thấy kết quả</div>
        ) : (
          filtered.map((note) => {
            const total = note.todos.length;
            const done = note.todos.filter(
              (t) => t.status === "done"
            ).length;
            const tags = (note.tags ?? []).slice(0, 2);
            return (
              <button
                key={note.id}
                type="button"
                className="hub-note-card"
                onClick={() => onOpen(note.id)}
              >
                <span
                  className="hub-note-card-strip"
                  style={{ background: ACCENTS[note.color].accent }}
                  aria-hidden
                />
                <span className="hub-note-card-body">
                  <span
                    className={`hub-note-card-title ${
                      note.title ? "" : "hub-note-card-title--untitled"
                    }`}
                  >
                    {note.title || "Ghi chú chưa đặt tên"}
                  </span>
                  <span className="hub-note-card-meta">
                    {total} việc · {done} xong · {relativeTime(note.updatedAt)}
                  </span>
                  {tags.length > 0 && (
                    <span className="hub-note-card-tags">
                      {tags.map((tag) => (
                        <span key={tag} className="mini-tag">
                          #{tag}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                {note.popped && (
                  <span
                    className="hub-note-card-popped"
                    title="Đang mở cửa sổ nổi"
                  >
                    <ExternalIcon width={12} height={12} />
                  </span>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
