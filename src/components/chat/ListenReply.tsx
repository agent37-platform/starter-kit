"use client";

import { useState, useSyncExternalStore } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { useExpertsIfAny } from "@/components/experts/ExpertsProvider";

// « Écouter » sous une réponse : le back-office la lit avec la voix de l'expert (MP3). Une lecture à la
// fois ; les derniers MP3 restent en mémoire pour réécouter sans relire ni repayer.

const SILENCE = "data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
const KEPT = 5;
const cache = new Map<string, string>();
let current: { audio: HTMLAudioElement; key: string } | null = null;
let unavailable = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

function stop() {
  current?.audio.pause();
  current = null;
  changed();
}

function keep(key: string, url: string) {
  cache.set(key, url);
  for (const [k, u] of cache) {
    if (cache.size <= KEPT) break;
    cache.delete(k);
    URL.revokeObjectURL(u);
  }
}

async function fetchAudio(text: string, expert: string | null): Promise<string> {
  const key = `${expert ?? ""}|${text}`;
  const known = cache.get(key);
  if (known) return known;
  const res = await fetch("/api/voice/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, expert }) });
  if (!res.ok) {
    const message = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message;
    if (res.status === 404) unavailable = true;
    throw new Error(res.status === 404 ? "La lecture à voix haute n’est pas disponible." : message ?? "La réponse n’a pas pu être lue. Réessayez.");
  }
  const url = URL.createObjectURL(await res.blob());
  keep(key, url);
  return url;
}

export function ListenReply({ text, agentId, profile }: { text: string; agentId: string; profile: string | null }) {
  const experts = useExpertsIfAny();
  const expert = experts.find((e) => e.agentId === agentId && e.profileId === profile)?.catalogueKey ?? null;
  const key = `${expert ?? ""}|${text}`;
  const playing = useSyncExternalStore(subscribe, () => current?.key === key, () => false);
  const off = useSyncExternalStore(subscribe, () => unavailable, () => false);
  const [loading, setLoading] = useState(false);
  if (off) return null;

  async function listen() {
    if (playing) return stop();
    stop();
    // Safari ne joue qu'un son lancé par le geste : l'élément est débloqué ici, avant d'attendre le MP3.
    const audio = new Audio(SILENCE);
    audio.play().catch(() => undefined);
    current = { audio, key };
    setLoading(true);
    try {
      const url = await fetchAudio(text, expert);
      if (current?.audio !== audio) return;
      audio.src = url;
      audio.onended = () => current?.audio === audio && stop();
      changed();
      await audio.play();
    } catch (e) {
      if (current?.audio === audio) stop();
      if (unavailable) changed();
      toast.error(e instanceof Error && e.message ? e.message : "La réponse n’a pas pu être lue. Réessayez.");
    } finally {
      setLoading(false);
    }
  }

  const label = playing ? "Arrêter la lecture" : "Écouter la réponse";
  return (
    <button
      type="button"
      onClick={() => void listen()}
      aria-label={label}
      title={label}
      aria-pressed={playing}
      className="-mb-2 mt-0.5 flex size-11 items-center justify-center rounded-lg text-ink-3 hover:bg-surface hover:text-ink"
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : playing ? <Square className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
    </button>
  );
}
