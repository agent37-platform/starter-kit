// How long « Son ordinateur » waits for a first picture before saying it does not answer. A screen that has sent
// nothing after 20 s is stuck; the first opening of the session, or an instance asleep or starting, may take a minute.
export type ScreenWait = "first" | "waking" | null;

const WAKING = new Set(["sleeping", "waking", "starting", "restarting", "provisioning", "updating"]);

export function screenWait(firstInSession: boolean, liveStatus: string | null | undefined): ScreenWait {
  if (WAKING.has(liveStatus ?? "")) return "waking";
  return firstInSession ? "first" : null;
}

export const screenWaitMs = (wait: ScreenWait): number => (wait ? 90_000 : 20_000);

export const SCREEN_WAIT_TEXT: Record<"first" | "waking" | "usual", string> = {
  first: "Premier démarrage : jusqu’à une minute.",
  waking: "L’ordinateur se réveille : jusqu’à une minute.",
  usual: "Quelques secondes.",
};
