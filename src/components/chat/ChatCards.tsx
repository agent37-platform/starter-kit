"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock, ExternalLink, Link2, Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { answeredPicks, choiceAnswer, replySegments, type ChoiceQuestion } from "@/lib/chat-cards";
import { isConnectionActive } from "@/lib/expert-tools";
import { catalogToolkit, composioLogoUrl } from "@/lib/integration-catalog";
import { httpsUrl } from "@/lib/markdown-safety";
import type { IntegrationConnectResult, IntegrationConnection, IntegrationConnectionsResult } from "@/lib/types";
import { cn } from "@/lib/utils";
import { STATE_LABEL, decide, decisionMessage, evolutionPath, evolutionSteps, parseEvolution, serializeEvolution, type Decision, type Evolution } from "@/lib/evolutions";
import { contentUrl, thumbUrl } from "@/components/files/types";
import { ToolLogo } from "@/components/integrations/ToolLogo";
import { Markdown } from "./Markdown";

// A reply with the cards its Expert laid in it (lib/chat-cards.ts), in the order written (Leslie, 01/12).
// `onReply` is there only while the reply can still be answered (the conversation's last one); `next` is what the
// member wrote after it, which tells a choice card already answered.
export function ReplyWithCards({
  content,
  agentId,
  profileId,
  onReply,
  next,
}: {
  content: string;
  agentId: string;
  profileId?: string | null;
  onReply?: (text: string) => void;
  next?: string | null;
}) {
  const segments = useMemo(() => replySegments(content), [content]);
  return (
    <>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          <Markdown key={i} content={s.text} agentId={agentId} profileId={profileId} />
        ) : s.card.kind === "evolution" ? (
          <EvolutionCard key={i} id={s.card.id} agentId={agentId} onReply={onReply} />
        ) : s.card.kind === "connect" ? (
          <ConnectCard key={i} slug={s.card.slug} agentId={agentId} onReply={onReply} />
        ) : (
          <ChoiceCard key={i} questions={s.card.questions} submit={s.card.submit} onReply={onReply} next={next} />
        )
      )}
    </>
  );
}

const POLL_MS = 4000;
const WAIT_MS = 3 * 60_000;

const sameTool = (c: IntegrationConnection, slug: string) => (c.toolkitSlug ?? "").toLowerCase() === slug && isConnectionActive(c);

