"use client";

import { useState } from "react";
import { NoelRegister } from "./NoelRegister";
import { NoelReturnForm } from "./NoelReturnForm";
import { NoelHeading, NoelShell } from "./NoelShell";

const SWITCH = "min-h-11 text-center text-[15px] font-semibold text-[#F3E3AE] underline-offset-4 hover:underline";

// `/noel` : « Déjà inscrit ? » (nom + entreprise), ou l'inscription. Les cartes ont leur page (`public/noel/carte/`).
// `notice` : pourquoi un lien n'a pas ouvert.
export function NoelLanding({ notice = null }: { notice?: string | null }) {
  const [register, setRegister] = useState(false);
  return (
    <NoelShell>
      {notice && <p role="status" className="rounded-2xl bg-white/10 px-4 py-3 text-[15px]">{notice}</p>}
      {register ? (
        <>
          <NoelHeading title="Inscris-toi">6 Experts offerts à ton entreprise. Ton lien d’accès part aussitôt par e-mail.</NoelHeading>
          <NoelRegister />
          <button type="button" onClick={() => setRegister(false)} className={SWITCH}>Déjà inscrit ?</button>
        </>
      ) : (
        <>
          <NoelHeading title="Retrouve tes Experts">Déjà inscrit ? Tape ton nom et celui de ton entreprise.</NoelHeading>
          <NoelReturnForm onRegister={() => setRegister(true)} />
          <button type="button" onClick={() => setRegister(true)} className={SWITCH}>Pas encore inscrit ? Inscris-toi</button>
        </>
      )}
    </NoelShell>
  );
}
