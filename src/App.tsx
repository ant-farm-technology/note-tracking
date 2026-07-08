import { useEffect, useState } from "react";
import { getNote } from "./api";
import NoteWindow from "./components/NoteWindow";
import HubApp from "./components/hub/HubApp";
import type { Note } from "./types";

const noteId = new URLSearchParams(location.search).get("id");

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function App() {
  const [note, setNote] = useState<Note | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!noteId) return;
    let cancelled = false;

    (async () => {
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const loaded = await getNote(noteId);
          if (!cancelled) setNote(loaded);
          return;
        } catch (err) {
          lastErr = err;
          await sleep(300);
        }
      }
      if (!cancelled) setError(String(lastErr));
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!noteId) {
    return <HubApp />;
  }

  if (error) {
    return <div className="fallback">Không tải được ghi chú: {error}</div>;
  }

  if (!note) {
    return null;
  }

  return <NoteWindow initialNote={note} />;
}
