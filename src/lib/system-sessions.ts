// Conversations the platform opens with an Expert for its own preparation, not for the member: the day-zero
// check (« Préparation du jour zéro : applique… », skill jour-zero). Its result is the readiness chip and
// banner; as a conversation it is noise in the rail (Leslie, 30/10: « routines inutiles »). No imports: tested.

const SYSTEM_START = /^\s*pr[ée]paration du jour z[ée]ro\b/i;

export function isSystemSession({ title, preview }: { title?: string | null; preview?: string | null }): boolean {
  return SYSTEM_START.test(title ?? "") || SYSTEM_START.test(preview ?? "");
}

// A conversation with nothing in it: no title, no first message, and either counted empty or opened by the engine for
// its own work (« local-… », a night task or a routine's worker that wrote nothing here). Salif, Mstudio, 10/12: eleven
// « Nouvelle conversation » rows at 01:36 and 06:06 every day, each with an empty history (Leslie : « ouvertes pour rien »).
export function isEmptySession(s: { id?: string | null; title?: string | null; preview?: string | null; message_count?: number | null }): boolean {
  if ((s.title ?? "").trim() || (s.preview ?? "").trim()) return false;
  return s.message_count === 0 || (s.id ?? "").startsWith("local-");
}
