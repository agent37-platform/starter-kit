"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { isUpcoming, type MeetingPage, type MeetingView } from "@/lib/meetings/view";
import { Button } from "@/components/ui/button";
import { groupMeetings } from "@/lib/meetings/groups";
import { cn } from "@/lib/utils";
import { MeetingRows, type RowActions } from "./MeetingList";

const SEARCH_DELAY_MS = 300;

const isHeld = (m: MeetingView): boolean => !isUpcoming(m.status);

interface Found {
  query: string;
  items: MeetingView[];
  next: string | null;
}

function MoreButton({ label, onMore }: { label: string; onMore: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      className="mx-auto rounded-full"
      onClick={async () => {
        setBusy(true);
        try {
          await onMore();
        } catch (e) {
          toast.error((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy && <Loader2 className="animate-spin" />} {label}
    </Button>
  );
}

export function MeetingHistory({
  expertName,
  items,
  hasMore,
  more,
  search,
  headerAction,
  ...actions
}: {
  headerAction?: React.ReactNode;
  items: MeetingView[];
  hasMore: boolean;
  more: () => Promise<void>;
  search: (before: string | null, query: string | null) => Promise<MeetingPage>;
} & RowActions & { expertName: string }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wanted = query.trim();

  useEffect(() => {
    if (!wanted) {
      setFound(null);
      setError(null);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      search(null, wanted)
        .then((page) => live && setFound({ query: wanted, ...page }))
        .catch((e: Error) => live && setError(e.message));
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [wanted, search]);

  const searchMore = async () => {
    if (!found?.next) return;
    const page = await search(found.next, found.query);
    setFound((current) => (current?.query === found.query ? { ...current, items: [...current.items, ...page.items], next: page.next } : current));
  };

  const searching = wanted !== "";
  const shown = (searching ? (found?.query === wanted ? found.items : null) : items)?.filter(isHeld) ?? null;
  const groups = groupMeetings(searching ? [] : items);
  const [tab, setTab] = useState<Tab>("all");
  const [allSent, setAllSent] = useState(false);
  const [allNone, setAllNone] = useState(false);
  const sentShown = allSent ? groups.sent : groups.sent.slice(0, SENT_FIRST);
  const noneOpen = groups.none.filter((m) => m.status !== "empty");
  const noneShown = allNone ? groups.none : noneOpen.length ? noneOpen.slice(0, NONE_FIRST) : [];
  const noneFolded = groups.none.length - noneShown.length;

  return (
    <section aria-label="Vos réunions et comptes rendus" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold text-ink">Vos réunions et comptes rendus</h2>
        {headerAction}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex h-10 min-w-[12rem] flex-1 items-center gap-2 rounded-xl border border-line bg-surface px-3 focus-within:border-brand">
          <Search className="size-4 shrink-0 text-ink-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError(null);
            }}
            placeholder="Rechercher une réunion"
            aria-label="Rechercher une réunion"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button type="button" aria-label="Effacer" onClick={() => setQuery("")} className="grid size-6 place-items-center rounded-md text-ink-3 hover:text-ink">
              <X className="size-4" />
            </button>
          )}
        </label>
        {!searching && (
          <div role="tablist" aria-label="Filtrer les réunions" className="flex rounded-xl border border-line bg-surface p-0.5 max-sm:w-full">
            {TABS.map(([key, label]) => {
              const n = key === "todo" ? groups.todo.length : key === "sent" ? groups.sent.length : null;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={cn("h-9 flex-1 whitespace-nowrap rounded-[10px] px-3 text-[14px] font-medium text-ink-2", tab === key && "bg-tint font-semibold text-brand-ink")}
                >
                  {label}
                  {n !== null && n > 0 && <span className="ml-1 opacity-70">{n}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {error && <p className="text-sm text-ko">{error}</p>}
      {!shown && !error && (
        <p className="flex items-center justify-center gap-2 py-6 text-sm text-ink-3">
          <Loader2 className="size-4 animate-spin" /> Recherche…
        </p>
      )}
      {shown && !shown.length && <p className="py-6 text-center text-[13px] text-ink-3">{searching ? "Aucune réunion trouvée." : `Les réunions de ${expertName} et leurs comptes rendus apparaîtront ici.`}</p>}

      {searching && shown && shown.length > 0 && <MeetingRows items={shown} {...actions} />}

      {!searching && shown && shown.length > 0 && (
        <>
          {tab !== "sent" && groups.todo.length > 0 && (
            <Block title="À traiter" count={groups.todo.length}>
              <MeetingRows items={groups.todo} {...actions} />
            </Block>
          )}
          {tab !== "todo" && groups.sent.length > 0 && (
            <Block title="Comptes rendus envoyés" count={groups.sent.length}>
              <MeetingRows items={tab === "sent" ? groups.sent : sentShown} {...actions} />
              {tab !== "sent" && groups.sent.length > SENT_FIRST && (
                <Button variant="outline" size="sm" className="mx-auto mt-1 rounded-full" onClick={() => setAllSent((v) => !v)}>
                  {allSent ? "Voir moins" : `Voir les ${groups.sent.length - SENT_FIRST} autres`}
                </Button>
              )}
            </Block>
          )}
          {tab === "all" && groups.none.length > 0 && (
            <Block title="Sans compte rendu" count={groups.none.length}>
              <div className="overflow-hidden rounded-2xl border border-line bg-surface">
                {noneShown.length > 0 && <MeetingRows items={noneShown} bare {...actions} />}
                {(noneFolded > 0 || allNone) && (
                  <button
                    type="button"
                    aria-expanded={allNone}
                    onClick={() => setAllNone((v) => !v)}
                    className={cn("flex w-full items-center justify-between px-4 py-3 text-left text-[14px] font-medium text-ink-2 hover:bg-soft", noneShown.length > 0 && "border-t border-line")}
                  >
                    {allNone ? "Voir moins" : noneShown.length ? `${noneFolded} autres` : `${noneFolded} réunions sans échange`}
                    <ChevronDown className={cn("size-4 text-ink-3 transition-transform", allNone && "rotate-180")} />
                  </button>
                )}
              </div>
            </Block>
          )}
        </>
      )}
      {searching
        ? found?.query === wanted && found.next && <MoreButton label="Chercher plus loin" onMore={searchMore} />
        : hasMore && <MoreButton label="Réunions plus anciennes" onMore={more} />}
    </section>
  );
}

type Tab = "all" | "todo" | "sent";
const TABS: [Tab, string][] = [
  ["all", "Toutes"],
  ["todo", "À traiter"],
  ["sent", "Envoyés"],
];
const SENT_FIRST = 3;
const NONE_FIRST = 2;

function Block({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div className="mt-2 flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-[12.5px] font-semibold uppercase tracking-wide text-ink-2">
        {title}
        <span className="rounded-full bg-tint px-2 text-[12px] normal-case tracking-normal text-brand-ink">{count}</span>
      </h3>
      {children}
    </div>
  );
}
