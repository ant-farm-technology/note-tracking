/**
 * Account sync engine — hub window only. Floating note windows never sync;
 * they refresh through the "notes-changed" event like always.
 *
 * Protocol (all JSON camelCase, conflict rule: last-write-wins by ISO-string
 * comparison of updatedAt/deletedAt):
 *   POST /api/auth/register {email, password} -> {accessToken, refreshToken, email}
 *   POST /api/auth/login    {email, password} -> same
 *   POST /api/auth/refresh  {refreshToken}    -> new pair
 *   GET  /api/sync/notes?since=<ISO> (Bearer) -> {serverTime, notes, deleted}
 *   PUT  /api/sync/notes (Bearer) {notes, deleted} -> {serverTime, applied}
 */
import {
  applySync,
  clearSyncedTombstones,
  listNotes,
  listTombstones,
} from "./api";
import type { Note, Tombstone } from "./types";

const AUTH_KEY = "auth";
const LAST_SYNC_KEY = "lastSyncAt";
const LAST_ACCOUNT_KEY = "lastAccountEmail";

const ERR_NETWORK = "Không kết nối được máy chủ";
const ERR_SESSION = "Phiên đăng nhập hết hạn";

export interface AuthState {
  accessToken: string;
  refreshToken: string;
  email: string;
}

export interface SyncResult {
  ok: boolean;
  error?: string;
}

interface PullResponse {
  serverTime: string;
  notes: Note[];
  deleted: Tombstone[];
}

// ---- Auth state (localStorage) ----

