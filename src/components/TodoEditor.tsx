import { useState } from "react";
import type { TodoItem, TodoPriority } from "../types";
import ConfirmDialog from "./ConfirmDialog";
import { CheckIcon, XIcon } from "./icons";

interface TodoEditorProps {
  todo: TodoItem;
  onChange: (patch: Partial<TodoItem>) => void;
  onRemove: () => void;
  onClose: () => void;
}

const PRIORITY_OPTIONS: { value: TodoPriority; label: string }[] = [
  { value: "low", label: "Thấp" },
  { value: "medium", label: "Vừa" },
  { value: "high", label: "Cao" },
];

export default function TodoEditor({
  todo,
  onChange,
  onRemove,
  onClose,
}: TodoEditorProps) {
  const [tagDraft, setTagDraft] = useState("");
  const [confirmComplete, setConfirmComplete] = useState(false);

  const addTag = () => {
    const tag = tagDraft.trim();
    if (!tag) return;
    if (!todo.tags.includes(tag)) {
      onChange({ tags: [...todo.tags, tag] });
    }
    setTagDraft("");
  };

  const removeTag = (tag: string) => {
    onChange({ tags: todo.tags.filter((t) => t !== tag) });
  };

  return (
    <div className="todo-editor">
      <input
        className="editor-title"
        type="text"
        value={todo.title}
        placeholder="Tiêu đề..."
        onChange={(e) => onChange({ title: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") onClose();
        }}
      />

      <textarea
        className="editor-content"
        value={todo.content}
        placeholder="Mô tả chi tiết..."
        rows={3}
        onChange={(e) => onChange({ content: e.target.value })}
      />

      <div className="editor-dates">
        <label className="editor-date-field">
          <span className="editor-label">Bắt đầu</span>
          <input
            type="date"
            className="editor-date-input"
            value={todo.startDate ?? ""}
            onChange={(e) =>
              onChange({ startDate: e.target.value || null })
            }
          />
        </label>
        <label className="editor-date-field">
          <span className="editor-label">Hạn chót</span>
          <input
            type="date"
            className="editor-date-input"
            value={todo.dueDate ?? ""}
            onChange={(e) =>
              onChange(
                e.target.value
                  ? { dueDate: e.target.value }
                  : { dueDate: null, dueTime: null }
              )
            }
          />
        </label>
        <label className="editor-date-field editor-date-field--time">
          <span className="editor-label">Giờ</span>
          <input
            type="time"
            className="editor-date-input"
            value={todo.dueTime ?? ""}
            onChange={(e) => onChange({ dueTime: e.target.value || null })}
          />
        </label>
      </div>

      <div className="editor-field">
        <span className="editor-label">Ưu tiên</span>
        <div className="priority-segment" role="radiogroup" aria-label="Ưu tiên">
          {PRIORITY_OPTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={todo.priority === value}
              className={`priority-option priority-option--${value} ${
                todo.priority === value ? "priority-option--active" : ""
              }`}
              onClick={() => onChange({ priority: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="editor-field">
        <span className="editor-label">Thẻ</span>
        <div className="tags-box">
          {todo.tags.map((tag) => (
            <span key={tag} className="tag-chip">
              {tag}
              <button
                type="button"
                className="tag-remove"
                onClick={() => removeTag(tag)}
                title={`Xoá thẻ ${tag}`}
                aria-label={`Xoá thẻ ${tag}`}
              >
                <XIcon width={10} height={10} />
              </button>
            </span>
          ))}
          <input
            className="tag-input"
            type="text"
            value={tagDraft}
            placeholder="Thêm thẻ..."
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTag();
              }
            }}
            onBlur={addTag}
          />
        </div>
      </div>

      <div className="editor-footer">
        <button type="button" className="editor-delete" onClick={onRemove}>
          Xoá việc
        </button>
        <div className="editor-footer-actions">
          {todo.status !== "done" && (
            <button
              type="button"
              className="editor-complete"
              onClick={() => setConfirmComplete(true)}
            >
              <CheckIcon width={12} height={12} strokeWidth={2.5} />
              Hoàn thành
            </button>
          )}
          <button type="button" className="editor-done" onClick={onClose}>
            Xong
          </button>
        </div>
      </div>

      {confirmComplete && (
        <ConfirmDialog
          title="Đánh dấu hoàn thành?"
          detail={todo.title || "(Chưa có tiêu đề)"}
          confirmLabel="Hoàn thành"
          confirmTone="success"
          onConfirm={() => {
            setConfirmComplete(false);
            onChange({ status: "done" });
            onClose();
          }}
          onCancel={() => setConfirmComplete(false)}
        />
      )}
    </div>
  );
}
