"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Phone } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { salonPath } from "@/lib/api-paths";
import { ofOwner } from "@/lib/buzz";
import { parseMeetingLink } from "@/lib/meetings/link";
import { MAX_CALL_EXPERTS, notetakerIn, type CallExpert, type CallNotetaker } from "@/lib/salon-calls/experts";
import { OPENER_LABEL, OPENER_OF } from "@/lib/salon-calls/opening";
import type { CallCalendar, LaunchView } from "@/lib/salon-calls/view";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// « Lancer un appel » : les Experts du salon qui rejoignent la réunion, l’Expert qui prend les notes, la réunion (créée dans un agenda
// ou celle du membre, par son lien), puis le lancement.

export type LaunchedCall = LaunchView & { ticket: string };

type MeetingMode = "create" | "existing";

const MEETING_MODES: { mode: MeetingMode; label: string }[] = [
  { mode: "create", label: "Créer une réunion" },
  { mode: "existing", label: "Utiliser ma réunion" },
];

export function SalonCallDialog({ salon, nom, experts, over, keys, live, onClose, onLaunched }: {
  salon: string;
  nom: string;
  experts: CallExpert[];
  over: number;
  /** The salon's relay keys, as this browser reads them. */
  keys: string[];
  /** The meeting of the call under way in the salon: joined, not launched again. */
  live: string | null;
  onClose: () => void;
  onLaunched: (call: LaunchedCall) => Promise<void>;
}) {
  const [calendars, setCalendars] = useState<CallCalendar[] | null>(null);
  const [notes, setNotes] = useState<CallNotetaker | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [mode, setMode] = useState<MeetingMode>("create");
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (live) return;
    let stop = false;
    apiFetch<{ calendars: CallCalendar[]; notes: CallNotetaker | null }>(salonPath(salon, "appel"), undefined, "Vos agendas sont indisponibles").then(
      (r) => {
        if (stop) return;
        setCalendars(r.calendars);
        setNotes(r.notes);
        setAccount(r.calendars.length === 1 ? r.calendars[0].account : null);
        if (!r.calendars.length) setMode("existing");
      },
      (e: Error) => !stop && setError(e.message),
    );
    return () => {
      stop = true;
    };
  }, [salon, live]);

  async function launch() {
    const existing = mode === "existing" ? parseMeetingLink(link) : null;
    if (mode === "existing" && !existing) return setError("Collez le lien d’une réunion Google Meet ou Microsoft Teams.");
    if (mode === "create" && !account) return setError("Choisissez l’agenda qui crée la réunion.");
    setBusy(true);
    setError(null);
    // A created meeting: a tab opened on the click (a tab opened after the wait is blocked), sent to the meeting once it exists.
    const tab = existing ? null : window.open("about:blank", "_blank");
    if (tab) {
      tab.opener = null;
      tab.document.title = "Appel";
      tab.document.body.textContent = "Création de la réunion…";
    }
    const body = existing ? { cles: keys, lien: existing.url } : { cles: keys, account };
    let call: LaunchedCall;
    try {
      call = await apiFetch<LaunchedCall>(salonPath(salon, "appel"), { method: "POST", body: JSON.stringify(body) }, "L’appel n’a pas pu être lancé");
    } catch (e) {
      tab?.close();
      setError((e as Error).message);
      setBusy(false);
      return;
    }
    if (tab && /^https:\/\//.test(call.link)) tab.location.href = call.link;
    else tab?.close();
    try {
      await onLaunched(call);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const chosen = calendars?.find((c) => c.account === account) ?? null;

  if (live) {
    return (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-lg">
          <DialogHeader className="text-left">
            <DialogTitle className="font-display text-xl font-bold text-ink">Appel en cours</DialogTitle>
            <DialogDescription>Un appel est déjà en cours dans « {nom} ». Rejoignez-le, ou terminez-le depuis le bandeau du salon avant d’en lancer un autre.</DialogDescription>
          </DialogHeader>
          <Button asChild className="self-end">
            <a href={live} target="_blank" rel="noopener noreferrer" onClick={onClose}>
              <ExternalLink /> Rejoindre l’appel
            </a>
          </Button>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="font-display text-xl font-bold text-ink">Lancer un appel</DialogTitle>
          <DialogDescription>
            {mode === "create" ? `La réunion est créée dans votre agenda et son lien est posté dans « ${nom} ».` : `Les Experts rejoignent votre réunion et son lien est posté dans « ${nom} ».`}
          </DialogDescription>
        </DialogHeader>
        <section aria-label="Experts de l’appel" className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold text-ink-2">Experts qui rejoignent l’appel</h3>
          {experts.length === 0 ? (
            <p className="text-sm text-ink-3">Aucun Expert dans ce salon.</p>
          ) : (
            <ul className="overflow-hidden rounded-card border border-line">
              {experts.map((e) => (
                <li key={`${e.membre}-${e.profil}`} className="border-b border-line px-3.5 py-2.5 text-sm last:border-0">
                  <span className="font-semibold text-ink">{e.name}</span>
                  {e.owner && <span className="text-ink-3"> · {ofOwner(e.owner)}</span>}
                </li>
              ))}
            </ul>
          )}
          {over > 0 && (
            <p className="text-[13px] text-ink-3">
              {over} autre{over > 1 ? "s" : ""} Expert{over > 1 ? "s" : ""} ne {over > 1 ? "viendront" : "viendra"} pas : {MAX_CALL_EXPERTS} par appel au plus.
            </p>
          )}
          {experts.length > 0 && <p className="text-[13px] text-ink-3">Un Expert parle quand on dit son nom, jamais pendant qu’une personne parle.</p>}
        </section>
        {calendars !== null && (
          <section aria-label="Compte rendu" className="flex flex-col gap-2">
            <h3 className="text-[13px] font-semibold text-ink-2">Compte rendu</h3>
            <p className="text-sm text-ink-2">
              {notes
                ? notetakerIn(experts, notes)
                  ? `${notes.name} répond quand on dit son nom, prend les notes et fait le compte rendu, comme pour vos autres réunions.`
                  : `${notes.name} rejoint l’appel dès qu’un Expert y est entré, prend les notes et fait le compte rendu, comme pour vos autres réunions.`
                : "Vous n’avez pas d’Expert qui prend les notes : l’appel n’aura pas de compte rendu."}
            </p>
          </section>
        )}
        <section aria-label="Réunion" className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold text-ink-2">Réunion</h3>
          <div role="radiogroup" aria-label="Réunion" className="grid grid-cols-2 gap-1.5">
            {MEETING_MODES.map((m) => (
              <button
                key={m.mode}
                type="button"
                role="radio"
                aria-checked={mode === m.mode}
                disabled={busy}
                onClick={() => {
                  setMode(m.mode);
                  setError(null);
                }}
                className={cn("min-h-10 rounded-xl border px-3.5 text-sm font-semibold", mode === m.mode ? "border-brand bg-tint text-brand-ink" : "border-line text-ink-2 hover:bg-soft")}
              >
                {m.label}
              </button>
            ))}
          </div>
          {mode === "existing" && (
            <>
              <Input
                type="url"
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                value={link}
                onChange={(e) => setLink(e.target.value)}
                disabled={busy}
                placeholder="Lien Google Meet ou Teams"
                aria-label="Lien de la réunion"
              />
              {experts.length > 0 && <p className="text-[13px] text-ink-3">Les Experts attendront que vous les admettiez dans la réunion.</p>}
            </>
          )}
        </section>
        {mode === "create" && (
          <section aria-label="Agenda" className="flex flex-col gap-2">
            <h3 className="text-[13px] font-semibold text-ink-2">Agenda</h3>
            {calendars === null && !error && <Loader2 className="size-4 animate-spin text-ink-3" aria-label="Chargement" />}
            {calendars?.length === 0 && (
              <p className="rounded-xl bg-soft px-4 py-3 text-sm text-ink-2">
                Connectez Google Agenda ou Outlook pour lancer un appel.{" "}
                <Link href="/integrations/connecteurs" onClick={onClose} className="font-semibold text-ink underline-offset-2 hover:underline">
                  Connecteurs
                </Link>
              </p>
            )}
            {calendars && calendars.length > 0 && (
              <div role="radiogroup" aria-label="Agenda" className="flex flex-col gap-1.5">
                {calendars.map((c) => (
                  <button
                    key={c.account}
                    type="button"
                    role="radio"
                    aria-checked={account === c.account}
                    onClick={() => setAccount(c.account)}
                    className={cn("flex min-h-10 items-center gap-2 rounded-xl border px-3.5 text-left text-sm", account === c.account ? "border-brand bg-tint text-brand-ink" : "border-line text-ink-2 hover:bg-soft")}
                  >
                    <span className="font-semibold">{c.label}</span>
                    {c.email && <span className="truncate text-ink-3">{c.email}</span>}
                    <span className="ml-auto text-[12px] text-ink-3">{c.toolkit === "outlook" ? "Teams" : "Meet"}</span>
                  </button>
                ))}
              </div>
            )}
            {chosen && experts.length > 0 && (
              <p className="text-[13px] text-ink-3">
                {chosen.opens ? (
                  "Les Experts entrent sans être admis : toute personne qui a le lien de la réunion entre aussi sans attendre."
                ) : (
                  <>
                    Les Experts attendront que vous les admettiez dans la réunion. Pour qu’ils entrent seuls, connectez {OPENER_LABEL[OPENER_OF[chosen.toolkit]]} dans{" "}
                    <Link href="/integrations/connecteurs" onClick={onClose} className="font-semibold text-ink underline-offset-2 hover:underline">
                      Connecteurs
                    </Link>
                    .
                  </>
                )}
              </p>
            )}
          </section>
        )}
        {error && <p role="alert" className="rounded-xl bg-ko-pale px-4 py-3 text-sm text-ko">{error}</p>}
        <Button type="button" onClick={() => void launch()} disabled={busy || (mode === "create" ? !calendars?.length : !link.trim())} className="self-end">
          {busy ? <Loader2 className="animate-spin" /> : <Phone />} Lancer l’appel
        </Button>
      </DialogContent>
    </Dialog>
  );
}
