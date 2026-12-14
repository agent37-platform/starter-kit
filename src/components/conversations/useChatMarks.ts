"use client";

import { useCallback, useEffect, useState } from "react";
import { NO_MARKS, setMark, type ChatMarks } from "@/lib/chat-marks";
import { toast } from "sonner";
import { MARKS_EVENT, changeMarks, lostBeforeReload, readLocalMarks, refreshMarks, syncPrefs } from "@/lib/prefs-sync";

// How often an open page reads the account's pins and projects again, for what another computer changed.
const REFRESH_MS = 30_000;

// One timer and one set of listeners for the whole tab, however many lists use the marks.
let users = 0;
let stop: (() => void) | null = null;
function watchAccount(): () => void {
  if (users++ === 0) {
    if (lostBeforeReload()) toast("Une épingle ou un projet fait hors connexion n’a pas été enregistré. Refaites-le.");
    const again = () => {
      if (document.visibilityState === "visible") void syncPrefs().then(refreshMarks);
    };
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    const timer = window.setInterval(again, REFRESH_MS);
    stop = () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
      window.clearInterval(timer);
    };
  }
  return () => {
    if (--users === 0) {
      stop?.();
      stop = null;
    }
  };
}

// Pinned and archived conversations. Every list re-reads on the same event, so pinning in the rail
// moves the row elsewhere at once; the back office keeps them for the member's other devices.
export function useChatMarks() {
  const [marks, setMarks] = useState<ChatMarks>(NO_MARKS);
  useEffect(() => {
    const sync = () => setMarks(readLocalMarks());
    sync();
    void syncPrefs();
    window.addEventListener(MARKS_EVENT, sync);
    window.addEventListener("storage", sync);
    // Back on the page, and every 30 s while it is shown: what the account's other computer pinned or moved.
    const unwatch = watchAccount();
    return () => {
      window.removeEventListener(MARKS_EVENT, sync);
      window.removeEventListener("storage", sync);
      unwatch();
    };
  }, []);

  // Each change is made again on the account's latest copy before it is sent: another computer's pins stay.
  const mark = useCallback((key: string, kind: "pinned" | "archived", on: boolean) => {
    setMarks(changeMarks((m) => setMark(m, key, kind, on)));
  }, []);

  // Any other change (projects, order of the pinned ones): the same way.
  const update = useCallback((change: (m: ChatMarks) => ChatMarks) => {
    setMarks(changeMarks(change));
  }, []);

  return { marks, mark, update };
}
