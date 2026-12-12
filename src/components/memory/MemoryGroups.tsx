"use client";

import { safeHref } from "@/lib/markdown-safety";
import { useState } from "react";
import { ChevronDown, FileText, Globe, MoreHorizontal, NotebookPen, Plus, Search, X } from "lucide-react";
import { groupByUnit, type MemoryItem, type MemoryList, type MemoryStatus } from "@/lib/memory";
import { memoryErrorText } from "@/lib/memory-input";
import { paginate } from "@/lib/paginate";
import { cn } from "@/lib/utils";
import { Pager } from "@/components/Pager";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const STATUS: Record<MemoryStatus, { label: string; variant: "success" | "warning" | "muted" | "destructive" }> = {
  pending: { label: "Envoi en cours", variant: "warning" },
  synced: { label: "Lisible par les Experts", variant: "success" },
  skipped: { label: "Non envoyé", variant: "muted" },
  error: { label: "Envoi impossible", variant: "destructive" },
};
const PER_PAGE = 10;

// Still on its way after a failed try: « En attente », not « Envoi en cours » for hours (Leslie, 02/12); the line
// under it says why.
function badgeOf(item: MemoryItem) {
  return item.status === "pending" && item.error ? { label: "En attente", variant: "muted" as const } : STATUS[item.status];
}

interface ItemActions {
  onToggle: (item: MemoryItem) => void;
  onRemove: (item: MemoryItem) => void;
  /** A new file for a document: the old one is kept as its previous version. */
  onNewVersion?: (item: MemoryItem) => void;
}

type AddKind = "note" | "documents" | "site";

// One line per department the member reads, empty ones too, so it is plain where a document may go
// (Leslie, 06/11, option B): its count, its own « + » (a note, documents, a site, for that department),
// and its documents folded under it. The first line with documents is open.
// Leslie, 12/12 : « rendre plus facile la recherche de document déjà rentré par le contexte et par type, car là tout
// est pêle-mêle ». A search (title, file name, address, note) and one type at a time; inside a type, by title.
type Kind = "all" | MemoryItem["kind"];
const KINDS: { id: Kind; label: string }[] = [
  { id: "all", label: "Tout" },
  { id: "document", label: "Documents" },
  { id: "website", label: "Sites" },
  { id: "note", label: "Notes" },
];
const plain = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const KIND_ORDER: Record<string, number> = { document: 0, website: 1, note: 2 };

