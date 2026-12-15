"use client";

import Link from "next/link";
import { Loader2, Sparkles } from "lucide-react";
import { frequencyLabel } from "@/lib/routines";
import type { Recipe, RecipeNeed, RecipeOffer } from "@/lib/routine-recipes";
import { Button } from "@/components/ui/button";

const NEED_LABELS: Record<RecipeNeed, string> = { mail: "messagerie", agenda: "agenda" };

// « Routines prêtes à activer » : one card per recipe, « Activer » in one click, « Personnaliser » to change the hour first.
export function RoutineRecipes({
  offers,
  missing,
  busyId,
  onActivate,
  onCustomize,
}: {
  offers: RecipeOffer[];
  missing: Recipe[];
  busyId: string | null;
  onActivate: (offer: RecipeOffer) => void;
  onCustomize: (offer: RecipeOffer) => void;
}) {
  if (!offers.length && !missing.length) return null;
  return (
    <section className="mt-5" aria-label="Routines prêtes à activer">
      <p className="mb-2 text-[12px] font-bold uppercase tracking-wider text-ink-3">Routines prêtes à activer</p>
      {offers.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          {offers.map((o) => {
            const busy = busyId === o.recipe.id || (o.routine !== null && busyId === o.routine.id);
            return (
              <div key={o.recipe.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-card px-4 py-3.5">
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-tint text-brand-ink max-sm:hidden">
                    <Sparkles className="size-4" />
                  </span>
                  <div className="min-w-0 leading-tight">
                    <p className="text-[14.5px] font-semibold text-ink">{o.recipe.name}</p>
                    <p className="mt-0.5 text-[12.5px] text-ink-3">{o.recipe.description}</p>
                    <p className="mt-1 text-[12px] font-medium text-ink-2">{frequencyLabel(o.schedule)}</p>
                  </div>
                </div>
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => onCustomize(o)}>
                    Personnaliser
                  </Button>
                  <Button size="sm" disabled={busy} onClick={() => onActivate(o)}>
                    {busy && <Loader2 className="animate-spin" />} Activer
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {missing.length > 0 && (
        <p className="mt-2 text-[12.5px] text-ink-3">
          {missing.map((r) => `${r.name} (${r.needs.map((n) => NEED_LABELS[n]).join(" ou ")})`).join(", ")} : à brancher dans{" "}
          <Link href="/integrations/connecteurs" className="font-semibold text-brand-ink hover:underline">
            Connecteurs
          </Link>
          .
        </p>
      )}
    </section>
  );
}
