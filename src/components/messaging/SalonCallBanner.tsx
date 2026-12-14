"use client";

import { useState } from "react";
import { ExternalLink, Loader2, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { ApiFetchError, apiFetch } from "@/lib/api";
import { salonPath } from "@/lib/api-paths";
import type { CallBotState } from "@/lib/salon-calls/bots";
import type { CallView } from "@/lib/salon-calls/view";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { usePoll } from "@/components/usePoll";

// « Appel en cours » au-dessus d'un salon : le lien de la réunion, chaque Expert appelé avec où il en est et
// « Faire sortir », puis « Terminer l'appel ». Disparaît quand tous les Experts sont sortis.

const POLL_MS = 20_000;

const CALL_BOT_LABEL: Record<CallBotState, string> = {
  arriving: "Arrive",
  waiting: "En salle d’attente",
  present: "Présent",
  gone: "Sorti",
};

export function SalonCallBanner({ salon, ticket, onLive }: { salon: string; ticket: string; /** The meeting's link while the call is under way, null once over. */ onLive: (link: string | null) => void }) {
  const [view, setView] = useState<CallView | null>(null);
  const [ended, setEnded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const shown = (v: CallView) => {
    setView(v);
    if (v.over) setEnded(true);
    onLive(v.over ? null : v.link);
  };

  usePoll(
    async () => {
      try {
        shown(await apiFetch<CallView>(salonPath(salon, "appel/etat"), { method: "POST", body: JSON.stringify({ ticket }) }));
      } catch (e) {
        if (!(e instanceof ApiFetchError && e.status === 404)) return;
        setEnded(true);
        onLive(null);
      }
    },
    { everyMs: POLL_MS, enabled: !ended },
  );

  async function act(action: "sortir" | "terminer", bot?: { id: string; name: string }) {
    if (action === "terminer" && !window.confirm("Faire sortir tous les Experts de la réunion ? La réunion continue pour les personnes.")) return;
    setBusy(bot?.id ?? action);
    try {
      shown(
        await apiFetch<CallView>(
          salonPath(salon, `appel/${action}`),
          { method: "POST", body: JSON.stringify(bot ? { ticket, bot: bot.id } : { ticket }) },
          action === "sortir" ? `${bot?.name ?? "L’Expert"} n’a pas pu sortir` : "L’appel n’a pas pu être terminé",
        ),
      );
      toast.success(action === "sortir" ? `${bot?.name} sort de la réunion.` : "Les Experts sortent de la réunion.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (ended || !view) return null;
  const inCall = view.bots.filter((b) => b.state !== "gone");
  return (
    <div role="status" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-tint px-4 py-2.5 sm:px-5">
      <span className="flex items-center gap-1.5 text-[13px] font-semibold text-brand-ink">
        <Phone className="size-4" /> Appel en cours
      </span>
      <a href={view.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-ink underline-offset-2 hover:underline">
        Rejoindre <ExternalLink className="size-3.5" />
      </a>
      <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {view.bots.map((b) => (
          <li key={b.id} className={cn("flex items-center gap-1 rounded-full border border-line bg-surface py-0.5 pl-2.5 text-[12.5px]", b.state === "gone" ? "pr-2.5 text-ink-3" : "pr-0.5 text-ink")}>
            <span className="font-semibold">{b.name}</span>
            <span className="text-ink-3">· {CALL_BOT_LABEL[b.state]}</span>
            {b.state !== "gone" &&
              (busy === b.id ? (
                <Loader2 className="mx-1.5 size-3.5 animate-spin text-ink-3" />
              ) : (
                <button type="button" onClick={() => void act("sortir", b)} disabled={busy !== null} aria-label={`Faire sortir ${b.name}`} title="Faire sortir" className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-soft hover:text-ko">
                  <X className="size-3.5" />
                </button>
              ))}
          </li>
        ))}
      </ul>
      {view.notes?.state === "failed" && (
        <p className="w-full text-[12.5px] text-ko" title={view.notes.problem ?? undefined}>
          {view.notes.name} n’a pas pu rejoindre l’appel : pas de compte rendu.
        </p>
      )}
      {inCall.length > 0 && (
        <Button type="button" size="sm" variant="outline" onClick={() => void act("terminer")} disabled={busy !== null}>
          {busy === "terminer" && <Loader2 className="animate-spin" />} Terminer l’appel
        </Button>
      )}
    </div>
  );
}
