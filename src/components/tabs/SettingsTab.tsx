import type { AppSettings, NoteColor } from "../../types";
import { ACCENTS } from "../../colors";
import "./SettingsTab.css";

const COLOR_CHOICES: NoteColor[] = [
  "yellow",
  "green",
  "pink",
  "purple",
  "blue",
  "charcoal",
];

const COLOR_LABELS: Record<NoteColor, string> = {
  yellow: "Vàng",
  green: "Xanh lá",
  pink: "Hồng",
  purple: "Tím",
  blue: "Xanh dương",
  charcoal: "Xám",
};

export function SettingsTab({
  settings,
  notesCount,
  todosCount,
  doneCount,
  onChange,
}: {
  settings: AppSettings;
  notesCount: number;
  todosCount: number;
  doneCount: number;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  const donePct =
    todosCount > 0 ? Math.round((doneCount / todosCount) * 100) : 0;

  return (
    <div className="stg-root">
      {/* ---- Header ---- */}
      <header className="stg-header">
        <h1 className="stg-title">Cài đặt</h1>
        <p className="stg-subtitle">
          Tuỳ chỉnh giao diện và hành vi của ứng dụng.
        </p>
      </header>

      {/* ---- Identity card ---- */}
      <section className="stg-card stg-identity">
        <div className="stg-app-icon" aria-hidden>
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#ffffff"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </div>
        <div className="stg-app-name">StickyTodo</div>
        <div className="stg-app-desc">Ghi chú luôn nổi trên màn hình</div>
        <div className="stg-badges">
          <span className="stg-badge stg-badge--neutral">Cục bộ</span>
          <span className="stg-badge stg-badge--green">
            {notesCount} ghi chú
          </span>
        </div>
      </section>

      {/* ---- Autostart feature card ---- */}
      <section className="stg-card stg-feature">
        <div className="stg-feature-text">
          <div className="stg-feature-title">Khởi động cùng Windows</div>
          <div className="stg-feature-desc">
            Tự mở StickyTodo khi bạn đăng nhập.
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={settings.autostart}
          aria-label="Khởi động cùng Windows"
          className={
            settings.autostart ? "stg-switch stg-switch--on" : "stg-switch"
          }
          onClick={() => onChange({ autostart: !settings.autostart })}
        >
          <span className="stg-switch-thumb" />
        </button>
      </section>

      {/* ---- Reminders ---- */}
      <section className="stg-card stg-section stg-reminders">
        <div className="stg-card-head">
          <span className="stg-card-icon" aria-hidden>
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          </span>
          <h2 className="stg-card-title">Nhắc hẹn</h2>
        </div>

        <div className="stg-reminder-row">
          <div className="stg-feature-text">
            <div className="stg-feature-title">Bật thông báo nhắc việc</div>
            <div className="stg-feature-desc">
              Nhắc các việc đến hạn trong ngày.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.remindersEnabled}
            aria-label="Bật thông báo nhắc việc"
            className={
              settings.remindersEnabled
                ? "stg-switch stg-switch--on"
                : "stg-switch"
            }
            onClick={() =>
              onChange({ remindersEnabled: !settings.remindersEnabled })
            }
          >
            <span className="stg-switch-thumb" />
          </button>
        </div>

        <div
          className={
            settings.remindersEnabled
              ? "stg-reminder-row"
              : "stg-reminder-row stg-reminder-row--disabled"
          }
        >
          <div className="stg-feature-text">
            <div className="stg-feature-title">Giờ nhắc hằng ngày</div>
            <div className="stg-feature-desc">
              Tổng hợp việc đến hạn hôm nay.
            </div>
          </div>
          <input
            type="time"
            className="stg-time-input"
            aria-label="Giờ nhắc hằng ngày"
            value={settings.dailyReminderTime}
            disabled={!settings.remindersEnabled}
            onChange={(e) =>
              onChange({ dailyReminderTime: e.target.value || "09:00" })
            }
          />
        </div>

        <div className="stg-footnote">
          Thông báo qua trung tâm thông báo của Windows.
        </div>
      </section>

      {/* ---- Appearance ---- */}
      <section className="stg-card stg-section">
        <h2 className="stg-card-title">Giao diện</h2>
        <div className="stg-field-label">Màu mặc định cho ghi chú mới</div>
        <div className="stg-color-grid">
          {COLOR_CHOICES.map((color) => {
            const active = color === settings.defaultColor;
            return (
              <button
                key={color}
                type="button"
                className={active ? "stg-tile stg-tile--active" : "stg-tile"}
                aria-pressed={active}
                onClick={() => onChange({ defaultColor: color })}
              >
                <span
                  className="stg-swatch"
                  style={{ background: ACCENTS[color].accent }}
                  aria-hidden
                />
                <span className="stg-tile-name">{COLOR_LABELS[color]}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* ---- Data ---- */}
      <section className="stg-card stg-section">
        <h2 className="stg-card-title">Dữ liệu</h2>

        <div className="stg-data-block">
          <div className="stg-data-head">
            <span>Công việc hoàn thành</span>
            <span className="stg-data-pct">{donePct}%</span>
          </div>
          <div
            className="stg-progress"
            role="progressbar"
            aria-valuenow={donePct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Công việc hoàn thành"
          >
            <div
              className="stg-progress-fill"
              style={{ width: `${donePct}%` }}
            />
          </div>
          <div className="stg-data-sub">
            {doneCount}/{todosCount} công việc
          </div>
        </div>

        <div className="stg-data-row">
          <span>Ghi chú</span>
          <span className="stg-data-count">{notesCount}</span>
        </div>

        <div className="stg-footnote">
          Dữ liệu lưu cục bộ trong thư mục AppData.
        </div>
      </section>

      {/* ---- Footer ---- */}
      <footer className="stg-footer">StickyTodo 0.1.0</footer>
    </div>
  );
}
