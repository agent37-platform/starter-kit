"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { accountTitle } from "@/lib/connection-accounts";
import type { IntegrationConnection, IntegrationToolkit } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ToolLogo } from "./ToolLogo";

export type BrokenGroup = { tool: IntegrationToolkit; total: number; broken: IntegrationConnection[] };

const dateFr = (ms: number | null | undefined): string => {
  if (!ms) return "";
  const d = new Date(ms);
  const year = d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" as const } : {};
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", ...year });
};

/**
 * Every account that no longer works, by tool, checked from the start: the member unchecks the ones to sign in again,
 * then retires the rest in one go (Leslie, 30/11, 1A, maquette « Faire le ménage »).
 */
export function CleanupDialog({
  groups,
  open,
  onOpenChange,
  onRemove,
}: {
  groups: BrokenGroup[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Retires these accounts; throws to keep the window open on a failure. */
  onRemove: (ids: string[]) => Promise<void>;
}) {
  const all = useMemo(() => groups.flatMap((g) => g.broken.map((c) => c.id)), [groups]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(all));
  const [busy, setBusy] = useState(false);
  // Everything is checked when the window OPENS, and only then: a refresh of the page while it is open (back on the
  // tab, an instance event) recomputes `all` but never rechecks an account the member unchecked (Sélim, #215).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) setPicked(new Set(all));
    wasOpen.current = open;
  }, [open, all]);
  // What is checked AND still broken: an account fixed meanwhile drops out, a new one stays unchecked.
  const chosen = useMemo(() => all.filter((id) => picked.has(id)), [all, picked]);
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const everything = chosen.length === all.length && all.length > 0;

  async function remove() {
    setBusy(true);
    try {
      await onRemove(chosen);
      onOpenChange(false);
    } catch {
      // The refusal is shown by onRemove; the window stays for another try.
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent
        className={cn(
          "flex max-h-[84vh] flex-col gap-0 p-0 sm:max-w-[560px] sm:rounded-3xl",
          "max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[92vh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[22px]"
        )}
      >
        <div className="px-6 pb-3 pt-6 pr-14">
          <DialogTitle className="text-[20px] font-bold leading-tight text-ink">Faire le ménage</DialogTitle>
          <DialogDescription className="mt-1 text-[14px] text-ink-2">Ces comptes ne marchent plus. Décochez ceux que vous voulez reconnecter.</DialogDescription>
        </div>
        <label className="flex cursor-pointer items-center justify-between gap-3 border-y border-line px-6 py-2.5 text-[14px]">
          <span className="flex items-center gap-3 font-semibold text-ink">
            <input
              type="checkbox"
              className="size-5 accent-brand"
              checked={everything}
              onChange={() => setPicked(everything ? new Set() : new Set(all))}
            />
            Tout sélectionner
          </span>
          <span className="text-ink-2">
            {chosen.length} sur {all.length}
          </span>
        </label>
        <div className="flex-1 overflow-y-auto px-6">
          {groups.map(({ tool, total, broken }) => (
            <div key={tool.slug} className="border-t border-line py-2 first:border-0">
              <p className="flex items-center gap-2 pt-1 text-[14px] font-semibold text-ink">
                <ToolLogo logo={tool.logo} name={tool.name} className="size-6" imgClassName="size-4" />
                {tool.name}
                <span className="font-normal text-ink-3">
                  {broken.length} sur {total}
                </span>
              </p>
              <ul>
                {broken.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-3 py-2.5">
                      <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-ink">{accountTitle(c, broken.indexOf(c))}</span>
                        <span className="flex flex-wrap items-center gap-x-2 text-[13px] text-ink-3">
                          {dateFr(c.createdAt) && <span>Ajouté le {dateFr(c.createdAt)}</span>}
                          <span className="rounded-full bg-coral-pale px-2 py-0.5 text-[11px] font-semibold text-coral-ink">À reconnecter</span>
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-line px-6 py-4">
          <p className="mb-3 text-[13px] text-ink-3">Vos Experts n’auront plus accès à ces comptes. Vous pourrez les reconnecter quand vous voulez.</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Annuler
            </Button>
            <Button variant="destructive" onClick={remove} disabled={busy || chosen.length === 0}>
              {busy && <Loader2 className="animate-spin" />}
              {chosen.length > 1 ? `Retirer les ${chosen.length} comptes` : chosen.length === 1 ? "Retirer le compte" : "Aucun compte coché"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
