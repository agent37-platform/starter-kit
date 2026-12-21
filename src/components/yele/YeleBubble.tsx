"use client";

import { useCoffretMode } from "@/components/noel/useCoffret";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { useCallState } from "@/components/voice/CallProvider";
import { cn } from "@/lib/utils";
import { Portrait } from "./YelePortrait";

// The panel (chat, Markdown) loads on first opening; the pointer on a button starts the download.
const loadPanel = () => import("./YelePanel");
const preload = () => void loadPanel();
const Panel = dynamic(() => loadPanel().then((m) => m.YelePanel), { ssr: false });

// Yélé's bubble, on every screen of the app — only where her profile is installed on the user's
// instance: without it there is no bubble, never a fallback on another profile.
// On a phone, an expert's page has no free corner (the composer fills the width, centred or docked):
// Yélé sits in the top bar instead, and this event opens her.
const OPEN_EVENT = "yelema:open-yele";

// The experts come with the server page, so the bubble is in its HTML before React listens: a tap
// then is lost (3 times out of 3 on Mstudio). It shows only once the page answers.
const noop = () => () => {};
const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

// Evelyne (QA, 03/12) : « depuis je ne vois pas Yélé ». Une bulle la présente une fois par appareil, à côté de son
// rond ; elle part au clic (sur elle ou sur Yélé), avec la croix, ou seule au bout de 12 s, et ne revient plus.
const HINT_KEY = "yelema:yele-vue";
const HINT_MS = 12_000;
// The guided tour (driver.js marks the body) dims and locks the rest of the page: the hint waits until it ends.
const watchBody = (cb: () => void) => {
  const o = new MutationObserver(cb);
  o.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  return () => o.disconnect();
};
const useTouring = () => useSyncExternalStore(watchBody, () => document.body.classList.contains("driver-active"), () => false);
function useFirstHint(ready: boolean): [boolean, () => void] {
  const [shown, setShown] = useState(false);
  const touring = useTouring();
  useEffect(() => {
    if (!ready) return;
    try {
      if (localStorage.getItem(HINT_KEY)) return;
    } catch {
      return;
    }
    const start = setTimeout(() => setShown(true), 1500);
    return () => clearTimeout(start);
  }, [ready]);
  const done = useCallback(() => {
    setShown(false);
    try {
      localStorage.setItem(HINT_KEY, "1");
    } catch {}
  }, []);
  useEffect(() => {
    if (!shown || touring) return;
    const t = setTimeout(done, HINT_MS);
    return () => clearTimeout(t);
  }, [shown, touring, done]);
  return [shown && !touring, done];
}

function YeleHint({ onOpen, onClose, className }: { onOpen: () => void; onClose: () => void; className?: string }) {
  return (
    <div role="status" className={cn("fixed z-50 flex max-w-[260px] items-start gap-1 rounded-2xl border border-line bg-surface py-2.5 pl-3.5 pr-1.5 text-[13.5px] leading-snug text-ink shadow-[0_8px_30px_rgba(0,0,0,0.16)]", className)}>
      <button type="button" onClick={onOpen} className="text-left">
        <span className="font-semibold">Besoin d’aide ? Je suis Yélé.</span>
        <span className="mt-0.5 block text-[12.5px] text-ink-3">Une question sur l’app, un outil à brancher : touchez-moi.</span>
      </button>
      <button type="button" onClick={onClose} aria-label="Fermer" className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-soft hover:text-ink">
        <X className="size-3.5" />
      </button>
    </div>
  );
}

// Pas de Yélé pour les comptes du coffret de Noël (Leslie, 15/12) : les six Experts suffisent pendant le test.
export function YeleTopButton() {
  return useCoffretMode() ? null : <YeleTopButtonInner />;
}

function YeleTopButtonInner() {
  const { companion } = useExpertsContext();
  const hydrated = useHydrated();
  const [hint, hintDone] = useFirstHint(Boolean(companion) && hydrated);
  const open = () => {
    hintDone();
    window.dispatchEvent(new Event(OPEN_EVENT));
  };
  // On a phone Yélé always lives in the top bar: a round fixed in the corner would sit on the buttons
  // of whatever row scrolls under it.
  if (!companion || !hydrated) return null;
  return (
    <>
      <button
        type="button"
        onPointerDown={preload}
        onClick={open}
        aria-label="Ouvrir Yélé, accompagnement"
        className="grid size-11 shrink-0 place-items-center rounded-full sm:hidden"
      >
        <Portrait />
      </button>
      {hint && <YeleHint onOpen={open} onClose={hintDone} className="right-3 top-[68px] sm:hidden" />}
    </>
  );
}

// Pas de Yélé pour les comptes du coffret de Noël (Leslie, 15/12) : les six Experts suffisent pendant le test.
export function YeleBubble() {
  return useCoffretMode() ? null : <YeleBubbleInner />;
}

function YeleBubbleInner() {
  const { companion } = useExpertsContext();
  const [open, setOpen] = useState(false);
  // An expert's workspace keeps its chat composer at the bottom: there the bubble is a round in the
  // corner, beside the composer (which leaves it the room), never on its Envoyer button. On a phone it
  // is in the top bar on every page (YeleTopButton).
  // Échanges has the same composer at the bottom: same round, same room.
  const path = usePathname() ?? "";
  const raised = path.startsWith("/experts/") || path.startsWith("/echanges");
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  // Escape closes the panel, as it closes any window laid over the page.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  // A folded call floats in the same corner on a computer (on a phone it is a strip at the top).
  const { folded } = useCallState();
  const hydrated = useHydrated();
  const [hint, hintDone] = useFirstHint(Boolean(companion) && hydrated);
  if (!companion || !hydrated) return null;
  return (
    <>
      <button
        type="button"
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => {
          hintDone();
          setOpen((o) => !o);
        }}
        aria-label={open ? "Fermer Yélé" : "Ouvrir Yélé, accompagnement"}
        aria-expanded={open}
        className={cn("fixed right-6 z-50 flex items-center gap-2.5 rounded-full border border-line bg-surface p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.16)] transition-transform hover:scale-105", "max-sm:hidden", "bottom-6", folded && "sm:bottom-32", open && "hidden")}
      >
        <Portrait animated={open} />
        {!open && !raised && <span className="hidden pr-3 text-xs font-semibold text-ink sm:inline">Yélé</span>}
      </button>
      {hint && !open && (
        <YeleHint
          onOpen={() => {
            hintDone();
            setOpen(true);
          }}
          onClose={hintDone}
          className={cn("right-6 max-sm:hidden", folded ? "sm:bottom-[188px]" : "bottom-[84px]")}
        />
      )}
      {open && <Panel key={companion.agentId} companion={companion} folded={folded} onClose={() => setOpen(false)} />}
    </>
  );
}
