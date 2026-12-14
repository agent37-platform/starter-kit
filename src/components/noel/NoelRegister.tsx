"use client";

import { useEffect, useState } from "react";
import { wipeDevice } from "@/lib/device-cache-client";
import { within } from "@/lib/first-screen";
import { checkRegistration, LIMITS } from "@/lib/coffret";
import { GOLD_BUTTON, INPUT } from "./NoelShell";

// L'inscription au scan : la session de l'entreprise s'ouvre tout de suite, le lien personnel part par e-mail.

type Err = { field?: string; message: string } | null;
const FIELDS = [
  { k: "firstName", label: "Prénom", auto: "given-name", max: LIMITS.name },
  { k: "lastName", label: "Nom", auto: "family-name", max: LIMITS.name },
  { k: "email", label: "E-mail", auto: "email", max: 254, type: "email" },
  { k: "company", label: "Entreprise", auto: "organization", max: LIMITS.company },
  { k: "jobTitle", label: "Poste (facultatif)", auto: "organization-title", max: LIMITS.jobTitle },
  { k: "phone", label: "Téléphone (facultatif)", auto: "tel", max: LIMITS.phone, type: "tel" },
] as const;
type Key = (typeof FIELDS)[number]["k"];

export function NoelRegister() {
  const [f, setF] = useState<Record<Key, string>>({ firstName: "", lastName: "", email: "", company: "", jobTitle: "", phone: "" });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<Err>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (error?.field) document.getElementById(`reg-${error.field}`)?.focus();
  }, [error]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const checked = checkRegistration({ ...f, consent });
    if (!checked.ok) return setError({ field: checked.field, message: checked.message });
    setBusy(true);
    setError(null);
    try {
      // Le compte précédent ne laisse rien sur l'appareil avant que celui-ci ouvre sa session.
      await within(wipeDevice(), 1_000);
      const res = await fetch("/noel/inscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(checked.value), cache: "no-store" });
      if (res.ok) return window.location.assign("/");
      const data = (await res.json().catch(() => ({}))) as { error?: { message?: string; field?: string } };
      setError({ field: data.error?.field, message: data.error?.message ?? "Ton inscription n’a pas pu être envoyée. Réessaie dans un instant." });
    } catch {
      setError({ message: "Connexion impossible. Vérifie ton réseau, puis réessaie." });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
      {FIELDS.map((x) => (
        <div key={x.k} className="flex flex-col gap-1.5">
          <label htmlFor={`reg-${x.k}`} className="text-[14px] font-semibold">{x.label}</label>
          <input id={`reg-${x.k}`} type={"type" in x ? x.type : "text"} autoComplete={x.auto} maxLength={x.max} value={f[x.k]} onChange={(e) => setF((v) => ({ ...v, [x.k]: e.target.value }))} aria-invalid={error?.field === x.k} aria-describedby={error?.field === x.k ? "reg-error" : undefined} className={INPUT} />
        </div>
      ))}
      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px]">
        <input id="reg-consent" type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-invalid={error?.field === "consent"} className="mt-0.5 size-6 shrink-0 accent-[#E8C766]" />
        <span>J’accepte de recevoir mon lien par e-mail. Ces informations servent au coffret de Noël seulement.</span>
      </label>
      {error && <p id="reg-error" role="alert" className="rounded-2xl bg-[#B42318]/25 px-4 py-3 text-[14px]">{error.message}</p>}
      <button type="submit" disabled={busy} className={GOLD_BUTTON}>
        {busy && <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-[#1A1030] border-t-transparent" />}
        {busy ? "Ouverture…" : "Recevoir mes Experts"}
      </button>
    </form>
  );
}
