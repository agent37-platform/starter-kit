// A conversation started from a project goes in it as soon as it has its id.
// The wish lives in the tab, not in the rail: on a phone the rail
// closes when the new conversation opens, and the id only comes with the first answer. Opening any existing
// conversation, or starting an ordinary new one, drops it; it never outlives ten minutes.

const TTL_MS = 10 * 60_000;
let wish: { space: string; project: string; at: number } | null = null;

/** The next conversation created in this space goes in this project. */
export function newInProject(space: string, project: string, now = Date.now()): void {
  wish = { space, project, at: now };
}

/** Forget it (another conversation opened, or an ordinary new one started). */
export function dropNewInProject(): void {
  wish = null;
}

/** A conversation was just created in `space`: the project it goes in, or null. Consumes the wish. */
export function placeNew(space: string, now = Date.now()): string | null {
  const w = wish;
  wish = null;
  if (!w || w.space !== space || now - w.at > TTL_MS) return null;
  return w.project;
}
