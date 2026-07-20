import { useState } from "react";
import type { AppSettings, NoteColor } from "../../types";
import { ACCENTS } from "../../colors";
import Collapsible from "../Collapsible";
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

const GLASS_LEVELS: {
  value: AppSettings["glassLevel"];
  label: string;
  preview: string;
}[] = [
  { value: "solid", label: "Đặc", preview: "rgba(13, 15, 24, 0.88)" },
  { value: "medium", label: "Vừa", preview: "rgba(13, 15, 24, 0.62)" },
  { value: "clear", label: "Trong", preview: "rgba(13, 15, 24, 0.36)" },
];

/** "vừa xong" / "5 phút trước" / ... — or "chưa" when never synced. */
function relativeTimeVi(iso: string | null): string {
  if (!iso) return "chưa";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "chưa";
  const diffMin = Math.floor((Date.now() - t) / 60_000);
  if (diffMin < 1) return "vừa xong";
  if (diffMin < 60) return `${diffMin} phút trước`;
  const hours = Math.floor(diffMin / 60);
  if (hours < 24) return `${hours} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}

function CloudIcon({ size = 15 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M17.5 19a4.5 4.5 0 0 0 .42-8.98 6 6 0 0 0-11.7 1.62A3.75 3.75 0 0 0 6.75 19Z" />
    </svg>
  );
}

export interface SyncUiState {
  email: string | null;
  syncing: boolean;
  lastSyncAt: string | null;
  error: string | null;
}

/** "Tài khoản & Đồng bộ" card — login form or account row + manual sync. */
function SyncCard({
  settings,
  sync,
  onLogin,
  onRegister,
  onLogout,
  onSyncNow,
  onChange,
}: {
  settings: AppSettings;
  sync: SyncUiState;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string) => Promise<void>;
  onLogout: () => void;
  onSyncNow: () => void;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);

  const canSubmit = !busy && email.trim() !== "" && password !== "";

  const submit = async (action: "login" | "register") => {
    if (!canSubmit) return;
    setBusy(true);
    try {
      if (action === "login") await onLogin(email.trim(), password);
      else await onRegister(email.trim(), password);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="stg-card stg-section stg-sync">
      <div className="stg-card-head">
        <span className="stg-card-icon" aria-hidden>
          <CloudIcon />
        </span>
        <h2 className="stg-card-title">Tài khoản &amp; Đồng bộ</h2>
      </div>

      {sync.email ? (
        <>
          <div className="stg-sync-user">
            <span className="stg-sync-dot" aria-hidden />
            <span className="stg-sync-email" title={sync.email}>
              {sync.email}
            </span>
            <button
              type="button"
              className="stg-ghost-btn"
              onClick={onLogout}
            >
              Đăng xuất
            </button>
          </div>

          <div className="stg-sync-last">
            Đồng bộ lần cuối: {relativeTimeVi(sync.lastSyncAt)}
          </div>

          <button
            type="button"
            className="stg-accent-btn"
            disabled={sync.syncing}
            onClick={onSyncNow}
          >
            {sync.syncing ? (
              <span className="stg-spinner" aria-hidden />
            ) : (
              <CloudIcon size={14} />
            )}
            {sync.syncing ? "Đang đồng bộ..." : "Đồng bộ ngay"}
          </button>
        </>
      ) : (
        <>
          <input
            type="email"
            className="stg-input"
            placeholder="Email"
            aria-label="Email"
            autoComplete="email"
            value={email}
            disabled={busy}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            type="password"
            className="stg-input"
            placeholder="Mật khẩu"
            aria-label="Mật khẩu"
            autoComplete="current-password"
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit("login");
            }}
          />

          <div className="stg-btn-row">
            <button
              type="button"
              className="stg-accent-btn"
              disabled={!canSubmit}
              onClick={() => void submit("login")}
            >
              {busy && <span className="stg-spinner" aria-hidden />}
              Đăng nhập
            </button>
            <button
              type="button"
              className="stg-neutral-btn"
              disabled={!canSubmit}
              onClick={() => void submit("register")}
            >
              Đăng ký
            </button>
          </div>

          <button
            type="button"
            className="stg-adv-toggle"
            aria-expanded={serverOpen}
            onClick={() => setServerOpen((o) => !o)}
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
              style={{
                transform: serverOpen ? "rotate(90deg)" : undefined,
                transition: "transform 0.15s ease",
              }}
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
            Máy chủ
          </button>
          <Collapsible open={serverOpen}>
            <input
              type="url"
              className="stg-input stg-input--muted"
              placeholder="https://stickytodo.volcanion.vn"
              aria-label="Địa chỉ máy chủ"
              value={settings.serverUrl}
              onChange={(e) => onChange({ serverUrl: e.target.value })}
            />
          </Collapsible>
        </>
      )}

      {sync.error && <div className="stg-sync-error">{sync.error}</div>}
    </section>
  );
}

export function SettingsTab({
  settings,
  notesCount,
  todosCount,
  doneCount,
  sync,
  onLogin,
  onRegister,
  onLogout,
  onSyncNow,
  onChange,
  onTestNotification,
}: {
  settings: AppSettings;
  notesCount: number;
  todosCount: number;
  doneCount: number;
  sync: SyncUiState;
  onLogin: (email: string, password: string) => Promise<void>;
  onRegister: (email: string, password: string) => Promise<void>;
  onLogout: () => void;
  onSyncNow: () => void;
  onChange: (patch: Partial<AppSettings>) => void;
  onTestNotification: () => void;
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

      {/* ---- Account & sync card ---- */}
      <SyncCard
        settings={settings}
        sync={sync}
        onLogin={onLogin}
        onRegister={onRegister}
        onLogout={onLogout}
        onSyncNow={onSyncNow}
        onChange={onChange}
      />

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

        <button
          type="button"
          className="stg-test-btn"
          onClick={onTestNotification}
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
            <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
          </svg>
          Gửi thông báo thử
        </button>
        <div className="stg-test-hint">
          Không thấy thông báo? Kiểm tra cài đặt thông báo của Windows.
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

        <div className="stg-glass-head">
          <div className="stg-field-label stg-field-label--strong">
            Độ trong suốt
          </div>
          <div className="stg-glass-desc">Mức kính mờ của cửa sổ.</div>
        </div>
        <div
          className="stg-seg"
          role="radiogroup"
          aria-label="Độ trong suốt"
        >
          {GLASS_LEVELS.map((level) => {
            const active = level.value === settings.glassLevel;
            return (
              <button
                key={level.value}
                type="button"
                role="radio"
                aria-checked={active}
                className={
                  active ? "stg-seg-btn stg-seg-btn--active" : "stg-seg-btn"
                }
                onClick={() => onChange({ glassLevel: level.value })}
              >
                <span
                  className="stg-seg-swatch"
                  style={{ background: level.preview }}
                  aria-hidden
                />
                {level.label}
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
