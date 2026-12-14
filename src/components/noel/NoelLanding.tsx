"use client";

import { useState } from "react";
import type { CoffretCard } from "@/lib/coffret";
import { NoelRegister } from "./NoelRegister";
import { NoelReturnForm } from "./NoelReturnForm";
import { ExpertCard, GOLD, NoelHeading, NoelShell } from "./NoelShell";

const SWITCH = "min-h-11 text-center text-[15px] font-semibold text-[#F3E3AE] underline-offset-4 hover:underline";

// L'entrée du coffret. Avec une carte (`/noel/<expert>`) : l'Expert se présente, puis l'inscription.
// Sans (`/noel`) : « Déjà inscrit ? » (nom + entreprise), ou l'inscription. `notice` : pourquoi un lien n'a pas ouvert.
export function NoelLanding({ card, photoUrl = null, notice = null }: { card?: CoffretCard; photoUrl?: string | null; notice?: string | null }) {
  const [register, setRegister] = useState(Boolean(card));
  return (
    <NoelShell>
      {notice && <p role="status" className="rounded-2xl bg-white/10 px-4 py-3 text-[15px]">{notice}</p>}
      {card && (
        <ExpertCard expert={card} photoUrl={photoUrl}>
          <p className="mt-4 text-[15px] leading-relaxed text-white/85">« {card.intro} »</p>
        </ExpertCard>
      )}
      {register ? (
        <>
          <NoelHeading title="Inscris-toi">6 Experts offerts à ton entreprise. Ton lien d’accès part aussitôt par e-mail.</NoelHeading>
          <NoelRegister />
          {card ? <a href="/noel" className={SWITCH}>Déjà inscrit ?</a> : <button type="button" onClick={() => setRegister(false)} className={SWITCH}>Déjà inscrit ?</button>}
        </>
      ) : (
        <>
          <NoelHeading title="Retrouve tes Experts">Déjà inscrit ? Tape ton nom et celui de ton entreprise.</NoelHeading>
          <NoelReturnForm onRegister={() => setRegister(true)} />
          <button type="button" onClick={() => setRegister(true)} className={SWITCH}>Pas encore inscrit ? Inscris-toi</button>
        </>
      )}
      <p className={`text-center text-[12px] ${GOLD} opacity-80`}>Yelema · Coffret de Noël 2026</p>
    </NoelShell>
  );
}
