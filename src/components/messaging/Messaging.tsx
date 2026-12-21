"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { apiFetch, ApiFetchError } from "@/lib/api";
import { salonPath } from "@/lib/api-paths";
import { remember, whenKept } from "@/lib/client-cache";
import { optimistic } from "@/lib/optimistic";
import { conversationName, facesOf, isSalonName, labelsOf, myExpertsIn, myMember, participants, shortName, silent, vouched, working, type BuzzEntry, type BuzzOverview } from "@/lib/buzz";
import { ANSWER_WAIT_MS, EXPERT_TAG, RUN_TAG, activeRuns, readRuns, salonPrompt, writeRuns, type SalonRun } from "@/lib/salon-runs";
import { urlProfile } from "@/lib/expert-tabs";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { SalonExpertRun } from "@/components/messaging/SalonExpertRun";
import type { Expert } from "@/lib/types";
import { deviceKey, rememberedRelay, storedKey } from "@/lib/buzz-keys";
import { reconnectDelay } from "@/lib/instance-events";
import { BuzzConnection, CALL_TAG, conversations, follow, openDirect, refusalText, sendMessage, watchLast, watchRosters, withMessage, type Conversation, type Message } from "@/lib/buzz-relay";
import { excerpt } from "@/lib/activity";
import { useVoices } from "@/components/voice/useVoices";
import { cn } from "@/lib/utils";
import { useChatMarks } from "@/components/conversations/useChatMarks";
import { ExchangeRail, type RowLast } from "@/components/messaging/ExchangeRail";
import { ExchangeHeader, type ExchangePane } from "@/components/messaging/ExchangeHeader";
import { ExchangeThread } from "@/components/messaging/ExchangeThread";
import { candidatesOf, groupCandidates } from "@/lib/buzz-mentions";
import { NewExchange, type ExchangeKind } from "@/components/messaging/NewExchange";
import { prefetchSalonDeliverables } from "@/components/messaging/salon-deliverables-store";
import { whenIdle } from "@/components/usePrefetch";
import { mayInvite } from "@/lib/salon-guests";
import { callExperts } from "@/lib/salon-calls/experts";
import { callAnnouncement, recentCalls } from "@/lib/salon-calls/view";
import { SalonCallBanner } from "@/components/messaging/SalonCallBanner";
import type { LaunchedCall } from "@/components/messaging/SalonCallDialog";
import { SalonsClosed } from "@/components/messaging/SalonsClosed";
import { rememberSalonsOpen } from "@/components/app/useSalonsOpen";
import { salonsNotOpen } from "@/lib/salons-closed";

// Loaded only once a member opens it: the dialog weighs nothing on the page until then.
const SalonGuests = dynamic(() => import("@/components/messaging/SalonGuests").then((m) => m.SalonGuests), { ssr: false });
const SalonCallDialog = dynamic(() => import("@/components/messaging/SalonCallDialog").then((m) => m.SalonCallDialog), { ssr: false });

// Échanges entre membres, présentés comme le chat d'un Expert : la colonne des échanges, le fil à côté. Lus et
// écrits par ce navigateur sur le relais du client ; le back-office admet la clé de l'appareil et tient les salons.
// Une connexion coupée (veille, réseau) se rouvre seule ; chaque ouverture relit la liste et le fil.