export function getAuth(): AuthState | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthState;
    if (!parsed.accessToken || !parsed.refreshToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

function setAuth(auth: AuthState): void {
  localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
}

export function getLastSyncAt(): string | null {
  return localStorage.getItem(LAST_SYNC_KEY);
}

function setLastSyncAt(iso: string): void {
  localStorage.setItem(LAST_SYNC_KEY, iso);
}

/** Forget the sync cursor (forces the next sync to be a full pull/push). */
export function clearLastSyncAt(): void {
  localStorage.removeItem(LAST_SYNC_KEY);
}

/**
 * The last account that synced on this machine. Survives logout on purpose:
 * it is the account-switching guard — signing into a DIFFERENT account later
 * must wipe the local data first so nothing leaks between accounts.
 */
export function getLastAccountEmail(): string | null {
  return localStorage.getItem(LAST_ACCOUNT_KEY);
}

export function setLastAccountEmail(email: string): void {
  localStorage.setItem(LAST_ACCOUNT_KEY, email);
}

export function logout(): void {
  localStorage.removeItem(AUTH_KEY);
  localStorage.removeItem(LAST_SYNC_KEY);
}

// ---- Auth requests ----

function apiUrl(serverUrl: string, path: string): string {
  return serverUrl.replace(/\/+$/, "") + path;
}

async function authRequest(
  serverUrl: string,
  action: "register" | "login",
  email: string,
  password: string
): Promise<SyncResult> {
  let res: Response;
  try {
    res = await fetch(apiUrl(serverUrl, `/api/auth/${action}`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    return { ok: false, error: ERR_NETWORK };
  }

  if (res.ok) {
    setAuth((await res.json()) as AuthState);
    return { ok: true };
  }
  if (action === "register" && res.status === 409) {
    return { ok: false, error: "Email đã được đăng ký" };
  }
  if (action === "login" && res.status === 401) {
    return { ok: false, error: "Sai email hoặc mật khẩu" };
  }
  return { ok: false, error: `Lỗi máy chủ (${res.status})` };
}

export function register(
  serverUrl: string,
  email: string,
  password: string
): Promise<SyncResult> {
  return authRequest(serverUrl, "register", email, password);
}

export function login(
  serverUrl: string,
  email: string,
  password: string
): Promise<SyncResult> {
  return authRequest(serverUrl, "login", email, password);
}

// ---- Authenticated fetch with one-shot refresh ----

/** Exchange the refresh token for a new pair. False = token rejected. */
async function refreshTokens(
  serverUrl: string,
  refreshToken: string
): Promise<boolean> {
  let res: Response;
  try {
    res = await fetch(apiUrl(serverUrl, "/api/auth/refresh"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    throw new Error(ERR_NETWORK);
  }
  if (!res.ok) return false;
  setAuth((await res.json()) as AuthState);
  return true;
}

/**
 * Fetch with Bearer auth. On 401: refresh once and retry; if the refresh is
 * rejected too, log out and fail with "Phiên đăng nhập hết hạn".
 */
async function authedFetch(
  serverUrl: string,
  path: string,
  init: RequestInit
): Promise<Response> {
  const auth = getAuth();
  if (!auth) throw new Error(ERR_SESSION);

  const doFetch = async (token: string): Promise<Response> => {
    try {
      return await fetch(apiUrl(serverUrl, path), {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      throw new Error(ERR_NETWORK);
    }
  };

  let res = await doFetch(auth.accessToken);
  if (res.status === 401) {
    const refreshed = await refreshTokens(serverUrl, auth.refreshToken);
    const fresh = refreshed ? getAuth() : null;
    if (!fresh) {
      logout();
      throw new Error(ERR_SESSION);
    }
    res = await doFetch(fresh.accessToken);
    if (res.status === 401) {
      logout();
      throw new Error(ERR_SESSION);
    }
  }
  if (!res.ok) throw new Error(`Lỗi máy chủ (${res.status})`);
  return res;
}

// ---- Sync ----

/**
 * How long isApplying() stays true after apply_sync resolves: the backend
 * emits "notes-changed" before the invoke returns, but event delivery to the
 * webview can lag, so keep the guard up briefly to avoid a self-triggered
 * re-sync.
 */
const APPLY_GRACE_MS = 800;

let applying = false;
let applyGraceTimer: number | undefined;

/** True while a pulled snapshot is being applied locally — the resulting
 *  "notes-changed" event must not schedule another sync. */
export function isApplying(): boolean {
  return applying;
}

let syncInFlight = false;

/**
 * One full sync cycle: push local changes, pull + merge remote changes,
 * prune acknowledged tombstones, advance the cursor. Never throws — errors
 * come back as `{ok: false, error}` with a Vietnamese message.
 */
export async function syncNow(serverUrl: string): Promise<SyncResult> {
  if (syncInFlight) return { ok: true };
  if (!getAuth()) return { ok: false, error: ERR_SESSION };
  syncInFlight = true;

  try {
    const since = getLastSyncAt() ?? "";

    // 1) PUSH: everything edited/deleted after the last sync. When we have
    // never synced (since === ""), every ISO string compares greater, so
    // the full local state is pushed.
    const [allNotes, allTombstones] = await Promise.all([
      listNotes(),
      listTombstones(),
    ]);
    const changedNotes = allNotes.filter((n) => n.updatedAt > since);
    const changedTombstones = allTombstones.filter((t) => t.deletedAt > since);
    if (changedNotes.length > 0 || changedTombstones.length > 0) {
      await authedFetch(serverUrl, "/api/sync/notes", {
        method: "PUT",
        body: JSON.stringify({
          notes: changedNotes,
          deleted: changedTombstones,
        }),
      });
    }

    // 2) PULL: merge the server's changes locally (last-write-wins).
    const query = since ? `?since=${encodeURIComponent(since)}` : "";
    const res = await authedFetch(serverUrl, `/api/sync/notes${query}`, {
      method: "GET",
    });
    const pulled = (await res.json()) as PullResponse;
    if (applyGraceTimer !== undefined) window.clearTimeout(applyGraceTimer);
    applying = true;
    try {
      await applySync(pulled.notes ?? [], pulled.deleted ?? []);
    } finally {
      applyGraceTimer = window.setTimeout(() => {
        applying = false;
        applyGraceTimer = undefined;
      }, APPLY_GRACE_MS);
    }

    // 3) Prune tombstones the server has acknowledged.
    if (changedTombstones.length > 0) {
      await clearSyncedTombstones(changedTombstones.map((t) => t.id));
    }

    // 4) Advance the sync cursor to the server's clock.
    setLastSyncAt(pulled.serverTime);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    syncInFlight = false;
  }
}
