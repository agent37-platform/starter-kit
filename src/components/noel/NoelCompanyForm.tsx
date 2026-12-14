"use client";

import { useState } from "react";
import { wipeDevice } from "@/lib/device-cache-client";
import { within } from "@/lib/first-screen";
import { GOLD_BUTTON, INPUT } from "./NoelShell";

// « Ton entreprise » : le nom tapé ouvre la session de l'entreprise et mène à ses 6 Experts.
export function NoelCompanyForm() {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim()) return setError("Tape le nom de ton entreprise.");
    setBusy(true);
    setError(null);
    try {
      // Le compte précédent ne laisse rien sur l'appareil avant que celui-ci ouvre sa session.
      await within(wipeDevice(), 1_000);
      const res = await fetch("/noel/entrer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ company: value }), cache: "no-store" });
      if (res.ok) return window.location.assign("/");
      const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      setError(body.error?.message ?? "Le service est momentanément indisponible. Réessaie dans un instant.");
    } catch {
      setError("Connexion perdue. Réessaie dans un instant.");
    }
    setBusy(false);
  }
  return (
    <form onSubmit={(e) => void go(e)} noValidate className="flex flex-col gap-3">
      <label htmlFor="noel-company" className="text-[14px] font-semibold">Ton entreprise</label>
      <input id="noel-company" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="organization" maxLength={120} placeholder="Nom de l’entreprise" aria-invalid={Boolean(error)} aria-describedby={error ? "noel-company-error" : undefined} className={INPUT} />
      <button type="submit" disabled={busy} className={GOLD_BUTTON}>{busy ? "Ouverture…" : "Entrer"}</button>
      {error && <p id="noel-company-error" role="alert" className="text-[14px] text-[#FFB4A8]">{error}</p>}
    </form>
  );
}