export function MemoryGroups({
  list,
  onAdd,
  ...actions
}: { list: MemoryList; onAdd?: (unit: string | null, kind: AddKind) => void } & ItemActions) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const q = plain(query.trim());
  const matches = (i: MemoryItem) =>
    (kind === "all" || i.kind === kind) && (!q || [i.title, i.fileName, i.url, i.note].some((v) => plain(v).includes(q)));
  const sorted = [...list.items].sort((a, b) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || plain(a.title).localeCompare(plain(b.title), "fr"));
  const filtering = !!q || kind !== "all";
  const shownItems = sorted.filter(matches);
  // While searching or filtering, only the departments with a result, all open.
  const groups = groupByUnit(shownItems, list.units, !filtering);
  const firstFull = groups.findIndex((g) => g.items.length > 0);
  const canAdd = (unit: string | null) => (unit === null ? list.canDepositForAll : (list.units.find((u) => u.id === unit)?.canDeposit ?? false));
  const countOf = (k: Kind) => (k === "all" ? list.items.length : list.items.filter((i) => i.kind === k).length);
  return (
    <>
      {list.items.length > 0 && (
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-line bg-surface px-4 focus-within:border-brand">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Chercher un document, un site, une note"
              aria-label="Chercher dans la mémoire"
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3"
            />
            {query && (
              <button type="button" aria-label="Effacer la recherche" onClick={() => setQuery("")} className="grid size-7 place-items-center rounded-full text-ink-3 hover:bg-soft">
                <X className="size-3.5" />
              </button>
            )}
          </label>
          <div role="radiogroup" aria-label="Type" className="flex shrink-0 gap-1 overflow-x-auto">
            {KINDS.filter((k) => k.id === "all" || countOf(k.id) > 0).map((k) => (
              <button
                key={k.id}
                type="button"
                role="radio"
                aria-checked={kind === k.id}
                onClick={() => setKind(k.id)}
                className={cn(
                  "h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold",
                  kind === k.id ? "bg-ink text-surface" : "border border-line bg-surface text-ink-2 hover:bg-soft"
                )}
              >
                {k.label} <span className={kind === k.id ? "opacity-70" : "text-ink-3"}>{countOf(k.id)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {filtering && shownItems.length === 0 ? (
        <p className="mt-3 rounded-[22px] border border-line bg-surface p-6 text-center text-sm text-ink-3">Rien ne correspond.</p>
      ) : (
        <div className="mt-3 divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface">
          {groups.map((g, i) => (
            <Group
              key={`${g.unit ?? ""}:${filtering ? `${kind}:${q}` : ""}`}
              name={g.name}
              items={g.items}
              defaultOpen={filtering ? g.items.length > 0 : i === firstFull}
              onAdd={onAdd && canAdd(g.unit) ? (k) => onAdd(g.unit, k) : undefined}
              {...actions}
            />
          ))}
        </div>
      )}
    </>
  );
}

function Group({
  name,
  items,
  defaultOpen,
  onAdd,
  ...actions
}: { name: string; items: MemoryItem[]; defaultOpen: boolean; onAdd?: (kind: AddKind) => void } & ItemActions) {
  const [open, setOpen] = useState(defaultOpen);
  const [page, setPage] = useState(1);
  const shown = paginate(items, page, PER_PAGE);
  const empty = items.length === 0;
  const count = empty ? "Rien pour l’instant" : items.length === 1 ? "1 document" : `${items.length} documents`;
  return (
    <section>
      <div className="flex min-h-16 items-center gap-2 pl-5 pr-3">
        {empty ? (
          <h3 className="min-w-0 flex-1 truncate py-4 font-semibold text-ink-3">{name}</h3>
        ) : (
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 py-4 text-left">
            <h3 className="truncate font-bold text-ink">{name}</h3>
          </button>
        )}
        <span className={cn("shrink-0 text-[13px]", empty ? "text-ink-3" : "text-ink-2")}>{count}</span>
        {onAdd && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Ajouter pour ${name}`}
                className="grid size-11 shrink-0 place-items-center rounded-full text-brand-ink hover:bg-tint"
              >
                <span className="grid size-8 place-items-center rounded-full border border-line bg-surface">
                  <Plus className="h-4 w-4" />
                </span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuItem onSelect={() => onAdd("note")}>
                <NotebookPen className="size-4 text-ink-3" /> Une note
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAdd("documents")}>
                <FileText className="size-4 text-ink-3" /> Des documents
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onAdd("site")}>
                <Globe className="size-4 text-ink-3" /> Un site web
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {empty ? (
          <span className="size-9 shrink-0" aria-hidden />
        ) : (
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? `Replier ${name}` : `Déplier ${name}`}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-soft hover:text-ink"
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </button>
        )}
      </div>
      {open && !empty && (
        <div className="border-t border-line bg-soft/40 px-5 pb-3">
          <ul className="divide-y divide-line">
            {shown.items.map((item) => (
              <Item key={item.id} item={item} {...actions} />
            ))}
          </ul>
          <Pager page={shown} total={items.length} size={PER_PAGE} onPage={setPage} />
        </div>
      )}
    </section>
  );
}

function Item({ item, onToggle, onRemove, onNewVersion }: { item: MemoryItem } & ItemActions) {
  return (
    <li className="py-4">
      {/* The badge stays on the right of its line, however long the link (Leslie, 02/12). */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h4 className="break-words font-semibold text-ink">{item.title}</h4>
          <p className="text-[13px] text-ink-3">
            {item.kind === "document" ? (
              <a href={`/api/memory/items/${item.id}/file`} download className="font-semibold text-brand-ink underline-offset-2 hover:underline">
                {item.fileName ?? "Document"}
              </a>
            ) : item.kind === "note" ? (
              "Note"
            ) : item.url ? (
              <span className="flex min-w-0">
                {/* A long link on one line, cut at the end; the whole address shows on hover and opens on a click. */}
                <a
                  href={safeHref(item.url)}
                  target="_blank"
                  rel="noreferrer"
                  title={item.url}
                  className="min-w-0 truncate font-semibold text-brand-ink underline-offset-2 hover:underline"
                >
                  {item.url.replace(/^https?:\/\//, "")}
                </a>
              </span>
            ) : (
              "Site web"
            )}
            {item.kind === "document" && item.version && item.version > 1 && <span>, version {item.version}</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {/* Read by the Experts is the normal case: only what differs is said (Leslie, 06/11). */}
          {(!item.active || item.status !== "synced") && (
            <Badge variant={item.active ? badgeOf(item).variant : "muted"} className="whitespace-nowrap">
              {item.active ? badgeOf(item).label : "Désactivé"}
            </Badge>
          )}
          {/* Its two actions in a « … » menu, as on the other lists: not two buttons on every row. */}
          {item.canEdit && (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Actions sur ${item.title}`}
                  className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-soft hover:text-ink"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {item.kind === "document" && onNewVersion && (
                  <DropdownMenuItem onSelect={() => onNewVersion(item)}>Déposer une nouvelle version</DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => onToggle(item)}>{item.active ? "Désactiver" : "Réactiver"}</DropdownMenuItem>
                <DropdownMenuItem className="text-ko" onSelect={() => onRemove(item)}>
                  Supprimer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
      {item.error && item.active && item.status !== "synced" && <p className="mt-2 text-sm text-ink-3">{memoryErrorText(item.error)}</p>}
      {item.note && <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm text-ink-2">{item.note}</p>}
    </li>
  );
}
