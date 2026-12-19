"use client";

import { useState } from "react";
import { wipeDevice } from "@/lib/device-cache-client";
import { within } from "@/lib/first-screen";
import { checkReturning, LIMITS } from "@/lib/coffret";
import { GOLD_BUTTON, INPUT } from "./NoelShell";

// « Déjà inscrit ? » : son nom et celui de son entreprise rouvrent la session ; personne inscrite à ce nom → l'inscription.
export function NoelReturnForm({ onRegister }: { onRegister: () => void }) {
  const [f, setF] = useState({ lastName: "", company: "" });
  const [error, setError] = useState<{ message: string; register: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    const checked = checkReturning(f);
    if (!checked.ok) return setError({ message: checked.message, register: false });
    setBusy(true);
    setError(null);
    try {
      await within(wipeDevice(), 1_000);
      const res = await fetch("/noel/entrer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(checked.value), cache: "no-store" });
      if (res.ok) return window.location.assign("/");
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
      setError({ message: body.error?.message ?? "Le service est momentanément indisponible. Réessaie dans un instant.", register: body.error?.code === "not_registered" });
    } catch {
      setError({ message: "Connexion perdue. Réessaie dans un instant.", register: false });
    }
    setBusy(false);
  }
  const input = (k: keyof typeof f, label: string, auto: string, max: number) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`back-${k}`} className="text-[14px] font-semibold">{label}</label>
      <input id={`back-${k}`} value={f[k]} onChange={(e) => setF((v) => ({ ...v, [k]: e.target.value }))} autoComplete={auto} maxLength={max} aria-invalid={Boolean(error)} aria-describedby={error ? "back-error" : undefined} className={INPUT} />
    </div>
  );
  return (
    <form onSubmit={(e) => void go(e)} noValidate className="flex flex-col gap-4">
      {input("lastName", "Ton nom (ou ton prénom et ton nom)", "name", LIMITS.name)}
      {input("company", "Ton entreprise", "organization", LIMITS.company)}
      <button type="submit" disabled={busy} className={GOLD_BUTTON}>{busy ? "Ouverture…" : "Entrer"}</button>
      {error && (
        <div id="back-error" role="alert" className="flex flex-col gap-2 rounded-2xl bg-[#B42318]/25 px-4 py-3 text-[14px]">
          <p>{error.message}</p>
          {error.register && <button type="button" onClick={onRegister} className="self-start font-semibold text-[#F3E3AE] underline underline-offset-4">M’inscrire</button>}
        </div>
      )}
    </form>
  );
}
