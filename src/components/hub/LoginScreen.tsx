import { useState, type FormEvent } from "react";
import Collapsible from "../Collapsible";
import "../tabs/SettingsTab.css";

export type AuthMode = "login" | "register";

interface LoginScreenProps {
  serverUrl: string;
  onServerUrlChange: (url: string) => void;
  /**
   * Performs login/register (+ account-switch wipe + first sync). Resolves
   * to an error message on failure, or null on success — on success the
   * parent switches to the hub and this screen unmounts.
   */
  onSubmit: (
    mode: AuthMode,
    identifier: string,
    password: string
  ) => Promise<string | null>;
}

/**
 * Full-window logged-out gate — rendered by HubApp instead of the hub shell
 * (or PinnedView) whenever no account is signed in.
 */
export default function LoginScreen({
  serverUrl,
  onServerUrlChange,
  onSubmit,
}: LoginScreenProps) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);

  const canSubmit =
    !busy &&
    identifier.trim() !== "" &&
    password !== "" &&
    (mode === "login" || confirm !== "");

  const toggleMode = () => {
    setMode((m) => (m === "login" ? "register" : "login"));
    setConfirm("");
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    if (mode === "register") {
      if (password.length < 6) {
        setError("Mật khẩu phải có ít nhất 6 ký tự");
        return;
      }
      if (password !== confirm) {
        setError("Mật khẩu nhập lại không khớp");
        return;
      }
    }
    setError(null);
    setBusy(true);
    const err = await onSubmit(mode, identifier.trim(), password);
    // Success unmounts this screen (HubApp switches to the hub) — only
    // touch state on failure so the busy spinner survives until unmount.
    if (err !== null) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-inner">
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
        <h1 className="login-title">StickyTodo</h1>
        <p className="login-subtitle">Đăng nhập để đồng bộ ghi chú của bạn</p>

        <form className="login-form" onSubmit={handleSubmit}>
          <input
            type="text"
            className="stg-input"
            placeholder="Tên đăng nhập hoặc email"
            aria-label="Tên đăng nhập hoặc email"
            autoComplete="username"
            value={identifier}
            disabled={busy}
            onChange={(e) => setIdentifier(e.target.value)}
          />
          <input
            type="password"
            className="stg-input"
            placeholder="Mật khẩu"
            aria-label="Mật khẩu"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
          {mode === "register" && (
            <input
              type="password"
              className="stg-input"
              placeholder="Xác nhận mật khẩu"
              aria-label="Xác nhận mật khẩu"
              autoComplete="new-password"
              value={confirm}
              disabled={busy}
              onChange={(e) => setConfirm(e.target.value)}
            />
          )}

          {error && <div className="stg-sync-error login-error">{error}</div>}

          <button
            type="submit"
            className="stg-accent-btn"
            disabled={!canSubmit}
          >
            {busy && <span className="stg-spinner" aria-hidden />}
            {mode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
          </button>
        </form>

        <button
          type="button"
          className="login-switch"
          disabled={busy}
          onClick={toggleMode}
        >
          {mode === "login" ? (
            <>
              Chưa có tài khoản?{" "}
              <span className="login-switch-accent">Đăng ký</span>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <span className="login-switch-accent">Đăng nhập</span>
            </>
          )}
        </button>

        <div className="login-server">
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
              value={serverUrl}
              onChange={(e) => onServerUrlChange(e.target.value)}
            />
          </Collapsible>
        </div>
      </div>
    </div>
  );
}
