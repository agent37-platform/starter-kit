import { offeredModel, sameOfferedModel } from "../../lib/offered-models.ts";
import { findModel, type ChatSettings, type ModelGroup } from "./types.ts";

// The model and effort last chosen, kept from one screen to the next: the home's chat bar, an Expert's and the
// chat d'entreprise show the same choice. Kept by the account (web and mobile), cached here; a model Yelema no
// longer offers reads as the default, one an Expert does not offer is dropped by `rememberedFor`.
const KEY = "yelema.chat-reglages";
const EVENT = "yelema:chat-reglages";
const NONE: ChatSettings = { model: null, provider: null, reasoningEffort: null };

/** Agent37's managed model (`default`, `custom:agent37`): an instance's last resort while its Claude accounts are paused. */
export const isFallbackModel = (model: string | null | undefined, provider?: string | null): boolean =>
  model === "default" || /agent37/i.test(provider ?? "") || /agent37/i.test(model ?? "");

/** The model fields of a turn's body. `yelemaModelExplicit` only for a model picked in the menu for this turn: the
 *  worker (yelema-hermes A1) then keeps it as is, while a remembered fallback starts on the instance's primary. */
export function turnModelFields(s: Partial<ChatSettings> & { modelExplicit?: boolean }): Record<string, string | true | undefined> {
  return {
    model: s.model ?? undefined,
    provider: s.provider ?? undefined,
    reasoning_effort: s.reasoningEffort ?? undefined,
    yelemaModelExplicit: s.modelExplicit && s.model ? true : undefined,
  };
}

/** A turn in a conversation: its own model unless changed in it (`chosenHere`), even one Yelema no longer
 *  offers; the last menu choice only opens new conversations. Switching mid-conversation re-sends the whole context.
 *  A fallback, or a model missing from the member's list (`offered`), is never re-sent: the instance's primary returns. */
export function conversationSettings(
  s: ChatSettings,
  own: { model: string; provider: string | null } | null,
  chosenHere: boolean,
  offered?: (model: string) => boolean
): ChatSettings {
  const keep = own && !chosenHere && !isFallbackModel(own.model, own.provider) && (!offered || offered(own.model));
  return keep ? { ...s, model: own.model, provider: own.provider } : s;
}

export function rememberedSettings(): ChatSettings {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v !== "object") return NONE;
    const s: ChatSettings = { ...NONE, ...v };
    return offeredModel(s.model) && !isFallbackModel(s.model, s.provider) ? s : { ...s, model: null, provider: null };
  } catch {
    return NONE;
  }
}

/** The remembered choice as this Expert's list names it: the same offered model under either id, else its default. */
export function rememberedFor(groups: ModelGroup[]): ChatSettings {
  const r = rememberedSettings();
  const m = findModel(groups, r.model, r.provider) ?? groups.flatMap((g) => g.models).find((o) => sameOfferedModel(o.id, r.model));
  return { model: m?.id ?? null, provider: m?.provider ?? null, reasoningEffort: r.reasoningEffort };
}

/** False when nothing changed. Without storage, the choice still goes to the account. */
function store(s: ChatSettings): boolean {
  const v = JSON.stringify({ model: s.model, provider: s.provider, reasoningEffort: s.reasoningEffort });
  try {
    if (localStorage.getItem(KEY) === v) return false;
    localStorage.setItem(KEY, v);
  } catch {}
  return true;
}

const toAccount = (s: ChatSettings): void => {
  if (typeof window !== "undefined") void import("@/lib/prefs-sync").then((m) => m.pushPrefs({ chatSettings: s }));
};

/** A choice made here: kept, and sent to the account when it changed. */
export function rememberSettings(s: ChatSettings, push: (s: ChatSettings) => void = toAccount): void {
  const v = isFallbackModel(s.model, s.provider) ? { ...s, model: null, provider: null } : s;
  if (store(v)) push(v);
}

/** The account's choice (another device's): kept here, never sent back; open screens pick it up. */
export function adoptSettings(s: ChatSettings): void {
  if (store(s) && typeof window !== "undefined") window.dispatchEvent(new Event(EVENT));
}

/** Calls `fn` when the account's choice replaced this browser's; returns the unsubscribe. */
export function onAdoptedSettings(fn: () => void): () => void {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
