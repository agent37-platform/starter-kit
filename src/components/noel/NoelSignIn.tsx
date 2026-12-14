"use client";

import { useEffect, useRef, useState } from "react";
import { wipeDevice } from "@/lib/device-cache-client";
import { within } from "@/lib/first-screen";
import { GHOST_LINK, GOLD, GOLD_BUTTON, INPUT, NoelHeading, NoelShell } from "./NoelShell";

// Retrouver son Expert sans la carte : son e-mail, puis le lien reçu. Le lien est consommé par un POST de cette page,
// jamais par la simple ouverture de l'adresse (les antivirus de messagerie l'ouvrent avant la personne).

const OFFLINE = "Connexion impossible. Vérifie ton réseau, puis réessaie.";

export function NoelSignIn({ link }: { link: { tokenHash: string; type: string } | null }) {
  const [step, setStep] = useState<"form" | "sent" | "opening" | "expired">(link ? "opening" : "form");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const used = useRef(false);

  useEffect(() => {
    if (!link || used.current) return;
    used.current = true;
    void (async () => {
      try {
        // Le compte précédent ne laisse rien sur l'appareil avant que celui-ci ouvre sa session.
        await within(wipeDevice(), 1_000);
        const res = await fetch("/noel/connexion/lien", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(link), cache: "no-store" });
        if (res.ok) return window.location.replace("/noel/connexion");
        setStep("expired");
      } catch {
        setError(OFFLINE);
        setStep("expired");
      }
    })();
  }, [link]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Indique l’adresse e-mail donnée à l’activation de ta carte.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/noel/connexion/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim() }), cache: "no-store" });
      if (res.ok) return setStep("sent");
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setError(data.error?.message ?? "La demande n’a pas pu partir. Réessaie dans un instant.");
    } catch {
      setError(OFFLINE);
    } finally {
      setBusy(false);
    }
  }

  return (
    <NoelShell>
      {step === "opening" && (
        <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-2xl bg-white/5 px-4 py-4">
          <span aria-hidden className="size-5 shrink-0 animate-spin rounded-full border-2 border-[#E8C766] border-t-transparent" />
          <p className="text-[16px]">On t’ouvre ton Expert…</p>
        </div>
      )}
      {step === "sent" && <NoelHeading title="Regarde tes e-mails">Si cette adresse a une carte du coffret, un lien vient de partir. Ouvre-le sur ce téléphone : il t’amène directement chez ton Expert.</NoelHeading>}
      {(step === "form" || step === "expired") && (
        <>
          <NoelHeading title="Retrouver mon Expert">
            {step === "expired" ? "Ce lien a expiré ou a déjà servi. Demande-en un nouveau." : "Tu peux aussi rescanner ta carte. Sinon, reçois un lien par e-mail."}
          </NoelHeading>
          <form onSubmit={send} noValidate className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="noel-signin-email" className="text-[14px] font-semibold">Ton adresse e-mail</label>
              <input
                id="noel-signin-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "noel-signin-error" : undefined}
                className={INPUT}
              />
            </div>
            {error && <p id="noel-signin-error" role="alert" className="rounded-2xl bg-[#B42318]/25 px-4 py-3 text-[14px]">{error}</p>}
            <button type="submit" disabled={busy} className={GOLD_BUTTON}>{busy ? "Envoi…" : "Recevoir mon lien"}</button>
          </form>
        </>
      )}
      {step === "sent" && <button type="button" onClick={() => setStep("form")} className={GHOST_LINK}>Changer d’adresse</button>}
      <p className={`text-center text-[12px] ${GOLD} opacity-80`}>Yelema · Coffret de Noël 2026</p>
    </NoelShell>
  );
}
