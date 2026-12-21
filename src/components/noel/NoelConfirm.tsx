"use client";

import { useState } from "react";
import { welcomeView, type Welcome } from "@/lib/coffret";
import { GOLD, GOLD_BUTTON, NoelHeading, NoelShell } from "./NoelShell";

// Le lien de l'e-mail : un clic confirme l'adresse (pas l'ouverture seule, qu'un filtre de messagerie peut faire), puis
// les 6 codes s'affichent ; ils partent aussi par e-mail.
export function NoelConfirm({ token }: { token: string }) {
  const [welcome, setWelcome] = useState<Welcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      // Corps JSON : les routes du coffret refusent toute autre écriture (garde de même origine).
      const res = await fetch(`/noel/confirmer/${token}/valider`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      if (res.ok) return setWelcome(welcomeView(data));
      setError(data.error?.message ?? "La confirmation n’a pas abouti. Réessaie dans un instant.");
    } catch {
      setError("Connexion impossible. Vérifie ton réseau, puis réessaie.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <NoelShell>
      {welcome ? (
        <>
          <NoelHeading title={`Bienvenue, ${welcome.firstName}`}>Voici les codes des 6 Experts offerts à {welcome.company}. Nous te les avons aussi envoyés par e-mail.</NoelHeading>
          <ul className="flex flex-col gap-2">
            {welcome.codes.map((c) => (
              <li key={c.code}>
                <a href={`/noel/c/${c.code.replace("-", "")}`} className="flex items-center justify-between gap-3 rounded-2xl border border-[#E8C766]/30 bg-white/5 px-4 py-3 hover:bg-white/10">
                  <span className="min-w-0"><span className="block font-semibold">{c.name}</span><span className="block text-[13px] text-white/70">{c.gift}</span></span>
                  <span className={`font-mono text-[17px] font-bold tracking-widest ${GOLD}`}>{c.code}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="text-[14px] text-white/75">Chaque code ouvre un Expert pendant 10 jours. Garde-le, ou donne-le à un collègue.</p>
        </>
      ) : (
        <>
          <NoelHeading title="Plus qu’un clic">Confirme ton inscription pour recevoir les codes de tes 6 Experts.</NoelHeading>
          {error && <p role="alert" className="rounded-2xl bg-[#B42318]/25 px-4 py-3 text-[14px]">{error}</p>}
          <button type="button" disabled={busy} onClick={() => void confirm()} className={GOLD_BUTTON}>
            {busy && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-[#1A1030] border-t-transparent" />}
            Confirmer et voir mes codes
          </button>
        </>
      )}
    </NoelShell>
  );
}
