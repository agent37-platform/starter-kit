import "server-only";
import { deployVersion } from "@/lib/runtime-config";
import { sharedCacheOn, sharedLayer, vercelRuntimeCache } from "@/lib/shared-cache";
import { VOICE_PASS_MINUTES } from "./meeting";

// The voice pages taken back: an Expert taken out of a salon call, or every Expert when the call ends, has its
// voice page's pass refused from then on, until the pass would have ended anyway. Kept in this server instance and,
// when switched on, in the store the instances share.

const KEEP_MS = VOICE_PASS_MINUTES * 60_000;
const MAX_KEPT = 5000;
const local = new Map<string, number>();
const shared = sharedCacheOn(process.env) ? sharedLayer<true>("salon-voice-off", KEEP_MS / 1000, () => vercelRuntimeCache(deployVersion())) : null;

const keyOf = (call: string, profile: string): string => `${call}\n${profile}`;

/** The voice page of `profile`'s Expert in `call` is refused from now on. */
export async function revokeVoice(call: string, profile: string, nowMs = Date.now()): Promise<void> {
  if (local.size >= MAX_KEPT) for (const [k, until] of local) if (until <= nowMs || local.size >= MAX_KEPT) local.delete(k);
  local.set(keyOf(call, profile), nowMs + KEEP_MS);
  await shared?.write(keyOf(call, profile), true);
}

/** Whether the voice page of `profile`'s Expert in `call` was taken back. */
export async function voiceRevoked(call: string, profile: string, nowMs = Date.now()): Promise<boolean> {
  const until = local.get(keyOf(call, profile));
  if (until !== undefined && until > nowMs) return true;
  return (await shared?.read(keyOf(call, profile))) === true;
}
