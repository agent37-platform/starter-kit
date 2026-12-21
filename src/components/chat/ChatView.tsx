"use client";

import { renamed } from "@/lib/expert-renames";
import { isProposal, proposalLabel } from "@/lib/proposals";
import { UPDATES_SESSION, dig, inUpdates, isUpdates } from "@/lib/updates";
import { dugChatProject, updatesHost, type DugChat } from "@/lib/team-updates";
import { UpdatesFeed, takeQueuedNewChat, takeQueuedReply } from "./UpdatesFeed";
import { AiNotice } from "@/components/chat/AiNotice";
import { ApprovalAllowances } from "@/components/chat/ApprovalAllowances";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, ChevronRight, Folder, Loader2, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, Plus, Sparkles } from "lucide-react";
import { useChatMarks } from "@/components/conversations/useChatMarks";
import { useCoffretMode } from "@/components/noel/useCoffret";
import { convKey } from "@/lib/activity";
import { placeIn } from "@/lib/chat-marks";
import { ComputerButton, ComputerDialog, ComputerMenuItem, ComputerPanel } from "@/components/experts/ExpertComputer";
import { ExpertMoreMenu } from "@/components/experts/ExpertMoreMenu";
import { DashboardProvider } from "@/components/experts/DashboardProvider";
import { EXPERT_DASHBOARD } from "@/lib/features";
import { DashboardButton, DashboardMenuItem, DashboardSoonFace, DashboardPanel, DashboardDialog, OpenDashboardOnMount, ShareDashboardModal, SidePanelSync } from "@/components/experts/ExpertDashboard";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { expertDisplayName } from "@/lib/experts";
import { cn } from "@/lib/utils";
import { agentTabPath } from "@/lib/expert-tabs";
import { citedFolder, type TurnDoc } from "@/lib/drive-links";
import { ConversationDocs, PinnedFileRow, fileKey } from "./ConversationDocs";
import { PreviewSession, PreviewSiblings } from "@/components/files/preview-siblings";
import { GoogleDocsRow, PinnedDocsProvider, usePinnedDocs } from "./GoogleDocs";
import type { GoogleDoc } from "@/lib/google-docs";
import { DropOverlay } from "@/components/DropOverlay";
import { ExpertProfilePanel, ProfilePanelToggle, type ProfilePanelExpert } from "@/components/experts/ExpertProfilePanel";
import { useRouter, useSearchParams } from "next/navigation";
import { ChatComposer } from "./ChatComposer";
import { ExpertReadiness } from "@/components/experts/ExpertReadiness";
import { useVoiceExpert } from "@/components/voice/useVoiceExpert";
import { ChatMessages } from "./ChatMessages";
import { ChatSessionsPanel } from "./ChatSessionsPanel";
import { setChatFull, setChatListHidden, setProfilePanel, useChatFull, useChatListHidden, useChatSidePanel } from "./chat-layout";
import { useDashboard } from "@/components/experts/DashboardProvider";
import { useComputer } from "@/components/experts/ComputerProvider";
import { useChatContext } from "./ChatProvider";
import { useChat } from "./useChat";
import { usePendingSends } from "./usePendingSends";
import { MODIFY_PREFIX } from "@/lib/approval";
import { wakeInstance } from "@/components/app/wake";
import { useChatAttachments } from "./useChatAttachments";
import { rememberedFor, rememberedSettings } from "./rememberedSettings";
import { useChatModels } from "./useChatModels";
import type { Handoff } from "@/lib/chat-handoff";
import { drivePathFault } from "@/lib/drive-paths";
import { coffretVisible } from "@/lib/coffret";
import { useCoffretChat } from "@/components/noel/useCoffretChat";
import { CoffretClosed } from "@/components/noel/CoffretClosed";

