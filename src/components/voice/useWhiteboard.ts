"use client";

import { useCallback, useState } from "react";
import { usePoll } from "@/components/usePoll";
import type { Board } from "@/lib/whiteboard";

const EVERY_MS = 4000;

/** Le tableau blanc que l'Expert tient pendant l'appel, relu toutes les quatre secondes tant que l'appel dure. */
export function useWhiteboard(where: { agentId: string; profileId: string } | null, since: number | null, active: boolean): Board | null {
  const [board, setBoard] = useState<Board | null>(null);
  const [key, setKey] = useState("");
  const current = where && since ? `${where.agentId}/${where.profileId}/${since}` : "";
  if (current !== key) {
    setKey(current);
    setBoard(null);
  }
  const read = useCallback(async () => {
    if (!where || !since) return;
    const res = await fetch(`/api/agents/${encodeURIComponent(where.agentId)}/experts/${encodeURIComponent(where.profileId)}/tableau?depuis=${since}`, { cache: "no-store" });
    if (!res.ok) return;
    const body = (await res.json().catch(() => null)) as { board?: Board | null } | null;
    if (body?.board) setBoard((old) => (old && old.modified === body.board!.modified ? old : body.board!));
  }, [where, since]);
  usePoll(read, { enabled: active && !!current, everyMs: EVERY_MS, immediate: true });
  return board;
}