function ConnectCard({ slug, agentId, onReply }: { slug: string; agentId: string; onReply?: (text: string) => void }) {
  const tool = catalogToolkit(slug);
  const name = tool?.name ?? slug.replace(/[_-]+/g, " ").replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const [account, setAccount] = useState<IntegrationConnection | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const told = useRef(false);

  const read = useCallback(async () => {
    const { connections } = await apiFetch<IntegrationConnectionsResult>(`/api/agents/${agentId}/integrations/connections`);
    const found = connections.find((c) => sameTool(c, slug)) ?? null;
    setAccount(found);
    return found;
  }, [agentId, slug]);

  useEffect(() => {
    read().catch(() => setAccount(null));
  }, [read]);

  // While the sign-in happens in its window: read again until the tool is there, then the Expert picks up.
  useEffect(() => {
    if (!waitUntil) return;
    const t = setInterval(() => {
      if (Date.now() > waitUntil) return setWaitUntil(null);
      read()
        .then((found) => {
          if (!found) return;
          setWaitUntil(null);
          if (onReply && !told.current) {
            told.current = true;
            onReply(`${name} est connecté, tu peux reprendre.`);
          }
        })
        .catch(() => undefined);
    }, POLL_MS);
    return () => clearInterval(t);
  }, [waitUntil, read, onReply, name]);

  async function connect() {
    setBusy(true);
    try {
      const { redirectUrl } = await apiFetch<IntegrationConnectResult>(`/api/agents/${agentId}/integrations/connect`, {
        method: "POST",
        body: JSON.stringify({ toolkit: slug }),
      });
      const page = httpsUrl(redirectUrl);
      if (!page) throw new Error("La connexion n’a pas pu démarrer. Réessayez dans un instant.");
      window.open(page, "yelema-connexion", "popup,width=520,height=720");
      setWaitUntil(Date.now() + WAIT_MS);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const connected = Boolean(account);
  return (
    <div data-chat-card="connect" className="my-3 overflow-hidden rounded-2xl border border-line bg-surface">
      {!connected && (
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 text-sm font-medium text-ink-2">
          <Link2 className="size-4" aria-hidden /> Outil à connecter
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
        <ToolLogo logo={tool?.logo ?? composioLogoUrl(slug)} name={name} className="border border-line bg-surface" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{name}</p>
          <p className="truncate text-sm text-ink-2">{connected ? account?.email || account?.accountName || "Compte connecté" : tool?.description ?? "Pour que votre Expert s’en serve"}</p>
        </div>
        {account === undefined ? null : connected ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Check className="size-4" aria-hidden /> Connecté
          </span>
        ) : (
          <button
            type="button"
            onClick={connect}
            disabled={busy || waitUntil !== null}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-4 text-sm font-semibold text-white disabled:opacity-70"
          >
            {(busy || waitUntil !== null) && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {waitUntil !== null ? "En attente de la connexion" : "Connecter"}
          </button>
        )}
      </div>
    </div>
  );
}

function ChoiceCard({ questions, submit, onReply, next }: { questions: ChoiceQuestion[]; submit: string; onReply?: (text: string) => void; next?: string | null }) {
  const answered = answeredPicks(questions, next);
  const [picks, setPicks] = useState<number[]>(() => questions.map((q) => q.advised));
  const [sent, setSent] = useState(false);

  if (answered || sent) {
    const chosen = answered ?? picks;
    return (
      <div data-chat-card="choice-done" className="my-3 flex items-start gap-2.5 rounded-2xl border border-line bg-surface px-4 py-3 text-sm text-ink-2">
        <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
        <span>
          <strong className="font-semibold text-ink">Vos choix : </strong>
          {questions.map((q, i) => q.options[chosen[i]]).join(", ")}
        </span>
      </div>
    );
  }
  const open = Boolean(onReply);
  return (
    <div data-chat-card="choice" className="my-3 overflow-hidden rounded-2xl border border-line bg-surface">
      {questions.map((q, qi) => (
        <fieldset key={qi} className="border-t border-line px-4 py-3.5 first:border-t-0" disabled={!open}>
          <legend className="sr-only">{q.question}</legend>
          <p aria-hidden className="mb-2 font-semibold text-ink">{q.question}</p>
          <div className={cn("flex flex-col gap-1", q.options.every((o) => o.length <= 8) && "flex-row flex-wrap")}>
            {q.options.map((o, oi) => {
              const on = picks[qi] === oi;
              return (
                <label key={oi} className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-[15px] text-ink", on && "bg-brand/10")}>
                  <input
                    type="radio"
                    name={`q${qi}-${q.question}`}
                    checked={on}
                    onChange={() => setPicks((p) => p.map((v, i) => (i === qi ? oi : v)))}
                    className="mt-1 size-4 accent-[var(--brand)]"
                  />
                  <span>
                    {o}
                    {oi === q.advised && q.options.length > 2 && (
                      <span className="ml-1.5 whitespace-nowrap rounded-full border border-line px-2 py-px text-xs font-semibold text-brand">conseillé</span>
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      {open && (
        <div className="flex justify-end border-t border-line px-4 py-3">
          <button
            type="button"
            onClick={() => {
              setSent(true);
              onReply?.(choiceAnswer(questions, picks));
            }}
            className="h-10 w-full rounded-full bg-brand px-5 text-sm font-semibold text-white sm:w-auto"
          >
            {submit}
          </button>
        </div>
      )}
    </div>
  );
}

const EVOLUTION_POLL_MS = 20_000;
const SETTLED = new Set(["en-ligne", "refusee"]);

// « Soumettre un besoin » (installation SACRI, 02/12): the request as the Expert filed it in the drive, before and after,
// what changes, and how far it got; read again while the developer has not answered (lib/evolutions.ts).
function EvolutionCard({
  id,
  agentId,
  onReply,
}: {
  id: string;
  agentId: string;
  onReply?: (text: string) => void;
}) {
  const [evo, setEvo] = useState<Evolution | null | undefined>(undefined);
  const [modified, setModified] = useState<number | null>(null);
  const [raw, setRaw] = useState<string | null>(null);
  const [busy, setBusy] = useState<Decision | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      try {
        const res = await fetch(
          `${contentUrl(agentId, evolutionPath(id), "inline")}&t=${Date.now()}`,
          { cache: "no-store" },
        );
        const body = res.ok ? await res.text() : null;
        const e = parseEvolution(body, id);
        if (stop) return;
        setRaw(body);
        setEvo(e);
        // The images are versioned on the last decision, so a poll does not fetch them again.
        setModified(
          e ? Date.parse(e.decidedAt ?? e.askedAt ?? "") || null : null,
        );
        if (e && !SETTLED.has(e.state))
          timer = setTimeout(read, EVOLUTION_POLL_MS);
      } catch {
        if (!stop) setEvo((v) => (v === undefined ? null : v));
      }
    };
    void read();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [agentId, id]);

  if (evo === undefined)
    return (
      <div
        data-chat-card="evolution-loading"
        className="my-3 h-40 animate-pulse rounded-2xl border border-line bg-soft/60"
      />
    );
  if (!evo) return null;

  const live = evo.state === "en-ligne";
  const stopped = evo.state === "refusee";
  const pill = live
    ? "bg-ok-pale text-ok"
    : stopped
      ? "bg-ko-pale text-ko"
      : "bg-amber-50 text-amber-700";
  const dev = evo.developer?.name ?? "votre développeur";
  const when = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleTimeString("fr-FR", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : null;
  const meta =
    evo.state === "a-valider"
      ? `À valider ici. Ensuite, le code part chez ${dev} pour la mise en ligne.`
      : evo.state === "validee"
        ? `Validée par ${evo.decidedBy ?? "vous"}${when(evo.decidedAt) ? ` à ${when(evo.decidedAt)}` : ""}, le code est chez ${dev} pour la mise en ligne.`
        : evo.state === "en-ligne"
          ? `Validée par ${evo.decidedBy ?? "vous"}${when(evo.decidedAt) ? ` à ${when(evo.decidedAt)}` : ""}, en ligne pour toute l’équipe.`
          : evo.state === "a-modifier"
            ? `Modification demandée${evo.decidedBy ? ` par ${evo.decidedBy}` : ""}${evo.note ? ` : « ${evo.note} »` : ""}. La nouvelle version arrive ici.`
            : `Refusée${evo.decidedBy ? ` par ${evo.decidedBy}` : ""}${evo.note ? ` : « ${evo.note} »` : ""}. Rien n’est mis en ligne.`;
  // The answer is written in the request's file first (the card and the Expert read the same state), then said to the Expert.
  const answer = async (d: Decision) => {
    if (!onReply || busy) return;
    setBusy(d);
    try {
      const me = await apiFetch<{ firstName?: string; lastName?: string }>(
        "/api/account",
      ).catch(() => null);
      const by =
        [me?.firstName, me?.lastName].filter(Boolean).join(" ") || "Vous";
      const next = decide(evo, d, by, null);
      const res = await fetch(
        `/api/agents/${agentId}/files/content?path=${encodeURIComponent(evolutionPath(evo.id))}&overwrite=true`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: serializeEvolution(next, raw),
        },
      );
      if (!res.ok) throw new Error();
      setEvo(next);
      onReply(decisionMessage(evo, d, null));
    } catch {
      toast.error("La réponse n’a pas pu être enregistrée. Réessayez.");
    } finally {
      setBusy(null);
    }
  };
  const ask = evo.state === "a-valider" && Boolean(onReply);
  const shot = (path: string | null, label: string, accent: boolean) =>
    path && (
      <figure className="flex min-w-0 flex-col gap-1.5">
        <figcaption
          className={cn(
            "text-xs font-semibold",
            accent ? "text-brand-ink" : "text-ink-3",
          )}
        >
          {label}
        </figcaption>
        <a
          href={contentUrl(agentId, path, "inline", modified)}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden rounded-xl border border-line bg-surface"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={thumbUrl(agentId, path, 640, modified)}
            alt={label}
            className="block h-auto w-full"
          />
        </a>
      </figure>
    );
  const steps = evolutionSteps(evo);
  return (
    <div
      data-chat-card="evolution"
      className="my-3 max-w-[660px] overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pb-1 pt-3.5">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-bold text-brand-ink">
          <Wand2 className="size-4" aria-hidden />
          Évolution de votre app
        </span>
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-[12.5px] font-semibold max-sm:ml-0",
            pill,
          )}
        >
          {live ? (
            <Check className="size-3.5" aria-hidden />
          ) : (
            <Clock className="size-3.5" aria-hidden />
          )}
          {STATE_LABEL[evo.state]}
        </span>
      </div>
      <p className="px-4 pb-2.5 pt-0.5 text-[17px] font-bold leading-snug tracking-[-0.01em] text-ink">
        {evo.title}
      </p>
      {(evo.before || evo.after) && (
        <div
          className={cn(
            "mx-4 grid gap-3 rounded-xl border border-line bg-soft/50 p-3",
            evo.before && evo.after && "sm:grid-cols-2",
          )}
        >
          {evo.before && (
            <div className={cn(evo.after && "max-sm:hidden")}>
              {shot(evo.before, "Aujourd’hui", false)}
            </div>
          )}
          {shot(evo.after, "Proposé", true)}
        </div>
      )}
      {evo.changes.length > 0 && (
        <ul className="flex flex-col gap-1.5 px-4 pt-3 text-sm leading-snug text-ink-2">
          {evo.changes.map((c, i) => (
            <li
              key={i}
              className="relative pl-4 before:absolute before:left-1 before:top-[7px] before:size-1.5 before:rounded-full before:bg-brand"
            >
              {c}
            </li>
          ))}
        </ul>
      )}
      <ol
        className="mx-4 mt-3.5 flex border-t border-line pt-3"
        aria-label="Avancement"
      >
        {steps.map((s, i) => (
          <li
            key={i}
            className={cn(
              "relative flex flex-1 flex-col gap-1.5 text-xs",
              s.status === "current"
                ? "font-semibold text-ink"
                : s.status === "done"
                  ? "text-ink-2"
                  : "text-ink-3",
            )}
          >
            {i < steps.length - 1 && (
              <span
                aria-hidden
                className={cn(
                  "absolute left-[22px] right-0 top-[10px] h-0.5",
                  s.status === "done" ? "bg-ok" : "bg-soft-2",
                )}
              />
            )}
            <span
              className={cn(
                "relative z-[1] grid size-[22px] place-items-center rounded-full text-[11px] font-bold",
                s.status === "done"
                  ? "bg-ok text-white"
                  : s.status === "current"
                    ? "bg-amber-50 text-amber-700 ring-2 ring-amber-200"
                    : s.status === "stopped"
                      ? "bg-ko text-white"
                      : "bg-soft-2 text-ink-3",
              )}
            >
              {s.status === "done" ? (
                <Check className="size-3" aria-hidden />
              ) : s.status === "current" ? (
                <Clock className="size-3" aria-hidden />
              ) : (
                i + 1
              )}
            </span>
            <span className="pr-1">{s.label}</span>
          </li>
        ))}
      </ol>
      <p className="px-4 pt-3 text-[12.5px] text-ink-3">{meta}</p>
      {ask && (
        <div className="flex flex-wrap gap-2 px-4 pb-4 pt-3">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void answer("valider")}
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-60"
          >
            {busy === "valider" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
            Valider
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void answer("modifier")}
            className="inline-flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-soft disabled:opacity-60"
          >
            Demander une modification
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void answer("refuser")}
            className="inline-flex h-10 items-center rounded-full px-3 text-sm font-semibold text-ink-3 hover:text-ink disabled:opacity-60"
          >
            Refuser
          </button>
          {(evo.mockup ?? evo.after) && (
            <a
              href={contentUrl(agentId, (evo.mockup ?? evo.after)!, "inline", modified)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-brand-ink hover:underline sm:ml-auto"
            >
              <ExternalLink className="size-4" aria-hidden />
              Voir la maquette
            </a>
          )}
        </div>
      )}
      <div className={cn("flex flex-wrap gap-2 px-4 pb-4 pt-3", ask && "hidden")}>
        {live && evo.link ? (
          <a
            href={evo.link}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-on-brand"
          >
            <ExternalLink className="size-4" aria-hidden />
            Ouvrir
          </a>
        ) : (evo.mockup ?? evo.after) ? (
          <a
            href={contentUrl(
              agentId,
              (evo.mockup ?? evo.after)!,
              "inline",
              modified,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-soft"
          >
            <ExternalLink className="size-4" aria-hidden />
            Voir la maquette
          </a>
        ) : null}
        {onReply && !stopped && (
          <button
            type="button"
            onClick={() =>
              onReply(
                live
                  ? `Je voudrais un ajustement sur « ${evo.title} ».`
                  : `Je voudrais modifier ma demande « ${evo.title} ».`,
              )
            }
            className="inline-flex h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-soft"
          >
            {live ? "Demander un ajustement" : "Modifier ma demande"}
          </button>
        )}
      </div>
    </div>
  );
}
