"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { driveChanged } from "@/lib/drive-store";
import { sendsOnHide } from "@/lib/deferred-delete";

/** How long « Annuler » stays offered before the files really go. */
export const UNDO_MS = 10_000;

interface Pending {
  agentId: string;
  paths: string[];
  timer: ReturnType<typeof setTimeout>;
}

/** What `hidden` holds: the same path can exist on two instances. */
export const hiddenKey = (agentId: string, path: string) => `${agentId}\u0000${path}`;

const url = (agentId: string, path: string) => `/api/agents/${agentId}/files?path=${encodeURIComponent(path)}`;

// « Supprimer » hides the deliverable at once and offers « Annuler » for ten seconds; only then do its files
// leave the drive. Leaving the page meanwhile sends the deletion on its way (keepalive).
export function useDeferredDelete() {
  const pending = useRef(new Map<string, Pending>());
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  const unhide = useCallback(
    (agentId: string, paths: string[]) => {
      const keys = paths.map((p) => hiddenKey(agentId, p));
      setHidden((h) => new Set([...h].filter((k) => !keys.includes(k))));
    },
    []
  );

  const run = useCallback(
    async (id: string) => {
      const p = pending.current.get(id);
      if (!p) return;
      pending.current.delete(id);
      const failed: string[] = [];
      let reason = "";
      for (const path of p.paths) {
        try {
          await apiFetch(url(p.agentId, path), { method: "DELETE" });
        } catch (e) {
          failed.push(path);
          reason ||= (e as Error).message;
        }
      }
      if (failed.length) {
        unhide(p.agentId, failed);
        const part = failed.length < p.paths.length ? `${failed.length} fichier${failed.length > 1 ? "s" : ""} sur ${p.paths.length} n’${failed.length > 1 ? "ont" : "a"} pas pu être supprimé${failed.length > 1 ? "s" : ""}.` : "";
        toast.error(part || reason || "La suppression a échoué.");
      }
      driveChanged(p.agentId);
      // Once the drive is read again, a file recreated under the same name shows.
      const gone = p.paths.filter((x) => !failed.includes(x));
      if (gone.length) setTimeout(() => unhide(p.agentId, gone), 5_000);
    },
    [unhide]
  );

  const remove = useCallback(
    (agentId: string, paths: string[], label: string) => {
      const id = `${agentId}:${paths[0]}`;
      setHidden((h) => new Set([...h, ...paths.map((p) => hiddenKey(agentId, p))]));
      pending.current.set(id, { agentId, paths, timer: setTimeout(() => void run(id), UNDO_MS) });
      toast(`${label} supprimé`, {
        id,
        duration: UNDO_MS,
        action: {
          label: "Annuler",
          onClick: () => {
            const p = pending.current.get(id);
            if (!p) return;
            clearTimeout(p.timer);
            pending.current.delete(id);
            unhide(p.agentId, p.paths);
          },
        },
      });
    },
    [run, unhide]
  );

  useEffect(() => {
    const flush = () => {
      for (const [id, p] of pending.current) {
        clearTimeout(p.timer);
        toast.dismiss(id);
        for (const path of p.paths) void fetch(url(p.agentId, path), { method: "DELETE", keepalive: true, credentials: "same-origin" });
        pending.current.delete(id);
      }
    };
    const hide = () => {
      if (sendsOnHide(document.visibilityState, window.matchMedia("(pointer: coarse)").matches)) flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      // Leaving Livrables inside the app: the deletions still happen, and « Annuler » leaves with the page.
      for (const id of [...pending.current.keys()]) {
        clearTimeout(pending.current.get(id)!.timer);
        toast.dismiss(id);
        void run(id);
      }
    };
  }, [run]);

  return { hidden, remove };
}
