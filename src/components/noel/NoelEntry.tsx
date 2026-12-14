"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { activatedView, cardView, POLL_DEADLINE_MS, POLL_MS, retryable, sessionOutcome, stepOf, type CardView } from "@/lib/coffret";
import { wipeDevice } from "@/lib/device-cache-client";
import { within } from "@/lib/first-screen";
import { ExpertCard, GOLD, GOLD_BUTTON, NoelHeading, NoelShell } from "./NoelShell";

// Un code, de l'arrivée à la conversation, sans rien demander : l'accès s'ouvre, l'Expert se prépare, la session s'ouvre.
// Le navigateur ne parle qu'aux routes `/noel/c/<code>/*` de ce site ; le back-office reste derrière le serveur.

type Step = "opening" | "waiting" | "ended" | "error" | "timeout";
type Answer = { status: number; code: string | null; message?: string; data: unknown };

async function call(url: string, post?: boolean): Promise<Answer> {
  // Corps JSON vide : les routes du coffret refusent toute autre écriture (garde de même origine).
  const res = await fetch(url, post ? { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store" } : { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
  return { status: res.status, code: data.error?.code ?? null, message: data.error?.message, data };
}

const OFFLINE = "Connexion impossible. Vérifie ton réseau, puis réessaie.";

export function NoelEntry({ code, initial, hasSession, photoUrl }: { code: string; initial: CardView; hasSession: boolean; photoUrl: string | null }) {
  const here = `/noel/c/${code}`;
  const [view, setView] = useState(initial);
  const [step, setStep] = useState<Step>(stepOf(initial, hasSession) === "waiting" ? "waiting" : "opening");
  const [error, setError] = useState<{ message: string; retry: boolean } | null>(null);
  const started = useRef(false);
  const name = view.expert.name;

  // L'Expert prêt : la session de ce navigateur, sinon celle que le code ouvre.
  const ready = useCallback(async (): Promise<boolean> => {
    if (!hasSession) {
      // Le compte précédent ne laisse rien sur l'appareil avant que celui-ci ouvre sa session.
      await within(wipeDevice(), 1_000);
      const r = await call(`${here}/session`, true);
      const outcome = sessionOutcome(r.status, r.code);
      if (outcome === "wait") return false;
      if (outcome === "ended") return setStep("ended"), true;
      if (outcome === "retry") return setError({ message: r.message ?? OFFLINE, retry: true }), setStep("error"), true;
    }
    window.location.assign(here);
    return true;
  }, [hasSession, here]);

  const open = useCallback(async () => {
    setError(null);
    try {
      const r = await call(`${here}/activate`, true);
      if (r.status === 200) {
        setView(activatedView(r.data));
        return setStep("waiting");
      }
      if (r.status === 410) return window.location.assign(here);
      setError({ message: r.message ?? "Ton Expert n’a pas pu s’ouvrir. Réessaie dans un instant.", retry: retryable(r.status, r.code) });
      setStep("error");
    } catch {
      setError({ message: OFFLINE, retry: true });
      setStep("error");
    }
  }, [here]);

  const retry = () => {
    started.current = false;
    setStep("opening");
  };

  // Un code neuf s'ouvre de lui-même, une seule fois par page.
  useEffect(() => {
    if (step !== "opening" || started.current) return;
    started.current = true;
    void open();
  }, [step, open]);

  useEffect(() => {
    if (step !== "waiting") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const until = Date.now() + POLL_DEADLINE_MS;
    const tick = async () => {
      try {
        const r = await call(`${here}/state`);
        if (stop) return;
        if (r.status === 200) {
          const v = cardView(r.data);
          setView(v);
          if (v.state === "closed" || v.state === "void") return window.location.assign(here);
          if (v.state === "active" && v.ready && (await ready())) return;
        }
      } catch {}
      if (stop) return;
      if (Date.now() > until) return setStep("timeout");
      timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, 0);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [step, here, ready]);

  return (
    <NoelShell>
      {step === "opening" || step === "waiting" ? (
        <>
          <ExpertCard expert={view.expert} photoUrl={photoUrl} />
          <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-4">
            <span aria-hidden className="size-5 shrink-0 animate-spin rounded-full border-2 border-[#E8C766] border-t-transparent" />
            <p className="text-[16px]">{view.ready ? `On t’ouvre ${name}…` : `${name} prépare ton espace…`}</p>
          </div>
          {!view.ready && <p className="text-[14px] text-white/70">Cela prend en général moins d’une minute. Garde cette page ouverte.</p>}
        </>
      ) : null}
      {step === "error" && error && (
        <>
          <NoelHeading title="Un instant">{error.message}</NoelHeading>
          {error.retry && <button type="button" onClick={retry} className={GOLD_BUTTON}>Réessayer</button>}
        </>
      )}
      {step === "ended" && <NoelHeading title={`Tes 10 jours avec ${name} sont terminés`}>Merci d’avoir découvert {name} avec le coffret de Noël Yelema.</NoelHeading>}
      {step === "timeout" && (
        <>
          <NoelHeading title="Encore un instant">{name} met plus de temps que prévu à préparer ton espace.</NoelHeading>
          <button type="button" onClick={() => setStep("waiting")} className={GOLD_BUTTON}>Réessayer</button>
        </>
      )}
      <p className={`text-center text-[12px] ${GOLD} opacity-80`}>Yelema · Coffret de Noël 2026</p>
    </NoelShell>
  );
}
