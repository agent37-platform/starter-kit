"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { driveChanged } from "@/lib/drive-store";

/** How long « Annuler » stays offered before the files really go (SACRI, 11/12). */
export const UNDO_MS = 10_000;

/** One path to delete. `quiet`: a project's folder, removed after its files; if the instance refuses (something
 * else still in it), nothing is said: its files are gone, the project no longer shows. */
export interface DeleteItem {
  agentId: string;
  path: string;
  quiet?: boolean;
}

interface Pending {
  items: DeleteItem[];
  timer: ReturnType<typeof setTimeout>;
}

const url = (agentId: string, path: string) => `/api/agents/${agentId}/files?path=${encodeURIComponent(path)}`;

// « Supprimer » hides the deliverable at once and offers « Annuler » for ten seconds; only then do its files
// leave the drive. Leaving the page meanwhile sends the deletion on its way (keepalive).
export function useDeferredDelete() {
  const pending = useRef(new Map<string, Pending>());
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());

  const unhide = useCallback((paths: string[]) => setHidden((h) => new Set([...h].filter((p) => !paths.includes(p)))), []);

  const run = useCallback(
    async (id: string) => {
      const p = pending.current.get(id);
      if (!p) return;
      pending.current.delete(id);
      // Files first, then the folders they leave empty.
      const ordered = [...p.items.filter((i) => !i.quiet), ...p.items.filter((i) => i.quiet)];
      try {
        for (const i of ordered) {
          try {
            await apiFetch(url(i.agentId, i.path), { method: "DELETE" });
          } catch (e) {
            if (!i.quiet) throw e;
          }
        }
      } catch (e) {
        unhide(p.items.map((i) => i.path));
        toast.error((e as Error).message || "La suppression a échoué.");
      } finally {
        for (const a of new Set(p.items.map((i) => i.agentId))) driveChanged(a);
      }
    },
    [unhide]
  );

  const removeAll = useCallback(
    (items: DeleteItem[], label: string) => {
      if (!items.length) return;
      const id = `${items[0].agentId}:${items[0].path}:${Date.now()}`;
      setHidden((h) => new Set([...h, ...items.map((i) => i.path)]));
      pending.current.set(id, { items, timer: setTimeout(() => void run(id), UNDO_MS) });
      toast(`${label} supprimé${/^\d+ /.test(label) ? "s" : ""}`, {
        duration: UNDO_MS,
        action: {
          label: "Annuler",
          onClick: () => {
            const p = pending.current.get(id);
            if (!p) return;
            clearTimeout(p.timer);
            pending.current.delete(id);
            unhide(p.items.map((i) => i.path));
          },
        },
      });
    },
    [run, unhide]
  );
  const remove = useCallback(
    (agentId: string, paths: string[], label: string) => removeAll(paths.map((path) => ({ agentId, path })), label),
    [removeAll]
  );

  useEffect(() => {
    const flush = () => {
      for (const [id, p] of pending.current) {
        clearTimeout(p.timer);
        for (const i of [...p.items.filter((x) => !x.quiet), ...p.items.filter((x) => x.quiet)])
          void fetch(url(i.agentId, i.path), { method: "DELETE", keepalive: true, credentials: "same-origin" });
        pending.current.delete(id);
      }
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      // Leaving Livrables inside the app: the deletions still happen.
      for (const id of [...pending.current.keys()]) {
        clearTimeout(pending.current.get(id)!.timer);
        void run(id);
      }
    };
  }, [run]);

  return { hidden, remove, removeAll };
}
