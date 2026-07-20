import { useEffect } from "react";

export type ConfirmTone = "danger" | "success" | "accent";

interface ConfirmDialogProps {
  /** Question shown in the card, e.g. "Đánh dấu hoàn thành?". */
  title: string;
  /** Optional muted context line (usually the todo title). */
  detail?: string;
  confirmLabel: string;
  confirmTone: ConfirmTone;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Shared glass confirmation dialog: dark scrim + glass card, same visual
 * recipe as the original delete-note confirm overlays. Escape and a click
 * on the scrim both cancel. Rendered position:fixed so it covers the whole
 * window regardless of where in the tree it is mounted.
 */
export default function ConfirmDialog({
  title,
  detail,
  confirmLabel,
  confirmTone,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  return (
    <div
      className="confirm-scrim confirm-scrim--fixed"
      onClick={onCancel}
      role="presentation"
    >
      <div
        className="confirm-card"
        role="alertdialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="confirm-text">{title}</div>
        {detail && <div className="confirm-detail">{detail}</div>}
        <div className="confirm-actions">
          <button
            type="button"
            className={`confirm-btn confirm-btn--${confirmTone}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            className="confirm-btn confirm-btn--neutral"
            onClick={onCancel}
            autoFocus
          >
            Huỷ
          </button>
        </div>
      </div>
    </div>
  );
}
