"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { driveChanged } from "@/lib/drive-store";
import { sendsOnHide } from "@/lib/deferred-delete";

/** How long « Annuler » stays offered before the files really go. */
export const UNDO_MS = 10_000;

/** One file to delete. Never a folder: the instance deletes a folder with everything in it, shown or not, so an emptied project only leaves the page (`files > 0`). */
export interface DeleteItem {
  agentId: string;
  path: string;
}

/** What `hidden` holds: the same path can exist on two instances. */
export const hiddenKey = (agentId: string, path: string) => `${agentId}\u0000${path}`;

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

  const unhide = useCallback((keys: string[]) => setHidden((h) => new Set([...h].filter((k) => !keys.includes(k)))), []);
  const keysOf = (items: DeleteItem[]) => items.map((i) => hiddenKey(i.agentId, i.path));

  const run = useCallback(
    async (id: string) => {
      const p = pending.current.get(id);
      if (!p) return;
      pending.current.delete(id);
      const failed: DeleteItem[] = [];
      let reason = "";
      for (const i of p.items) {
        try {
          await apiFetch(url(i.agentId, i.path), { method: "DELETE" });
        } catch (e) {
          failed.push(i);
          reason ||= (e as Error).message;
        }
      }
      if (failed.length) {
        unhide(keysOf(failed));
        const n = failed.length;
        const part = n < p.items.length ? `${n} fichier${n > 1 ? "s" : ""} sur ${p.items.length} n’${n > 1 ? "ont" : "a"} pas pu être supprimé${n > 1 ? "s" : ""}.` : "";
        toast.error(part || reason || "La suppression a échoué.");
      }
      for (const a of new Set(p.items.map((i) => i.agentId))) driveChanged(a);
      // Once the drive is read again, a file recreated under the same name shows.
      const gone = p.items.filter((i) => !failed.includes(i));
      if (gone.length) setTimeout(() => unhide(keysOf(gone)), 5_000);
    },
    [unhide]
  );

  const removeAll = useCallback(
    (items: DeleteItem[], label: string) => {
      if (!items.length) return;
      const id = `${items[0].agentId}:${items[0].path}:${Date.now()}`;
      setHidden((h) => new Set([...h, ...keysOf(items)]));
      pending.current.set(id, { items, timer: setTimeout(() => void run(id), UNDO_MS) });
      toast(`${label} supprimé${/^\d+ /.test(label) ? "s" : ""}`, {
        id,
        duration: UNDO_MS,
        action: {
          label: "Annuler",
          onClick: () => {
            const p = pending.current.get(id);
            if (!p) return;
            clearTimeout(p.timer);
            pending.current.delete(id);
            unhide(keysOf(p.items));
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
        toast.dismiss(id);
        for (const i of p.items)
          void fetch(url(i.agentId, i.path), { method: "DELETE", keepalive: true, credentials: "same-origin" });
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

  return { hidden, remove, removeAll };
}