type State = { kind: "loading" } | { kind: "closed"; reason: string; code?: string | null } | { kind: "ready" };
const markKey = (id: string) => `echange:${id}`;
// What this device last showed (lib/device-cache-client): the rail and the thread paint before the relay answers.
const OVERVIEW_KEY = "buzz:overview";
const LIST_KEY = "buzz:list";
const threadKey = (id: string) => `buzz:thread:${id}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
// When this device last read each conversation (the time of its last message then): a newer message from
// someone else makes the row bold. Absent on a first visit: everything counts as read.
const SEEN_KEY = "buzz:seen";
function readSeen(): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : null;
  } catch {
    return null;
  }
}
function writeSeen(seen: Record<string, number>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // Private window: unread marks last this visit only.
  }
}

export function Messaging() {
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [overview, setOverview] = useState<BuzzOverview | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [list, setList] = useState<Conversation[] | null>(null);
  const [open, setOpenState] = useState<string | null>(params.get("c"));
  const [rawThread, setThread] = useState<Message[] | null>(null);
  const [threadFailed, setThreadFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [, setRefreshing] = useState(false);
  // The last message of each conversation (preview, time, unread), and when each was last read here.
  const [lasts, setLasts] = useState<Record<string, Message>>({});
  const [seen, setSeen] = useState<Record<string, number> | null>(null);
  const canDictate = useVoices().length > 0;
  const [composing, setComposing] = useState<ExchangeKind | null>(null);
  const [pane, setPane] = useState<ExchangePane>("fil");
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [calling, setCalling] = useState(false);
  // The calls the banners show as under way: the meeting's link by ticket.
  const [liveCalls, setLiveCalls] = useState<Record<string, string>>({});
  // Guests counted when the dialog last read a salon's list (the overview may not say it for every salon).
  const [guestCounts, setGuestCounts] = useState<Record<string, number>>({});
  const relay = useRef<BuzzConnection | null>(null);
  // Bumped on each (re)connection and on « Actualiser »: the list and the open thread are read again.
  const [link, setLink] = useState(0);
  const dialer = useRef<{ url: string; secret: Uint8Array; dialing: boolean; stopped: boolean } | null>(null);
  const shown = useRef<string | null>(null);
  const { marks, mark } = useChatMarks();
  // My requests to my Experts in salons, run in their chat (salon-runs) until their answer is posted.
  const { experts } = useExpertsContext();
  const [runs, setRunsState] = useState<SalonRun[]>([]);
  useEffect(() => setRunsState(readRuns()), []);
  const setRuns = useCallback((next: (r: SalonRun[]) => SalonRun[]) => setRunsState((r) => {
    const all = next(r);
    writeRuns(all);
    return all;
  }), []);
  // The clock of « n'a pas répondu »: read again every 30 s.
  const [clock, setClock] = useState(() => Date.now());
  const warned = useRef(new Set<string>());
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const labels = useMemo(() => labelsOf(overview?.annuaire ?? []), [overview]);
  // An answer « from an Expert » counts only when its owner's device posted it (salon-runs): anyone else's tag goes.
  const thread = useMemo(() => rawThread?.map((m) => vouched(overview?.annuaire ?? [], m)) ?? null, [rawThread, overview]);
  const mine = useMemo(() => [...(overview?.appareils.map((d) => d.cle) ?? []), ...(me ? [me] : [])], [overview, me]);
  const unitSalons = useMemo(() => new Set(overview?.salons.map((s) => s.id) ?? []), [overview]);
  const isUnit = useCallback((c: Conversation) => unitSalons.has(c.id), [unitSalons]);
  const isSalon = useCallback((c: Conversation) => unitSalons.has(c.id) || isSalonName(c.name), [unitSalons]);
  const nameOf = useCallback((c: Conversation) => overview?.salons.find((s) => s.id === c.id)?.nom ?? (isSalonName(c.name) ? c.name : conversationName(c.members, mine, labels, "Conversation")), [overview, mine, labels]);
  const countOf = useCallback((c: Conversation) => participants(c.members, mine, labels).length, [mine, labels]);
  const pinned = useMemo(() => new Set(marks.pinned.filter((k) => k.startsWith("echange:")).map((k) => k.slice(8))), [marks]);
  const archived = useMemo(() => new Set(marks.archived.filter((k) => k.startsWith("echange:")).map((k) => k.slice(8))), [marks]);

  const setOpen = useCallback((id: string | null) => {
    setOpenState(id);
    setPane("fil");
    router.replace(id ? `/echanges?c=${encodeURIComponent(id)}` : "/echanges", { scroll: false });
  }, [router]);

  const refresh = useCallback(async () => {
    if (!relay.current || !me) return;
    setRefreshing(true);
    try {
      setList(remember(LIST_KEY, await conversations(relay.current, me)));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  }, [me]);

  // Ouvre le relais, avec quelques essais (une clé qui vient d'être admise attend la synchronisation suivante).
  // Sans limite une fois la page prête : une coupure se répare d'elle-même, jusqu'à 30 s entre deux essais.
  const dial = useCallback(async (attempts: number): Promise<boolean> => {
    const d = dialer.current;
    if (!d || d.dialing) return false;
    d.dialing = true;
    try {
      for (let attempt = 0; attempt < attempts && !d.stopped; attempt++) {
        const c = new BuzzConnection(d.url, d.secret);
        try {
          await c.connect();
        } catch {
          c.close();
          if (attempt + 1 < attempts) await pause(reconnectDelay(attempt));
          continue;
        }
        if (d.stopped) return (c.close(), false);
        c.onclose = () => {
          if (relay.current !== c) return;
          relay.current = null;
          void dial(Infinity);
        };
        relay.current = c;
        setLink((l) => l + 1);
        return true;
      }
      return false;
    } finally {
      d.dialing = false;
    }
  }, []);

  // Ouverture : la vue du back-office et, en même temps, le relais de la dernière visite avec la clé déjà tenue ;
  // la clé n'est envoyée au back-office que si elle n'y est pas encore admise.
  useEffect(() => {
    let stop = false;
    const held = storedKey();
    const known = rememberedRelay();
    dialer.current = held && known ? { url: known, secret: held.secret, dialing: false, stopped: false } : null;
    const early = dialer.current ? dial(1) : Promise.resolve(false);
    const offKept = [
      whenKept<BuzzOverview>(OVERVIEW_KEY, (o) => !stop && setOverview((p) => p ?? o)),
      whenKept<Conversation[]>(LIST_KEY, (l) => !stop && setList((p) => p ?? l)),
    ];
    (async () => {
      try {
        const o = await apiFetch<BuzzOverview>("/api/buzz");
        if (stop) return;
        rememberedRelay(o.relais);
        rememberSalonsOpen(true);
        setOverview(remember(OVERVIEW_KEY, o));
        const key = await deviceKey(o.appareils.map((d) => d.cle));
        if (stop) return;
        setMe(key.pubkey);
        if (o.relais === known && key.pubkey === held?.pubkey && (await early) && relay.current) {
          if (!stop) setState({ kind: "ready" });
          return;
        }
        if (dialer.current) dialer.current.stopped = true;
        await early;
        relay.current?.close();
        relay.current = null;
        if (stop) return;
        dialer.current = { url: o.relais, secret: key.secret, dialing: false, stopped: false };
        if (await dial(8)) setState({ kind: "ready" });
        else if (!stop) setState({ kind: "closed", reason: "Votre accès aux Salons est en cours d’activation. Réessayez dans une minute." });
      } catch (e) {
        const reason = e instanceof Error ? e.message : "Les Salons ne sont pas disponibles.";
        const code = e instanceof ApiFetchError ? e.code : null;
        // Not open for the company (`salons_closed`, or an older back office's sentence): the menu hides them next time.
        if (salonsNotOpen(reason, code)) rememberSalonsOpen(false);
        if (!stop) setState({ kind: "closed", reason, code });
      }
    })();
    return () => {
      stop = true;
      offKept.forEach((off) => off());
      if (dialer.current) dialer.current.stopped = true;
      relay.current?.close();
      relay.current = null;
    };
  }, [dial]);

  useEffect(() => {
    void refresh();
  }, [refresh, link]);

  // Une conversation créée ou modifiée ailleurs apparaît d'elle-même, sans « Actualiser ».
  useEffect(() => {
    const c = relay.current;
    if (!c || !me) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = watchRosters(c, me, () => {
      clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 300);
    });
    return () => {
      clearTimeout(timer);
      watch.close();
    };
  }, [me, link, refresh]);

  // Le dernier message de chaque conversation : l'aperçu de la ligne, son heure, et le gras d'un non-lu.
  const ids = useMemo(() => (list ?? []).map((c) => c.id).sort().join(","), [list]);
  useEffect(() => {
    const c = relay.current;
    if (!c || !ids) return;
    const watch = watchLast(c, ids.split(","), (batch) =>
      setLasts((l) => {
        const newer = Object.entries(batch).filter(([channel, m]) => !l[channel] || l[channel].at <= m.at);
        return newer.length ? { ...l, ...Object.fromEntries(newer) } : l;
      }),
    );
    return () => watch.close();
  }, [ids, link]);
  // Première visite : ce qui précède compte comme lu (`__since`) ; la conversation ouverte est lue jusqu'à son dernier message.
  useEffect(() => {
    const s = readSeen() ?? { __since: Math.floor(Date.now() / 1000) };
    writeSeen(s);
    setSeen(s);
  }, []);
  // One preview per conversation, rebuilt only when its inputs change: the rail sorts on it.
  const rows = useMemo(() => {
    const out = new Map<string, RowLast>();
    for (const c of list ?? []) {
      const m = lasts[c.id] ? vouched(overview?.annuaire ?? [], lasts[c.id]) : null;
      if (!m) continue;
      // An answer relayed for my Expert (salon-runs) reads from the Expert, not « Vous ».
      const by = m.expert ?? m.author;
      const own = !m.expert && mine.includes(m.author);
      const who = own ? "Vous" : (labels.get(by) ?? "").replace(/ \((?:de |d’|d')[^)]*\)$/, "");
      const text = excerpt(m.text.replace(/[`*_>#]/g, ""), 90);
      out.set(c.id, { at: m.at, text: who && isSalon(c) ? `${who} : ${text}` : own ? `Vous : ${text}` : text, unread: Boolean(seen) && !mine.includes(m.author) && m.at > (seen?.[c.id] ?? seen?.__since ?? 0) && c.id !== open });
    }
    return out;
  }, [list, lasts, mine, labels, isSalon, seen, open]);
  const lastOf = useCallback((c: Conversation) => rows.get(c.id) ?? null, [rows]);
  const lastOpen = open ? Math.max(lasts[open]?.at ?? 0, thread?.at(-1)?.at ?? 0) : 0;
  useEffect(() => {
    if (!open || !lastOpen) return;
    setSeen((s) => {
      if (!s || (s[open] ?? 0) >= lastOpen) return s;
      const next = { ...s, [open]: lastOpen };
      writeSeen(next);
      return next;
    });
  }, [open, lastOpen]);

  // « Actualiser » : l'annuaire (participants, portraits), puis la liste et le fil ; la connexion d'abord si elle est tombée.
  async function reload() {
    setRefreshing(true);
    try {
      const fresh = apiFetch<BuzzOverview>("/api/buzz").then((o) => setOverview(remember(OVERVIEW_KEY, o)), () => undefined);
      if (relay.current) setLink((l) => l + 1);
      else if (!(await dial(1))) toast.error("Le relais ne répond pas. Nouvel essai dans un instant.");
      await fresh;
    } finally {
      setRefreshing(false);
    }
  }

  // Le fil ouvert puis chaque nouveau message, dans une seule requête restée ouverte.
  useEffect(() => {
    if (!open) return;
    if (shown.current !== open) setThread(null);
    // Avant le relais : le fil tel que cet appareil l'a vu, remplacé dès que le relais répond.
    return whenKept<Message[]>(threadKey(open), (m) => shown.current !== open && setThread((t) => t ?? m));
  }, [open]);

  useEffect(() => {
    const c = relay.current;
    if (!c || !open) return;
    let stop = false;
    setThreadFailed(false);
    const sub = follow(c, open, {
      onLoad: (m) => {
        if (stop) return;
        shown.current = open;
        setThread(remember(threadKey(open), m.slice(-40)));
      },
      onLive: (m) => !stop && setThread((t) => withMessage(t, m)),
      // Une connexion muette est rouverte d'elle-même (puis le fil relu) ; d'ici là, « Réessayer ».
      onError: () => !stop && setThreadFailed(true),
    });
    return () => {
      stop = true;
      sub.close();
    };
  }, [open, me, link]);

  const current = list?.find((c) => c.id === open) ?? null;
  // Les livrables d'un salon lus dès son ouverture : l'onglet s'affiche sans attendre.
  const salonOpen = current && isSalon(current) ? current.id : null;
  useEffect(() => {
    if (salonOpen) whenIdle(() => prefetchSalonDeliverables(salonOpen));
  }, [salonOpen]);
  const directory = useMemo(() => overview?.annuaire ?? [], [overview]);
  // Keys of the client's people: only their messages may announce a call.
  const peopleKeys = useMemo(() => new Set([...mine, ...directory.filter((e) => e.type === "personne").flatMap((e) => e.cles)]), [directory, mine]);
  const askable = useMemo(() => (current && isSalon(current) ? myExpertsIn(directory, mine, current.members) : []), [current, isSalon, directory, mine]);
  // An Expert of the directory as this member's own installed Expert (its profile, or the member's copy of it).
  const expertOf = useCallback((e: BuzzEntry): Expert | null => {
    if (!e.profil) return null;
    const key = urlProfile(e.profil);
    return experts.find((x) => x.profileId === e.profil || urlProfile(x.profileId) === key || x.catalogueKey === key) ?? null;
  }, [experts]);
  const salonRuns = useMemo(() => runs.filter((r) => r.salon === open && !r.posted), [runs, open]);
  // Two requests to the same Expert: the second waits for the first's answer (one conversation, one turn at a time).
  const liveRuns = useMemo(() => activeRuns(salonRuns), [salonRuns]);
  const running = useCallback((e: BuzzEntry) => salonRuns.some((r) => e.cles.includes(r.key)), [salonRuns]);
  const busy = useMemo(() => working(thread ?? [], mine, askable, clock, ANSWER_WAIT_MS).filter((e) => !running(e)), [thread, mine, askable, clock, running]);
  const quiet = useMemo(() => silent(thread ?? [], mine, askable, clock, ANSWER_WAIT_MS).filter((e) => !running(e) && expertOf(e)), [thread, mine, askable, clock, running, expertOf]);
  const candidates = useMemo(() => {
    if (!current) return [];
    const all = candidatesOf(directory, current.members, myMember(directory, mine), mine);
    // Hors salon, vos Experts ne travaillent pas sur mention : ils restent de simples participants. Les mentions
    // de groupe (@tous, @experts, @Finance) sont celles d'un salon, en tête de la liste.
    return isSalon(current) ? [...groupCandidates(directory, current.members, myMember(directory, mine), mine), ...all] : all.map((c) => ({ ...c, mine: false }));
  }, [current, directory, mine, isSalon]);

  // A request to my Experts in a salon runs in their chat, like a conversation; the salon gets the final answer.
  function startRun(e: BuzzEntry, asked: { id: string; at: number; text: string }) {
    const x = expertOf(e);
    const key = e.cles.find((k) => current?.members.includes(k)) ?? e.cles[0];
    if (!x || !current || !key) return false;
    const self = directory.find((d) => d.type === "personne" && d.cles.length > 0 && d.cles.every((k) => mine.includes(k)));
    const who = (k: string) => (mine.includes(k) ? (self?.nom ?? "Moi") : (labels.get(k) ?? "Quelqu'un"));
    const prompt = salonPrompt({
      salon: nameOf(current),
      people: [...(self ? [self.nom] : []), ...participants(current.members, mine, labels).filter((n) => n !== "vous" && n !== self?.nom)],
      recent: (thread ?? []).filter((m) => m.id !== asked.id).map((m) => ({ who: m.expert ? who(m.expert) : who(m.author), at: m.at, text: m.text })).concat({ who: self?.nom ?? "Moi", at: asked.at, text: asked.text }),
      request: asked.text,
      handles: [e.nom, shortName(e.nom)],
    });
    const run: SalonRun = { salon: current.id, agentId: x.agentId, profileId: x.profileId, key, asked: asked.id, askedAt: asked.at, prompt, sent: false, posted: false };
    setRuns((r) => [...r.filter((o) => !(o.salon === run.salon && o.asked === run.asked && o.key === run.key)), run]);
    return true;
  }

  async function postAnswer(run: SalonRun, text: string): Promise<boolean> {
    const c = relay.current;
    if (!c) return false;
    const here = open === run.salon ? thread : null;
    // Already in the salon (another tab of mine posted it): nothing twice.
    if (here?.some((m) => m.replyTo === run.asked && m.expert === run.key)) return true;
    const asked = here?.find((m) => m.id === run.asked);
    const target = asked ?? { id: run.asked, root: null, replyTo: null };
    const r = await sendMessage(c, run.salon, text, target, [], open === run.salon ? (thread ?? []) : [], [[EXPERT_TAG, run.key]]).catch((e: Error) => ({ ok: false, message: e.message }));
    // The relay down: one toast per request, not one per try.
    if (!r.ok && !warned.current.has(run.asked)) {
      warned.current.add(run.asked);
      toast.error(refusalText(r.message));
    }
    return r.ok;
  }

  async function send(text: string, mentions: string[], replyTo: Message | null): Promise<boolean> {
    const c = relay.current;
    if (!c || !open) return false;
    setSending(true);
    try {
      const asked = askable.filter((e) => mentions.some((k) => e.cles.includes(k)) && expertOf(e));
      const r = await sendMessage(c, open, text, replyTo, mentions, thread ?? [], asked.length ? [RUN_TAG] : []);
      if (!r.ok) throw new Error(refusalText(r.message));
      for (const e of asked) startRun(e, { id: r.id, at: Math.floor(Date.now() / 1000), text });
      const recipients = (current?.members ?? []).filter((k) => !mine.includes(k));
      void apiFetch("/api/buzz/sent", { method: "POST", body: JSON.stringify({ kind: replyTo ? "reply" : current && isSalon(current) ? "salon" : "dm", recipients }) }).catch(() => undefined);
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setSending(false);
    }
  }

  // The announcement carries the call's ticket: every member of the salon follows the call from it.
  // Without its message, no member could follow the call: its Experts are taken out (the notetaker stays).
  async function announceCall(call: LaunchedCall): Promise<void> {
    const c = relay.current;
    const unposted = async (why: string) => {
      if (current) await apiFetch(salonPath(current.id, "appel/terminer"), { method: "POST", body: JSON.stringify({ ticket: call.ticket }) }).catch(() => undefined);
      return new Error(`L’appel n’a pas pu être annoncé dans le salon${why} : les Experts sont sortis de la réunion. Lien de la réunion : ${call.link}`);
    };
    if (!c || !open) throw await unposted("");
    const r = await sendMessage(c, open, callAnnouncement(call), null, [], thread ?? [], [[CALL_TAG, call.ticket]]);
    if (!r.ok) throw await unposted(` (${refusalText(r.message)})`);
    const recipients = (current?.members ?? []).filter((k) => !mine.includes(k));
    void apiFetch("/api/buzz/sent", { method: "POST", body: JSON.stringify({ kind: "salon", recipients }) }).catch(() => undefined);
    if (!call.opened && call.bots.length) toast.info("Les Experts attendent dans la salle d’attente : admettez-les depuis la réunion.");
    setCalling(false);
  }

  async function start(kind: ExchangeKind, keys: string[], name: string) {
    const c = relay.current;
    if (!c) return;
    if (kind === "ajout") {
      if (!open) return;
      const salon = open;
      const before = list?.find((x) => x.id === salon)?.members ?? null;
      const members = (m: string[] | null) => m && setList((l) => l?.map((x) => (x.id === salon ? { ...x, members: m } : x)) ?? l);
      setComposing(null);
      // Affichés tout de suite ; retirés, avec le refus, si le back-office ne les admet pas.
      const ok = await optimistic({
        apply: () => members(before && [...new Set([...before, ...keys])]),
        run: () => apiFetch(salonPath(salon, "membres"), { method: "POST", body: JSON.stringify({ cles: keys }) }, "Les participants n’ont pas pu être ajoutés"),
        rollback: () => members(before),
        refused: (m) => toast.error(m),
      });
      if (!ok) return;
      // Les personnes ajoutées sont prévenues (« X vous a ajouté au salon Y ») ; jamais bloquant.
      const named = list?.find((x) => x.id === salon);
      notifyAdded(keys, salon, named ? nameOf(named) : "");
      toast.success("Participants ajoutés. Leurs Experts écoutent le salon d’ici une minute.");
      await refresh();
      return;
    }
    const id =
      kind === "salon"
        ? (await apiFetch<{ id: string }>("/api/buzz/salons", { method: "POST", body: JSON.stringify({ nom: name, cles: keys }) }, "Le salon n’a pas pu être créé")).id
        : await openDirect(c, [...new Set([...mine.filter((k) => k !== me), ...keys])]);
    setComposing(null);
    await refresh();
    setOpen(id);
    if (kind === "salon") notifyAdded(keys, id, name);
    if (kind === "message") void apiFetch("/api/buzz/sent", { method: "POST", body: JSON.stringify({ kind: "dm", recipients: keys }) }).catch(() => undefined);
  }

  // Seules les personnes sont prévenues : un Expert ajouté écoute le salon, il n'a pas de cloche.
  function notifyAdded(keys: string[], salon: string, nom: string) {
    const people = keys.filter((k) => directory.some((e) => e.type === "personne" && e.cles.includes(k)));
    if (people.length) void apiFetch("/api/buzz/sent", { method: "POST", body: JSON.stringify({ kind: "ajout", recipients: people, salon, nom }) }).catch(() => undefined);
  }

  async function rename(c: Conversation, nom: string) {
    const was = overview?.salons.find((s) => s.id === c.id)?.nom ?? null;
    const named = (n: string | null) => {
      setList((l) => l?.map((x) => (x.id === c.id ? { ...x, name: n ?? c.name } : x)) ?? l);
      setOverview((o) => (o && was !== null ? { ...o, salons: o.salons.map((s) => (s.id === c.id ? { ...s, nom: n ?? was } : s)) } : o));
    };
    const ok = await optimistic({
      apply: () => named(nom),
      run: () => apiFetch(salonPath(c.id), { method: "PATCH", body: JSON.stringify({ nom }) }, "Le salon n’a pas pu être renommé"),
      rollback: () => named(was),
      refused: (m) => toast.error(m),
    });
    if (ok) await refresh();
  }

  // Lève l'erreur : la fenêtre de confirmation l'affiche et reste ouverte.
  async function remove(c: Conversation) {
    await apiFetch(salonPath(c.id), { method: "DELETE" }, "Le salon n’a pas pu être supprimé");
    if (open === c.id) setOpen(null);
    toast.success("Salon supprimé.");
    await refresh();
  }

  async function copyLink(c: Conversation) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/echanges?c=${encodeURIComponent(c.id)}`);
      toast.success("Lien copié : il ouvre cette conversation pour ses participants.");
    } catch {
      toast.error("Le lien n’a pas pu être copié.");
    }
  }

  if (state.kind === "closed") return <SalonsClosed reason={state.reason} code={state.code} />;

  const kind = current ? (isUnit(current) ? "unite" : isSalon(current) ? "salon" : "direct") : null;
  const rosterContext = current && overview?.createurs && kind !== "direct" ? { createur: overview.createurs[current.id] ?? null, unit: kind === "unite" } : undefined;
  // The salon's creator or an admin (`invitations` of the overview), when external guests are open for the client.
  const canInvite = Boolean(current && kind !== "direct" && mayInvite(overview?.invitations, current.id, overview?.invitesExternes));
  const withGuests = Boolean(current && kind !== "direct" && (guestCounts[current.id] ?? overview?.salonsAvecInvites?.includes(current.id)));
  const inSalon = Boolean(current && (kind === "salon" || kind === "unite"));
  const ongoingCalls = inSalon ? recentCalls(thread, Date.now() / 1000, (author) => peopleKeys.has(author)) : [];
  const liveLink = ongoingCalls.map((t) => liveCalls[t]).find(Boolean) ?? null;
  const callPreview = calling && current ? callExperts(directory, current.members) : null;
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col">
      <ExchangeHeader
        title={current ? nameOf(current) : null}
        kind={kind}
        pane={pane}
        canAdd={kind === "salon"}
        onPane={setPane}
        onBack={() => setOpen(null)}
        onAdd={() => setComposing("ajout")}
        onCall={inSalon ? () => setCalling(true) : undefined}
        onGuests={canInvite ? () => setGuestsOpen(true) : undefined}
        onLivrablesIntent={() => salonOpen && prefetchSalonDeliverables(salonOpen)}
      />
      <div className="flex min-h-0 flex-1">
      <div className={cn("w-full shrink-0 flex-col border-r border-line bg-surface px-2.5 py-3 lg:flex lg:w-[300px]", open ? "hidden" : "flex")}>
        <ExchangeRail
          list={list}
          open={open}
          ready={state.kind === "ready"}
          pinned={pinned}
          archived={archived}
          nameOf={nameOf}
          isSalon={isSalon}
          isUnit={isUnit}
          countOf={countOf}
          facesOf={(c) => facesOf(directory, c.members, mine)}
          onOpen={setOpen}
          onNew={setComposing}
          lastOf={lastOf}
          onMark={(id, kind, on) => mark(markKey(id), kind, on)}
          onCopy={(c) => void copyLink(c)}
          onRename={rename}
          onDelete={remove}
        />
      </div>
      <section className={cn("min-w-0 flex-1 flex-col bg-surface lg:flex", open ? "flex" : "hidden")}>
        {current &&
          ongoingCalls.map((ticket) => (
            <SalonCallBanner
              key={ticket}
              salon={current.id}
              ticket={ticket}
              onLive={(link) =>
                setLiveCalls((was) => {
                  if ((was[ticket] ?? null) === link) return was;
                  const next = { ...was };
                  if (link) next[ticket] = link;
                  else delete next[ticket];
                  return next;
                })
              }
            />
          ))}
        {withGuests && <p role="note" className="shrink-0 border-b border-line bg-coral-pale px-4 py-2 text-[13px] font-semibold text-coral-ink sm:px-5">Personnes externes présentes : ce qui est écrit ici, elles le lisent aussi.</p>}
        <ExchangeThread
          current={current}
          salon={kind === "unite" || kind === "salon"}
          pane={pane}
          thread={thread}
          mine={mine}
          labels={labels}
          directory={directory}
          failed={threadFailed}
          onRetry={() => void reload()}
          busy={busy}
          silent={quiet}
          onAskAgain={(e) => {
            const asked = [...(thread ?? [])].reverse().find((m) => mine.includes(m.author) && !m.expert && m.mentions.some((k) => e.cles.includes(k)));
            if (asked) startRun(e, asked);
          }}
          runs={liveRuns.flatMap((run) => {
            const x = experts.find((y) => y.profileId === run.profileId);
            const same = (a: SalonRun, b: SalonRun) => a.salon === b.salon && a.key === b.key && a.asked === b.asked;
            return x ? [<SalonExpertRun key={`${run.salon}:${run.key}:${run.asked}`} run={run} expert={x} onUpdate={(n) => setRuns((r) => r.map((o) => (same(o, n) ? n : o)))} onAnswer={postAnswer} onDrop={(d) => setRuns((r) => r.filter((o) => !same(o, d)))} />] : [];
          })}
          candidates={candidates}
          sending={sending}
          onSend={send}
          roles={rosterContext}
          onNew={state.kind === "ready" ? setComposing : undefined}
          canDictate={canDictate}
        />
      </section>
      </div>
      {guestsOpen && current && (
        <SalonGuests
          salon={current.id}
          nom={nameOf(current)}
          open
          onClose={() => setGuestsOpen(false)}
          onPresent={(n) => setGuestCounts((c) => (c[current.id] === n ? c : { ...c, [current.id]: n }))}
        />
      )}
      {callPreview && current && (
        <SalonCallDialog
          salon={current.id}
          nom={nameOf(current)}
          experts={callPreview.kept}
          over={callPreview.over}
          keys={current.members}
          live={liveLink}
          onClose={() => setCalling(false)}
          onLaunched={announceCall}
        />
      )}
      <NewExchange kind={composing} onClose={() => setComposing(null)} directory={directory} mine={mine} onStart={start} onSalon={() => setComposing("salon")} />
    </div>
  );
}
