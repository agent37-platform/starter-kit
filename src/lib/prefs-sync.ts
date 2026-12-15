// Pinned/archived conversations, projects, notification kinds and the chat's model: the browser keeps a copy for instant reads,
// the back office keeps the truth so they follow the member to another computer or the mobile app.
import { adoptSettings, rememberedSettings } from "@/components/chat/rememberedSettings";
import type { ChatSettings } from "@/components/chat/types";
import { apiFetch } from "@/lib/api";
import { bootstrap } from "@/lib/bootstrap-client";
import { keepLocalProjects, onlyHereMarks, parseMarks, withHere, type ChatMarks } from "@/lib/chat-marks";
import { marksQueue } from "@/lib/marks-queue";
import { parseChatSettings } from "@/lib/chat-settings";
import { DEFAULT_NOTIFY_PREFS, readNotifyPrefs, storeNotifyPrefs, type NotifyPrefs } from "@/lib/notify-prefs";

export const MARKS_KEY = "yelema.chat-marks";
export const MARKS_EVENT = "yelema:chat-marks";
// Set once this browser's own projects and Updates choices are on the account: from then on the account's copy wins, so a
// project removed on another computer is not brought back from here. Erased at sign-out (lib/device-metadata).
export const MERGED_KEY = "yelema.chat-marks.merged";
const URL = "/api/account/preferences";

// `chatSettings` absent: an older back office, the browser's copy stays the only one.
type Prefs = { chatMarks: ChatMarks; notify: Partial<NotifyPrefs>; chatSettings?: ChatSettings | null };
let synced: Promise<void> | null = null;

export function readLocalMarks(): ChatMarks {
  try {
    return parseMarks(localStorage.getItem(MARKS_KEY));
  } catch {
    return parseMarks(null);
  }
}

export function storeLocalMarks(marks: ChatMarks): void {
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(marks));
  } catch {
    // No storage: the mark lasts for this page.
  }
  window.dispatchEvent(new Event(MARKS_EVENT));
}

// An older back office drops projects: until the account keeps them, this browser's stay its own.
const holdsAll = (account: ChatMarks, here: ChatMarks) => account.projects !== undefined && !onlyHereMarks(account, here);
const isEmpty = (m: ChatMarks) => !m.pinned.length && !m.archived.length && !m.projects?.length;
const sameNotify = (a: NotifyPrefs, b: NotifyPrefs) => (Object.keys(a) as (keyof NotifyPrefs)[]).every((k) => a[k] === b[k]);

/** Once per page: the back office's choices replace the local copy; marks made before it kept them are sent up. */
export function syncPrefs(): Promise<void> {
  synced ??= (async () => {
    // The tab's bootstrap carries them; without it, their own route.
    const server = ((await bootstrap())?.preferences as Prefs | null | undefined) ?? (await apiFetch<Prefs>(URL).catch(() => null));
    if (!server) return;
    const local = readLocalMarks();
    if (isEmpty(server.chatMarks) && !isEmpty(local) && !merged()) pushPrefs({ chatMarks: local });
    else {
      const kept = parseMarks(JSON.stringify(server.chatMarks));
      storeLocalMarks(keepLocalProjects(kept, local));
      // Projects or Updates only this browser holds: added to the account's, once, so the member's other browsers find them.
      if (holdsAll(kept, local)) markMerged();
      else if (!merged() && onlyHereMarks(kept, local)) changeMarks((m) => withHere(m, local));
    }
    const notify = { ...DEFAULT_NOTIFY_PREFS, ...server.notify };
    const localNotify = readNotifyPrefs();
    if (sameNotify(notify, DEFAULT_NOTIFY_PREFS) && !sameNotify(localNotify, DEFAULT_NOTIFY_PREFS)) pushPrefs({ notify: localNotify });
    else storeNotifyPrefs(notify);
    // Nothing chosen on the account (null or all-null): this browser's earlier choice goes up instead of being erased.
    const chat = parseChatSettings(server.chatSettings);
    const localChat = rememberedSettings();
    const chosen = (c: ChatSettings | null | undefined): c is ChatSettings => !!c && !!(c.model || c.reasoningEffort);
    if (chosen(chat)) adoptSettings(chat);
    else if (chat !== undefined && chosen(localChat)) pushPrefs({ chatSettings: localChat });
  })();
  return synced;
}

/** Sends one section; a failure leaves the local copy, sent again with the next change. */
export function pushPrefs(part: Partial<Prefs>): void {
  void apiFetch(URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(part) }).catch(() => undefined);
}

// Two people on one account, or one person on two computers: the account's pins and projects are read again whenever
// the page comes back, and each change is made on the account's latest copy, never by sending this browser's older
// list over what the other one did meanwhile. A change that did not get through is sent again by the next read.
const UNSENT_KEY = "yelema.chat-marks.unsent";
const marks = marksQueue<ChatMarks>({
  read: async () => {
    const server = await apiFetch<Prefs>(URL).catch(() => null);
    return server?.chatMarks ? parseMarks(JSON.stringify(server.chatMarks)) : null;
  },
  write: (next) =>
    apiFetch<Prefs>(URL, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chatMarks: next }) })
      .then((saved) => {
        if (saved?.chatMarks && holdsAll(parseMarks(JSON.stringify(saved.chatMarks)), next)) markMerged();
        return true;
      })
      .catch(() => false),
  local: readLocalMarks,
  store: storeLocalMarks,
  merge: keepLocalProjects,
  waiting: (yes) => {
    try {
      if (yes) localStorage.setItem(UNSENT_KEY, "1");
      else localStorage.removeItem(UNSENT_KEY);
    } catch {
      // No storage: nothing to say after a reload.
    }
  },
});

function merged(): boolean {
  try {
    return localStorage.getItem(MERGED_KEY) === "1";
  } catch {
    return false;
  }
}

function markMerged(): void {
  try {
    localStorage.setItem(MERGED_KEY, "1");
  } catch {
    // No storage: this browser's projects are added again at the next page, none is lost.
  }
}

/** The account's marks again, or first what this page could not send. */
export const refreshMarks = (): Promise<void> => marks.refresh();

/** One change: shown here at once, then made on the account's latest copy and sent. */
export const changeMarks = (change: (m: ChatMarks) => ChatMarks): ChatMarks => marks.change(change);

/** Once per page: true if the page before it was left with a pin or a project that never reached the account. */
let lostChecked = false;
export function lostBeforeReload(): boolean {
  if (lostChecked) return false;
  lostChecked = true;
  try {
    const lost = localStorage.getItem(UNSENT_KEY) === "1";
    localStorage.removeItem(UNSENT_KEY);
    return lost;
  } catch {
    return false;
  }
}
