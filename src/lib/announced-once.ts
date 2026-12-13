// What was already announced, once per id, kept by the browser across pages (a bounded list, newest last).
// No imports: tested.

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const ANNOUNCED_MAX = 200;

/** True the first time `id` is seen under `key`, false after; the list keeps the last `ANNOUNCED_MAX` ids. */
export function firstTime(store: Store | null, key: string, id: string): boolean {
  let seen: string[] = [];
  try {
    const raw = JSON.parse(store?.getItem(key) ?? "[]");
    if (Array.isArray(raw)) seen = raw.filter((x): x is string => typeof x === "string");
  } catch {
    seen = [];
  }
  if (seen.includes(id)) return false;
  try {
    store?.setItem(key, JSON.stringify([...seen, id].slice(-ANNOUNCED_MAX)));
  } catch {
    // No storage: announced for this page only.
  }
  return true;
}