// The conversation pane, rendered full-height in the chat tab's main column. Empty state = a
// centered welcome (heading + big composer + subtitle); once there are messages it becomes a
// scrolling transcript with the composer docked at the bottom. The composer is kept at a STABLE
// position in the tree across both states so it never remounts (preserving the draft, model, and
// effort selection through the first send).
// The image, and its first revision, that stream the instance's screen (Yelema-ai/yelema-hermes).
const SCREEN_TEMPLATE = "yelema-hermes";
const SCREEN_MIN_REVISION = 5;


export const hasScreen = (instance: { image: { template: string; revision: number | null } | null } | null) =>
  instance?.image?.template === SCREEN_TEMPLATE && (instance.image.revision ?? 0) >= SCREEN_MIN_REVISION;

// `driveFolder`: the expert's folder in the drive, where the documents of its replies are looked for.
export function ChatView({
  initialMessage,
  driveFolder = null,
  actionsSlot = null,
  onAction,
  openDashboard = false,
  onDashboardOpened,
  profilePanel = null,
  command = null,
}: {
  initialMessage?: Handoff | null;
  driveFolder?: string | null;
  /** On an expert's page, its header: « Ordinateur » and « Tableau » sit there, beside its name (Leslie, 28/10). */
  actionsSlot?: HTMLElement | null;
  /** Called on a click on one of them, so the Discussion shows where its panel opens. */
  onAction?: () => void;
  /** « Tableau » was clicked in the header before the chat was ever opened: opened once mounted. */
  openDashboard?: boolean;
  onDashboardOpened?: () => void;
  /** On an expert's page: its profile panel beside the chat, and what its links open. */
  profilePanel?: { expert: ProfilePanelExpert; onTab: (tab: "files" | "calls" | "emails") => void; onOpenCall: (id: string) => void; onCommand?: (text: string) => void } | null;
  /** A command to send in a new conversation (« Revérifier maintenant »); a new token sends it again. */
  command?: { text: string; token: number } | null;
}) {
  const {
    agentId,
    profile,
    agents,
    sessions,
    activeSessionId,
    composerFocusToken,
    requestComposerFocus,
    startNewChat,
    onSessionCreated,
    registerRunKiller,
    bumpSession,
    threadVersion,
    loadingSessions,
  } = useChatContext();
  // Updates (?session=updates) is no Hermes conversation: the thread is empty, and a message written there starts a
  // new conversation.
  const updatesOpen = isUpdates(activeSessionId);
  const threadId = updatesOpen ? null : activeSessionId;
  const { messages: thread, isStreaming, loadingHistory, refreshing, error, send, stop, killRun, unqueue, answerApproval, reload, sessionModel } = useChat({
    agentId,
    profile,
    sessionId: threadId,
    refreshToken: threadVersion,
    onSessionCreated,
    onActivity: bumpSession,
  });

  const sends = usePendingSends({ agentId, profile, sessionId: threadId, isStreaming, messages: thread, onThreadChanged: reload });
  // Le message d'ouverture d'un coffret n'est jamais montré ; sa conversation s'ouvre sur l'Expert.
  const messages = useMemo(() => coffretVisible(thread), [thread]);
  const coffret = useCoffretChat({ profile, empty: !loadingSessions && sessions.length === 0 && !activeSessionId && thread.length === 0 });

  // The instance may be asleep: woken as the chat opens, not when the first message is sent.
  useEffect(() => wakeInstance(agentId), [agentId]);

  // Deleting a thread from the rail must also stop any turn still streaming on it.
  useEffect(() => registerRunKiller(killRun), [registerRunKiller, killRun]);

  // Attachment state lives here (not in the composer) so the ENTIRE pane is a drop zone — a file
  // dropped anywhere over the transcript or composer lands in the same tray. A landed attachment
  // refocuses the composer through the same shared signal selecting/creating a thread uses.
  const att = useChatAttachments(agentId, requestComposerFocus);
  // « Modifier » on an approval: the action is refused and the member says what to change instead.
  const [draft, setDraft] = useState<{ text: string; token: number } | null>(null);
  const modifyApproval = useCallback(
    (id: string, rid: string) => {
      void answerApproval(id, rid, "deny");
      setDraft((d) => ({ text: MODIFY_PREFIX, token: (d?.token ?? 0) + 1 }));
    },
    [answerApproval]
  );
  const { clearFiles } = att;

  // Switching threads / starting a new chat empties the staged tray, so a file picked for one
  // conversation can't silently ride along into the next.
  // « Modifier avec <Expert> » from a file's preview (?ref=): the file comes pinned above the field
  // of the conversation it opened on, and leaves the address so a refresh does not pin it again. Kept
  // while that conversation stays open (the tray is emptied again as the rail loads); another
  // conversation drops it (Myriel, Leslie 30/10).
  const { addReference } = att;
  // The chat stays mounted while another tab of the expert shows: the address is read as it changes.
  const params = useSearchParams();
  const refParam = params.get("ref");
  const pinned = useRef<{ path: string; session: string | null } | null>(null);
  useEffect(() => {
    clearFiles();
    const p = pinned.current;
    if (!p) return;
    if ((activeSessionId ?? null) !== p.session) {
      pinned.current = null;
      return;
    }
    addReference(p.path);
  }, [activeSessionId, clearFiles, addReference]);
  useEffect(() => {
    if (!refParam) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", url);
    // Only a file of the drive is ever pinned, as the files routes and the turn itself accept.
    if (drivePathFault(refParam)) return;
    pinned.current = { path: refParam, session: url.searchParams.get("session") };
    if ((activeSessionId ?? null) === pinned.current.session) addReference(refParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refParam]);

  // « Envoyer » on a deliverable, « Envoi automatique » in the routines (?dire=): the instruction is
  // written in the field, for the member to read and send; dropped from the address so a refresh does
  // not write it again.
  const sayParam = params.get("dire");
  useEffect(() => {
    if (!sayParam) return;
    setDraft((d) => ({ text: sayParam, token: (d?.token ?? 0) + 1 }));
    const url = new URL(window.location.href);
    url.searchParams.delete("dire");
    window.history.replaceState(window.history.state, "", url);
  }, [sayParam]);

  // A message handed over by the home page ("Demander à mon équipe") is sent once, into a new
  // thread, and dropped from the URL so a refresh does not send it again. A `?q=` our own screens
  // did not hand over is only written in the field, for the member to read and send.
  const sentInitial = useRef(false);
  const models = useChatModels(agentId, profile);
  useEffect(() => {
    if (!initialMessage || sentInitial.current) return;
    if (initialMessage.send && activeSessionId) return;
    sentInitial.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("q");
    url.searchParams.delete("n");
    window.history.replaceState(window.history.state, "", url);
    if (!initialMessage.send) return setDraft((d) => ({ text: initialMessage.text, token: (d?.token ?? 0) + 1 }));
    // Sent with the model and effort chosen on the home's chat bar, named as this Expert lists it (the home read its list).
    void send(initialMessage.text, models.groups.length ? rememberedFor(models.groups) : rememberedSettings());
  }, [initialMessage, activeSessionId, send, models.groups]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Whether the user is pinned near the bottom — controls whether new tokens auto-scroll.
  const stickRef = useRef(true);
  // The distance from the bottom kept while earlier messages load above; dropped as soon as the user scrolls.
  const holdRef = useRef<number | null>(null);

  // Only a move up lets go of the bottom: a reply that grows by a long card between two frames
  // leaves the same scrollTop, and must not read as the member scrolling away.
  const topRef = useRef(0);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) stickRef.current = true;
    else if (el.scrollTop < topRef.current - 1) stickRef.current = false;
    topRef.current = el.scrollTop;
  };
  const release = () => {
    holdRef.current = null;
  };

  // A conversation opens on its last message.
  useEffect(() => {
    stickRef.current = true;
    holdRef.current = null;
  }, [activeSessionId]);

  const settle = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (stickRef.current) el.scrollTop = el.scrollHeight;
    else if (holdRef.current != null) el.scrollTop = el.scrollHeight - holdRef.current;
  }, []);
  useEffect(settle, [messages, loadingHistory, settle]);
  // Replies, cards and pictures lay out after the render: follow them too.
  const hasMessages = messages.length > 0;
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver(settle);
    observer.observe(el);
    return () => observer.disconnect();
  }, [settle, hasMessages, loadingHistory]);
  const showEarlier = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    stickRef.current = false;
    holdRef.current = el.scrollHeight - el.scrollTop;
  }, []);

  // What the member posts always shows: sending goes back to the bottom of the thread.
  // Writing in a proposal opened from a notification takes it up too: it joins the list, out of Updates.
  const { marks, update: updateMarks } = useChatMarks();
  const post = useCallback<typeof send>((...args) => {
    stickRef.current = true;
    holdRef.current = null;
    const open = threadId ? sessions.find((x) => x.session_id === threadId) : undefined;
    if (open && inUpdates(open, convKey(agentId, profile, open.session_id), marks)) updateMarks((m) => dig(m, convKey(agentId, profile, open.session_id)));
    return send(...args);
  }, [send, threadId, sessions, marks, updateMarks, agentId, profile]);

  // A command from the header or the profile: sent once the new conversation it asked for is open, never in another.
  const commandSent = useRef(0);
  useEffect(() => {
    if (!command || command.token === commandSent.current || activeSessionId) return;
    commandSent.current = command.token;
    void post(command.text);
  }, [command, activeSessionId, post]);

  // Updates reads from the top, newest first: never held at the bottom as a thread is.
  useEffect(() => {
    if (!updatesOpen) return;
    stickRef.current = false;
    holdRef.current = null;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ top: 0 }), 0);
    return () => clearTimeout(t);
  }, [updatesOpen]);

  // « Oui, vas-y » on an Updates card: said in its conversation once that conversation is open.
  useEffect(() => {
    if (!threadId || loadingHistory) return;
    const text = takeQueuedReply(threadId);
    if (text) void post(text);
  }, [threadId, loadingHistory, post]);

  // « Creuser avec Djénéba » on a card of the team's Updates: the new conversation starts with the card, sent at once,
  // and goes in her project of the same name once Hermes has named it.
  const fileNew = useRef<DugChat | null>(null);
  useEffect(() => {
    if (activeSessionId !== null || loadingHistory) return;
    const next = takeQueuedNewChat();
    if (!next) return;
    fileNew.current = next.projectId ? { projectId: next.projectId, known: sessions.map((s) => s.session_id) } : null;
    void post(next.text, models.groups.length ? rememberedFor(models.groups) : rememberedSettings());
  }, [activeSessionId, loadingHistory, post, models.groups, sessions]);
  useEffect(() => {
    const pending = fileNew.current;
    if (!pending || !activeSessionId || updatesOpen) return;
    fileNew.current = null;
    const projectId = dugChatProject(pending, activeSessionId);
    if (projectId) updateMarks((m) => placeIn(m, convKey(agentId, profile, activeSessionId), projectId));
  }, [activeSessionId, updatesOpen, updateMarks, agentId, profile]);

  const showWelcome = !updatesOpen && !loadingHistory && messages.length === 0;
  const centered = showWelcome && !profile;
  // Memoized so the per-token re-renders during streaming don't re-scan the thread list.
  const activeTitle = useMemo(
    () => {
      // A proposal is titled by its subject (else its routine), as in the list, never by Hermes's instructions.
      const s = sessions.find((x) => x.session_id === activeSessionId);
      return (s && isProposal(s) ? proposalLabel(s) : s?.routine ?? s?.title)?.trim();
    },
    [sessions, activeSessionId]
  );
  const headerTitle = updatesOpen ? "Updates" : activeTitle || (activeSessionId ? "Discussion" : "Nouvelle discussion");
  const projectId = activeSessionId ? marks.inProject?.[convKey(agentId, profile, activeSessionId)] : undefined;
  const activeProject = projectId ? (marks.projects ?? []).find((p) => p.id === projectId) ?? null : null;
  // The expert this chat talks to, dressed by the catalogue (name, portrait); null on the
  // instance's default home or while the list loads.
  const router = useRouter();
  const { experts } = useExpertsContext();
  const voiceExpert = useVoiceExpert();
  const expert = useMemo(
    () => (profile ? (experts.find((e) => e.agentId === agentId && e.profileId === profile) ?? null) : null),
    [experts, agentId, profile]
  );
  const pronoun = expert?.catalogueKey ? voiceExpert(expert.catalogueKey).pronoun : null;
  // Updates lives with Djénéba (Leslie, 14/12): an old link to another Expert's Updates opens hers.
  useEffect(() => {
    if (!updatesOpen || !expert) return;
    const host = updatesHost(experts);
    if (host && !(host.agentId === agentId && host.profileId === profile)) router.replace(`${agentTabPath(host.agentId, "chat", host.profileId)}?session=${UPDATES_SESSION}`);
  }, [updatesOpen, expert, experts, agentId, profile, router]);
  // « Bien démarrer » on every Expert's empty conversation, always (Leslie, 04/12: it went after some deliverables or
  // once done on one instance, and new instances of the same space never had it: « il faut que le bandeau
  // apparaisse tout le temps »). Nothing to read first, so it no longer appears and then goes.
  // Jamais dans le coffret de Noël, même avant que sa carte soit lue (Leslie, 20/12 : « on n'a pas besoin du Bien démarrer »).
  const coffretMode = useCoffretMode();
  const showIntro = Boolean(profile) && !coffret.card && !coffretMode;
  const instance = useMemo(() => agents.find((x) => x.agent37_id === agentId) ?? null, [agents, agentId]);
  // The expert's name when the chat targets one; the company chat otherwise (never the instance's
  // name, which the back office writes as the list of its Experts).
  const agentName = profile ? (expert?.displayName ?? expertDisplayName(profile)) : "Chat d’entreprise";
  // The avatar shown in the header, the welcome and beside each reply.
  const face = profile ? { displayName: agentName, photoUrl: expert?.photoUrl ?? null, gateway: null } : null;
  // "Son ordinateur" needs the screen the yelema-hermes image streams, from its revision 5 on
  // (image v1.1.0); an instance on another image, or on an older revision, has none to show.
  const full = useChatFull();
  const sidePanel = useChatSidePanel();
  const hasComputer = Boolean(profile) && hasScreen(instance);

  // The documents this discussion produced: the « Livrables » button of the chat's bar lists them.
  const [docs, setDocs] = useState<TurnDoc[]>([]);
  // The Google documents this discussion uses, the last one used first (Leslie, 31/10).
  const [google, setGoogle] = useState<(GoogleDoc & { usedAt: number | null })[]>([]);
  useEffect(() => {
    setDocs([]);
    setGoogle([]);
  }, [activeSessionId]);
  // The documents the client keeps first above this conversation (Leslie, 03/11).
  const pins = usePinnedDocs(activeSessionId ? `${agentId}:${profile ?? ""}:${activeSessionId}` : null);
  const pinnedFile = docs.find((d) => pins.pinned.includes(fileKey(d))) ?? null;
  const docsFolder = (docs[0] && citedFolder(docs[0].path.slice(0, docs[0].path.lastIndexOf("/")))) || driveFolder;
  const docsHref = `${agentTabPath(agentId, "files", profile)}${docsFolder ? `?dossier=${encodeURIComponent(docsFolder)}` : ""}`;
  const inHeader = Boolean(profile && actionsSlot);
  const previewSession = useMemo(() => ({ profile: profile ?? null, sessionId: activeSessionId ?? null }), [profile, activeSessionId]);

    const handleTriggerTableau = useCallback(() => {
    void send("/tableau");
  }, [send]);

  return (
    <DashboardProvider
      agentId={agentId}
      profile={profile}
      agentName={agentName}
      onTriggerTableau={handleTriggerTableau}
      isStreaming={isStreaming}
      messages={messages}
    >
    <PinnedDocsProvider value={pins}>
    <PreviewSiblings.Provider value={docs}>
    <PreviewSession.Provider value={previewSession}>
    <SidePanelSync hasComputer={hasComputer} />
    {EXPERT_DASHBOARD && openDashboard && onDashboardOpened && <OpenDashboardOnMount onDone={onDashboardOpened} />}
    <div className="flex h-full min-h-0">
    <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col wide:min-w-[400px]" {...att.dragHandlers}>
      {att.dragOver && <DropOverlay label={coffretMode ? "Dépose tes fichiers pour les joindre" : "Déposez vos fichiers pour les joindre"} />}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <ChatSessionsPanel />
          {/* Wide screen: the column of conversations folds away and comes back from here. */}
          <ConversationsToggle />
          {/* On an expert's page its photo and name already head the page: shown once. */}
          {face && !profile && <ExpertAvatar expert={face} size="sm" />}
          <div className="min-w-0">
            <h1 className="flex min-w-0 items-center gap-1.5 text-sm font-semibold leading-tight text-ink">
              {/* The project the conversation sits in, before its title: SACRI › Organigramme SACRI. */}
              {activeProject && (
                <>
                  <span className="grid size-4 shrink-0 place-items-center rounded-[5px] text-white" style={{ background: activeProject.color }} aria-hidden>
                    <Folder className="size-2.5" />
                  </span>
                  <span className="max-w-[14rem] shrink-0 truncate font-medium text-ink-3">{activeProject.name}</span>
                  <ChevronRight className="size-3 shrink-0 text-ink-3" aria-hidden />
                </>
              )}
              {updatesOpen && <Sparkles className="size-4 shrink-0 text-brand-ink" aria-hidden />}
              <span className="truncate">{renamed(headerTitle)}</span>
            </h1>
            {/* The company chat: never the instance's name (the back office names it after its Experts). */}
            {!profile && <p className="truncate text-xs text-ink-3">{agentName}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
        {profile && messages.length > 0 && <ConversationDocs agentId={agentId} docs={docs} google={google} folderHref={docsHref} />}
        {/* Le coffret de Noël : ni « … » ni ordinateur ni tableau de bord dans l'en-tête (Leslie, 14/12). */}
        {coffretMode ? null : inHeader && actionsSlot ? (
          createPortal(
            <ExpertMoreMenu onAction={onAction}>
              {hasComputer && <ComputerMenuItem />}
              {EXPERT_DASHBOARD ? <DashboardMenuItem /> : Boolean(profile) && <DashboardSoonFace />}
            </ExpertMoreMenu>,
            actionsSlot
          )
        ) : (
          <>
            {hasComputer && <ComputerButton />}
            {EXPERT_DASHBOARD && Boolean(profile) && <DashboardButton />}
          </>
        )}
        {/* An expert's new conversation lives in its list of conversations (Leslie, 28/10). */}
        {!profile && (
        <button
          type="button"
          onClick={startNewChat}
          aria-label="Nouvelle conversation"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-semibold text-ink hover:bg-soft"
        >
          <Plus className="h-4 w-4" />
          {/* Beside an open panel the chat is narrow: the icon says enough, the title keeps its room. */}
          <span className={cn("hidden sm:inline", sidePanel && "wide:hidden")}>Nouvelle conversation</span>
        </button>
        )}
        {/* Plein écran: in the corner, where a window is enlarged. */}
        <button
          type="button"
          onClick={() => setChatFull(!full)}
          aria-label={full ? "Réduire" : "Plein écran"}
          title={full ? "Réduire (Échap)" : "Plein écran"}
          className="hidden size-9 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-soft hover:text-ink lg:grid"
        >
          {full ? <Minimize2 className="h-[18px] w-[18px]" /> : <Maximize2 className="h-[18px] w-[18px]" />}
        </button>
        {/* The profile opens on the right: its button sits on that side, last (Leslie, 20/11). */}
        {profilePanel && <ProfilePanelToggle />}
        </div>
      </header>
      {messages.length > 0 &&
        (pinnedFile ? <PinnedFileRow agentId={agentId} doc={pinnedFile} /> : <GoogleDocsRow docs={google} />)}
      {/* Top: scrolling transcript when there are messages; the centered welcome heading when
          empty (justify-end seats it just above the composer). */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onWheel={release}
        onTouchMove={release}
        onKeyDown={release}
        className={cn(
          "min-h-0",
          showWelcome ? cn("flex flex-1 flex-col items-center px-4 pb-4", profile ? "justify-center" : "justify-end") : "flex-1 overflow-y-auto"
        )}
      >
        {updatesOpen ? (
          <UpdatesFeed />
        ) : loadingHistory ? (
          <div className="flex h-full items-center justify-center text-ink-3">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : messages.length > 0 ? (
          <>
          {/* The last known copy is on screen while the thread is read again: said, without moving anything. Never
              « Mise à jour » : that word is the platform's update strip at the top (Leslie, 07/12, read it as one). */}
          {refreshing && (
            <div role="status" className="pointer-events-none sticky top-0 z-10 h-0">
              <span className="absolute left-1/2 top-2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-soft px-2.5 py-0.5 text-[12px] text-ink-3 shadow-sm">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Derniers messages…
              </span>
            </div>
          )}
          <div ref={contentRef}>
            <ChatMessages messages={messages} isStreaming={isStreaming} sends={sends} face={face} driveFolder={driveFolder} onReply={(text) => void post(text)} onShowEarlier={showEarlier} onUnqueue={unqueue} onApproval={(id, rid, c) => void answerApproval(id, rid, c)} onModifyApproval={modifyApproval} onDocs={setDocs} onGoogle={setGoogle} routine={sessions.find((s) => s.session_id === activeSessionId)?.routine ?? null} pronoun={pronoun} />
          </div>
          </>
        ) : (
          <>
            {face && !profile && <ExpertAvatar expert={face} size="lg" className="mb-4 max-sm:hidden" />}
          {coffret.welcome ? (
            <p className="max-w-xl whitespace-pre-line rounded-2xl bg-soft px-5 py-4 text-left text-[16px] leading-relaxed text-ink">{coffret.welcome}</p>
          ) : (
            <h1 className="text-center font-display text-[26px] font-bold tracking-tight text-ink sm:text-[30px]">
              {profile ? (coffretMode ? `Que veux-tu confier à ${agentName} ?` : `Que voulez-vous confier à ${agentName} ?`) : "Que puis-je faire pour vous ?"}
            </h1>
          )}
            {!coffret.welcome && expert?.tagline && <p className="mt-2 max-w-md text-center text-[15px] text-ink-2">{expert.tagline}</p>}
          </>
        )}
      </div>

      {/* Composer wrapper — the STABLE 2nd child. Docked, it leaves the bottom-right corner to Yélé. Its chrome (docked vs bare centered) is a
          className swap so the ChatComposer inside never changes tree position. */}
      {/* An expert's chat keeps its bar at the bottom, full width, from the first screen on; only the company chat
          centres it (Leslie, 16/11). */}
      <div onFocusCapture={() => wakeInstance(agentId)} className={cn("relative", centered ? "w-full px-4 sm:px-6" : "bg-background px-4 py-3 sm:py-4 sm:pl-6 sm:pr-24")}>
        {/* No hard divider — a short fade dissolves the transcript into the composer instead. */}
        {!centered && (
          <div className="pointer-events-none absolute inset-x-0 -top-8 h-8 bg-gradient-to-t from-background to-transparent" />
        )}
        <div className={cn("mx-auto w-full", centered && "max-w-2xl")} aria-live="polite">
          {error && <p className="mb-2 rounded-xl bg-ko-pale px-3 py-2 text-[13px] text-ko">{error}</p>}
        </div>
        {profile && showWelcome && (
          <ExpertReadiness
            variant="banner"
            agentId={agentId}
            profileId={profile}
            expertName={agentName}
            pronoun={pronoun}
            onCommand={(text) => void post(text)}
            onOpenTools={() => router.push("/integrations/connecteurs")}
            className={cn("mb-3", centered && "max-w-2xl")}
          />
        )}
        {/* Only « Bien démarrer », and only for a while: the catalogue's requests are gone, and nothing
            takes their place, no help sentence either (Leslie, 03/11: « simplifier au max »). Just above the bar. */}
        {showWelcome && showIntro && (
          <button
            type="button"
            onClick={() => void post("/onboarding")}
            data-faire-connaissance
            className="mb-3 flex w-full items-center gap-3.5 rounded-[18px] border-[1.5px] border-brand bg-tint p-3.5 text-left text-ink transition-colors hover:bg-brand/15"
          >
            {face && <ExpertAvatar expert={face} size="md" />}
            <span className="min-w-0 flex-1 text-[16px] font-bold leading-snug">Bien démarrer</span>
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-on-brand">
              <ArrowRight className="size-[18px]" />
            </span>
          </button>
        )}
        {!centered && !coffret.closed && (
          <ApprovalAllowances
            agentId={agentId}
            profile={profile}
            expertName={profile ? agentName : "Votre Expert"}
            messages={messages}
            onRevoke={(line) => void post(`Ne fais plus sans me demander : ${line}`)}
          />
        )}
        {coffret.closed ? (
          <CoffretClosed expertName={agentName} filesHref={agentTabPath(agentId, "files", profile)} />
        ) : (
        <fieldset disabled={coffret.pending} className="contents">
        <ChatComposer
          agentId={agentId}
          isStreaming={isStreaming}
          att={att}
          onSend={post}
          onStop={stop}
          large={centered}
          focusToken={composerFocusToken}
          draft={draft}
          sessionId={activeSessionId ?? null}
          sessionModel={sessionModel}
        />
        </fieldset>
        )}
        <AiNotice name={profile ? agentName : null} className={centered ? "mx-auto max-w-2xl" : undefined} />
      </div>

      {/* Bottom: balances the vertical centering of the company chat. */}
      {centered && <div className="flex-1" />}
    </div>
      {hasComputer && (
        <>
          <ComputerPanel expert={{ name: agentName }} busy={isStreaming} onTakeOver={stop} />
          <ComputerDialog expert={{ name: agentName }} busy={isStreaming} onTakeOver={stop} onWrite={requestComposerFocus} />
        </>
      )}
      {profilePanel && <ExpertProfilePanel expert={profilePanel.expert} onTab={profilePanel.onTab} onOpenCall={profilePanel.onOpenCall} onCommand={profilePanel.onCommand} />}
      {Boolean(profile) && (
        <>
          <DashboardPanel />
          <DashboardDialog />
          <ShareDashboardModal />
        </>
      )}
    </div>
    </PreviewSession.Provider>
    </PreviewSiblings.Provider>
    </PinnedDocsProvider>
    </DashboardProvider>
  );
}

// The column of conversations also folds while a panel sits beside the chat (the profile, Son
// ordinateur, Tableau de bord): the button then opens it and puts that panel away, instead of
// doing nothing (Leslie, 23/11). The panel's own button brings it back.
function ConversationsToggle() {
  const folded = useChatListHidden();
  const sidePanel = useChatSidePanel();
  const dashboard = useDashboard();
  const computer = useComputer();
  const hidden = folded || sidePanel;
  function toggle() {
    if (!hidden) return setChatListHidden(true);
    setChatListHidden(false);
    setProfilePanel(false);
    dashboard.setPanelOpen(false);
    computer.setPanelOpen(false);
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={hidden ? "Afficher les conversations" : "Masquer les conversations"}
      title={hidden ? "Afficher les conversations" : "Masquer les conversations"}
      className="-ml-1.5 hidden size-9 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-soft hover:text-ink xl:grid"
    >
      {hidden ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
    </button>
  );
}
