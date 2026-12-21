// The models Yelema offers in the chat's model menu, with their label. The only list the app keeps:
// an instance's GET /v1/models also carries the provider's whole catalogue (old Claude models
// included), and switching model mid-conversation rewrites the whole context at full price.
// `ids`: the Anthropic id and the Yelema gateway's alias (back office, Passerelle de modèles).
const OFFERED: readonly { label: string; ids: readonly string[] }[] = [
  { label: "Opus 5.5", ids: ["claude-opus-5-5", "anthropic/claude-opus-5.5"] },
  { label: "Sonnet 5.5", ids: ["claude-sonnet-5-5", "anthropic/claude-sonnet-5.5"] },
  { label: "Haiku 5.5", ids: ["claude-haiku-5-5", "anthropic/claude-haiku-5.5"] },
];

const BY_ID = new Map(OFFERED.flatMap(({ label, ids }, rank) => ids.map((id) => [id, { label, rank }] as const)));

/** The label and menu rank of an offered model; null for any other id. */
export const offeredModel = (id: string | null | undefined): { label: string; rank: number } | null => (id && BY_ID.get(id)) || null;

/** Whether two ids name the same offered model (the Anthropic id and the gateway alias are one). */
export const sameOfferedModel = (a: string | null | undefined, b: string | null | undefined): boolean => {
  if (!a || !b) return false;
  const x = BY_ID.get(a);
  return a === b || (!!x && x.rank === BY_ID.get(b)?.rank);
};

/** The offered models of a list, labelled and in menu order; an unknown id is dropped. */
export function keepOffered<T extends { id: string; label: string }>(models: readonly T[]): T[] {
  return models
    .flatMap((m) => {
      const o = offeredModel(m.id);
      return o ? [{ m: { ...m, label: o.label }, rank: o.rank }] : [];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ m }) => m);
}
