"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckSquare, ChevronRight, Download, ExternalLink, FileText, Folder, FolderOpen, Lock, MoreHorizontal, Repeat, Search, Trash2, Upload, X } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BackButton } from "@/components/ui/back-button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { useExpertsContext } from "@/components/experts/ExpertsProvider";
import { useOwnAgentId } from "@/components/conversations/useAllConversations";
import { Preview as DocPreview } from "@/components/chat/DocumentCards";
import { ReducedImage } from "@/components/files/FilePreview";
import { FilePreview } from "@/components/files/FilePreview";
import { contentUrl, formatMtime, thumbUrl, type FileEntry } from "@/components/files/types";
import { isNew, markSeen, useAllDeliverables, type Deliverable } from "@/components/files/useAllDeliverables";
import { useDriveTrees } from "@/components/files/useDriveTrees";
import { hiddenKey, useDeferredDelete, type DeleteItem } from "@/components/files/useDeferredDelete";
import { fileLabel, seatFolderOf, type DriveTree } from "@/lib/drive-paths";
import type { ServerReading } from "@/components/useServerReading";
import { docKind } from "@/lib/drive-links";
import { matchesDriveQuery } from "@/lib/drive-order";
import { emptiesProject, importedFiles, isFollowUp, ownerFolderOf, projectDeleteText, projectFiles, projectKey, projectTitle, type ProjectFile } from "@/lib/deliverable-views";
import { agentTabPath } from "@/lib/expert-tabs";
import type { Expert } from "@/lib/types";
import { cn } from "@/lib/utils";

type TreeEntry = DriveTree["entries"][number];

/** A project: the folders of one name, whichever Experts worked in them (SACRI, 11/12: « comme Google Drive, par projet »). */
interface Project {
  key: string;
  name: string;
  rows: Deliverable[];
  experts: (Expert | null)[];
  files: number;
  modified: number;
  /** The row whose cover the card shows. */
  face: Deliverable;
  followUp: boolean;
}

/** One file of a project, with who made it and where its folder opens. */
interface Row extends ProjectFile<TreeEntry> {
  agentId: string;
  expert: Expert | null;
  href: string | null;
  imported?: boolean;
}

const expertKey = (e: Expert | null) => (e ? `${e.agentId}:${e.profileId}` : "entreprise");

// Every deliverable of the company, seen by project or by Expert (SACRI, Leslie 11/12: « la vue de base est trop
// messy », option C). Projects first, the regular follow-ups apart, then loose files by month; what the member
// imported sits behind its own switch. A project opens here, its files from every Expert in one list.
export function AllDeliverables({ initial = null }: { initial?: ServerReading<Record<string, DriveTree>> }) {
  const router = useRouter();
  const ownAgentId = useOwnAgentId();
  const { experts } = useExpertsContext();
  const all = useAllDeliverables(ownAgentId, experts, initial);
  const agentIds = useMemo(() => [...new Set((all ?? []).map((d) => d.agentId))].sort(), [all]);
  const trees = useDriveTrees(agentIds);
  const [view, setView] = useState<"projects" | "experts">("projects");
  const [source, setSource] = useState<"made" | "imported">("made");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ agentId: string; entry: FileEntry } | null>(null);
  const [asked, setAsked] = useState<Row | null>(null);
  const { hidden, removeAll } = useDeferredDelete();
  // Several at once (Leslie, 12/12 : « permettre aussi la suppression multiple »): a selection mode, cards and rows
  // tick instead of opening; one confirmation, one « Annuler ».
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Map<string, { label: string; items: DeleteItem[] }>>(new Map());
  const [askedMany, setAskedMany] = useState(false);
  const [askedProject, setAskedProject] = useState<Project | null>(null);
  const togglePick = (key: string, label: string, items: () => DeleteItem[]) =>
    setPicked((m) => {
      const next = new Map(m);
      if (next.has(key)) next.delete(key);
      else next.set(key, { label, items: items() });
      return next;
    });
  const stopPicking = () => {
    setPicking(false);
    setPicked(new Map());
  };
  const [, setSeenTick] = useState(0);

  const byName = <T,>(rows: T[], name: (r: T) => string, modified: (r: T) => number) =>
    sort === "name" ? [...rows].sort((a, b) => name(a).localeCompare(name(b), "fr", { sensitivity: "base", numeric: true })) : [...rows].sort((a, b) => modified(b) - modified(a));

  // A folder is a regular follow-up when most of what it holds are dated editions (a routine's output).
  const projects = useMemo(() => {
    const groups = new Map<string, Deliverable[]>();
    for (const d of all ?? []) if (d.folder) groups.set(projectKey(d.name), [...(groups.get(projectKey(d.name)) ?? []), d]);
    return [...groups.entries()].map(([key, rows]): Project => {
      const sorted = [...rows].sort((a, b) => b.modified - a.modified);
      const names = trees ? rows.flatMap((r) => (trees[r.agentId] ? projectFiles(trees[r.agentId].entries, r.path).map((f) => f.file.name) : [])) : [];
      const experts = [...new Map(sorted.map((r) => [expertKey(r.expert), r.expert])).values()];
      return { key, name: projectTitle(sorted[0].name), rows: sorted, experts, files: trees ? rows.reduce((n, r) => n + (trees[r.agentId] ? projectFiles(trees[r.agentId].entries, r.path).filter((f) => !hidden.has(hiddenKey(r.agentId, f.file.path))).length : r.files), 0) : rows.reduce((n, r) => n + r.files, 0), modified: sorted[0].modified, face: sorted.find((r) => r.cover) ?? sorted[0], followUp: isFollowUp(names) };
    });
  }, [all, trees, hidden]);
  const loose = useMemo(() => (all ?? []).filter((d) => !d.folder && !hidden.has(hiddenKey(d.agentId, d.path))), [all, hidden]);
  const imported = useMemo(() => {
    if (!trees) return [];
    return Object.entries(trees).flatMap(([agentId, tree]) =>
      importedFiles(tree.entries)
        .filter((e) => !hidden.has(hiddenKey(agentId, e.path)))
        .map((file): Row => ({ file, older: [], agentId, expert: expertOfFolder(experts, agentId, ownerFolderOf(file.path)), href: null, imported: true }))
    );
  }, [trees, experts, hidden]);

  const matches = (name: string) => matchesDriveQuery(name, query);
  // An emptied project leaves the page with its last file (Leslie, 12/12 : « que le carré ne reste pas vide »).
  const shownProjects = byName(projects.filter((p) => p.files > 0 && !p.followUp && matches(p.name)), (p) => p.name, (p) => p.modified);
  const shownFollowUps = byName(projects.filter((p) => p.files > 0 && p.followUp && matches(p.name)), (p) => p.name, (p) => p.modified);
  const shownLoose = byName(loose.filter((d) => matches(d.name)), (d) => d.name, (d) => d.modified);
  const shownImported = byName(imported.filter((r) => matches(fileLabel(r.file))), (r) => fileLabel(r.file), (r) => r.file.modified);
  const open = openKey ? projects.find((p) => p.key === openKey) ?? null : null;

  // A project's files, from every Expert's folder of that name.
  const openRows = useMemo((): Row[] | null => {
    if (!open) return null;
    if (!trees) return null;
    return open.rows
      .flatMap((r) => (trees[r.agentId] ? projectFiles(trees[r.agentId].entries, r.path).map((f): Row => ({ ...f, agentId: r.agentId, expert: r.expert, href: r.href })) : []))
      .filter((r) => !hidden.has(hiddenKey(r.agentId, r.file.path)))
      .sort((a, b) => (sort === "name" ? fileLabel(a.file).localeCompare(fileLabel(b.file), "fr", { numeric: true }) : b.file.modified - a.file.modified));
  }, [open, trees, hidden, sort]);

  // What deleting a project takes: the files the page shows in its folders (versions too), never the folders, which
  // the instance would empty of what the page does not show (review of Sélim, 12/12).
  function projectItems(p: Project): DeleteItem[] {
    return p.rows.flatMap((r) =>
      trees?.[r.agentId] ? projectFiles(trees[r.agentId].entries, r.path).flatMap((f) => [f.file.path, ...f.older.map((o) => o.path)].map((path) => ({ agentId: r.agentId, path }))) : []
    );
  }
  const rowItems = (r: Row): DeleteItem[] => [r.file.path, ...r.older.map((o) => o.path)].map((path) => ({ agentId: r.agentId, path }));
  // Deleting the last files of the open project goes back to Livrables; its folders stay on the drive.
  function withEmptiedProject(items: DeleteItem[]): DeleteItem[] {
    if (open && openRows && emptiesProject(openRows.map((r) => ({ agentId: r.agentId, path: r.file.path })), items)) setOpenKey(null);
    return items;
  }

  function show(agentId: string, entry: { name: string; path: string; modified: number }) {
    setPreview({ agentId, entry: { name: entry.name, path: entry.path, type: "file", size: null, modified: entry.modified } as FileEntry });
  }
  function openDeliverable(d: Deliverable) {
    markSeen(d);
    setSeenTick((t) => t + 1);
    if (d.folder) {
      setOpenKey(projectKey(d.name));
      setQuery("");
    } else show(d.agentId, d);
  }
  function openProject(p: Project) {
    stopPicking();
    for (const r of p.rows) markSeen(r);
    setOpenKey(p.key);
    setQuery("");
  }

  // Nothing made yet (the first day): no search, sort, view or filter to sort nothing (Leslie, 23/11).
  const none = all !== null && all.length === 0 && imported.length === 0;

  return (
    <div className="mx-auto w-full max-w-[1100px] px-4 pt-6 pb-28 sm:px-8">
      {open ? (
        <BackButton
          label="Livrables"
          onClick={() => {
            stopPicking();
            setOpenKey(null);
          }}
        />
      ) : (
        <BackButton label="Accueil" onClick={() => router.push("/")} />
      )}
      <h1 className="mt-4 font-display text-[28px] font-bold tracking-tight text-ink sm:text-[32px]">{open ? open.name : "Livrables"}</h1>

      {!none && !open && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {source === "made" && (
            <Segmented
              label="Vue"
              value={view}
              onChange={(v) => {
                stopPicking();
                setView(v);
              }}
              options={[
                ["projects", "Par projet"],
                ["experts", "Par Expert"],
              ]}
              big
            />
          )}
          <SearchBox value={query} onChange={setQuery} />
          <Segmented
            label="Trier"
            value={sort}
            onChange={setSort}
            options={[
              ["recent", "Plus récent"],
              ["name", "A à Z"],
            ]}
          />
          {(source === "imported" || view === "projects") && (
            <SelectButton picking={picking} onClick={() => (picking ? stopPicking() : setPicking(true))} />
          )}
          {imported.length > 0 && (
            <Segmented
              label="Origine"
              value={source}
              onChange={(v) => {
                stopPicking();
                setSource(v);
              }}
              options={[
                ["made", "Créés par les Experts"],
                ["imported", `Importés ${imported.length}`],
              ]}
            />
          )}
        </div>
      )}

      {open && (
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-3">
          <Avatars experts={open.experts} />
          {open.experts.map((e) => e?.displayName ?? "Chat d’entreprise").join(", ")}
          {open.followUp && <span className="rounded-full bg-soft-2 px-2 py-0.5 text-xs font-semibold text-ink-2">Suivi régulier</span>}
          <span className="ml-auto flex items-center gap-2">
            {openRows && openRows.length > 1 && <SelectButton picking={picking} onClick={() => (picking ? stopPicking() : setPicking(true))} />}
            <button
              type="button"
              onClick={() => setAskedProject(open)}
              disabled={!trees}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-destructive hover:bg-soft disabled:opacity-50"
            >
              <Trash2 className="size-4" /> Supprimer le projet
            </button>
          </span>
        </p>
      )}

      <div className="mt-5">
        {all === null ? (
          <p className="py-10 text-center text-sm text-ink-3">Chargement des livrables…</p>
        ) : none ? (
          <Empty text="Les livrables de vos Experts apparaîtront ici." />
        ) : open ? (
          openRows === null ? (
            <p className="py-10 text-center text-sm text-ink-3">Chargement…</p>
          ) : openRows.length === 0 ? (
            <Empty text="Ce projet est vide." />
          ) : (
            <FileRows rows={openRows} onOpen={(r) => show(r.agentId, r.file)} onAsk={setAsked} onFolder={(r) => r.href && router.push(r.href)} pick={picking ? { picked, toggle: (r) => togglePick(`f:${r.agentId}:${r.file.path}`, fileLabel(r.file), () => rowItems(r)) } : undefined} />
          )
        ) : source === "imported" ? (
          shownImported.length === 0 ? (
            <Empty text="Aucun fichier importé ne correspond." />
          ) : (
            <FileRows rows={shownImported} onOpen={(r) => show(r.agentId, r.file)} onAsk={setAsked} pick={picking ? { picked, toggle: (r) => togglePick(`f:${r.agentId}:${r.file.path}`, fileLabel(r.file), () => rowItems(r)) } : undefined} />
          )
        ) : view === "experts" ? (
          <ByExpert all={all.filter((d) => !hidden.has(d.path) && matches(d.name))} projects={projects} experts={experts} onOpen={openDeliverable} onAll={(href) => router.push(href)} />
        ) : shownProjects.length + shownFollowUps.length + shownLoose.length === 0 ? (
          <Empty text="Aucun livrable ne correspond." />
        ) : (
          <div className="flex flex-col gap-8">
            {shownProjects.length > 0 && (
              <section>
                <SectionTitle title="Projets" count={shownProjects.length} />
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-3">
                  {shownProjects.map((p) => (
                    <li key={p.key}>
                      <Card
                        d={p.face}
                        title={p.name}
                        onClick={() => (picking ? trees && togglePick(`p:${p.key}`, `« ${p.name} »`, () => projectItems(p)) : openProject(p))}
                        fresh={p.rows.some(isNew)}
                        checked={picking ? picked.has(`p:${p.key}`) : undefined}
                      >
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-3">
                          <Avatars experts={p.experts} />
                          <span className="truncate">
                            {p.files === 1 ? "1 fichier" : `${p.files} fichiers`}, {formatMtime(p.modified)}
                          </span>
                        </span>
                      </Card>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {shownFollowUps.length > 0 && (
              <section>
                <SectionTitle title="Suivis réguliers" hint="la dernière édition en haut, les anciennes dedans" />
                <ul className="grid gap-2 sm:grid-cols-2">
                  {shownFollowUps.map((p) => (
                    <li key={p.key}>
                      <button
                        type="button"
                        onClick={() => (picking ? trees && togglePick(`p:${p.key}`, `« ${p.name} »`, () => projectItems(p)) : openProject(p))}
                        aria-pressed={picking ? picked.has(`p:${p.key}`) : undefined}
                        className={`flex min-h-16 w-full items-center gap-3 rounded-card border bg-surface px-4 py-3 text-left hover:border-brand/40 ${picking && picked.has(`p:${p.key}`) ? "border-brand ring-2 ring-brand/30" : "border-line"}`}
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-tint text-brand-ink">
                          <Repeat className="size-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{p.name}</span>
                          <span className="block truncate text-xs text-ink-3">{p.experts.map((e) => e?.displayName ?? "Chat d’entreprise").join(", ")}</span>
                        </span>
                        <span className="shrink-0 text-right text-xs text-ink-3">
                          {formatMtime(p.modified)}
                          <br />
                          {p.files} éditions
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(sort === "name" ? ([["Fichiers", shownLoose]] as const) : byMonth(shownLoose)).map(([title, rows]) =>
              rows.length ? (
                <section key={title}>
                  <SectionTitle title={title} />
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] sm:gap-3">
                    {rows.map((d) => (
                      <li key={`${d.agentId}:${d.path}`}>
                        <Card
                          d={d}
                          title={d.name}
                          onClick={() => (picking ? togglePick(`d:${d.agentId}:${d.path}`, `« ${d.name} »`, () => [{ agentId: d.agentId, path: d.path }]) : openDeliverable(d))}
                          fresh={isNew(d)}
                          checked={picking ? picked.has(`d:${d.agentId}:${d.path}`) : undefined}
                        >
                          <Maker d={d} />
                          <span className="truncate text-xs text-ink-3">{formatMtime(d.modified)}</span>
                        </Card>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null
            )}
          </div>
        )}
      </div>

      {preview && <FilePreview agentId={preview.agentId} entry={preview.entry} onClose={() => setPreview(null)} />}
      <ConfirmDialog
        open={!!asked}
        onOpenChange={(o) => !o && setAsked(null)}
        title="Supprimer ce livrable ?"
        description={
          asked
            ? `« ${fileLabel(asked.file)} »${asked.older.length ? (asked.older.length === 1 ? " et sa version précédente disparaissent" : ` et ses ${asked.older.length} versions précédentes disparaissent`) : " disparaît"} pour toute l’entreprise. Les Experts ne pourront plus s’en servir.`
            : undefined
        }
        confirmText="Supprimer"
        destructive
        onConfirm={async () => {
          if (asked) removeAll(withEmptiedProject(rowItems(asked)), `« ${fileLabel(asked.file)} »`);
          setAsked(null);
        }}
      />
      <ConfirmDialog
        open={!!askedProject}
        onOpenChange={(o) => !o && setAskedProject(null)}
        title="Supprimer ce projet ?"
        description={askedProject ? projectDeleteText(askedProject.name, projectItems(askedProject).length, askedProject.experts.map((e) => e?.displayName ?? "Chat d’entreprise")) : undefined}
        confirmText="Supprimer le projet"
        destructive
        onConfirm={async () => {
          if (askedProject) {
            removeAll(projectItems(askedProject), `« ${askedProject.name} »`);
            setOpenKey(null);
          }
          setAskedProject(null);
        }}
      />
      <ConfirmDialog
        open={askedMany}
        onOpenChange={setAskedMany}
        title={picked.size === 1 ? "Supprimer cet élément ?" : `Supprimer ces ${picked.size} éléments ?`}
        description={`${pickedNames([...picked.values()].map((p) => p.label))} ${picked.size === 1 ? "disparaît" : "disparaissent"} pour toute l’entreprise, un projet avec tous ses fichiers. Les Experts ne pourront plus s’en servir.`}
        confirmText="Supprimer"
        destructive
        onConfirm={async () => {
          const items = [...picked.values()].flatMap((p) => p.items);
          removeAll(withEmptiedProject(items), picked.size === 1 ? [...picked.values()][0].label : `${picked.size} éléments`);
          setAskedMany(false);
          stopPicking();
        }}
      />
      {picking && (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex w-full max-w-md items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lg">
            <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{picked.size === 0 ? "Touchez pour choisir" : picked.size === 1 ? "1 sélectionné" : `${picked.size} sélectionnés`}</span>
            <button type="button" onClick={stopPicking} className="h-11 rounded-xl px-3 text-sm font-semibold text-ink-2 hover:bg-soft">
              Annuler
            </button>
            <button
              type="button"
              disabled={picked.size === 0}
              onClick={() => setAskedMany(true)}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-destructive px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              <Trash2 className="size-4" /> Supprimer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// The Expert whose folder a file lies in (« Victor » for …/Victor/Reçus/x.pdf); null for the chat's attachments.
function expertOfFolder(experts: Expert[], agentId: string, folder: string | null): Expert | null {
  if (!folder || seatFolderOf([folder])) return null;
  const f = projectKey(folder);
  return experts.find((e) => e.agentId === agentId && [e.driveFolder, e.displayName, e.catalogueKey].some((n) => n && projectKey(n) === f)) ?? null;
}

// One section per Expert: the latest of what they made, how many projects and follow-ups, and « Tout voir ».
function ByExpert({ all, projects, experts, onOpen, onAll }: { all: Deliverable[]; projects: Project[]; experts: Expert[]; onOpen: (d: Deliverable) => void; onAll: (href: string) => void }) {
  const groups = new Map<string, Deliverable[]>();
  for (const d of all) groups.set(expertKey(d.expert), [...(groups.get(expertKey(d.expert)) ?? []), d]);
  const order = [...experts.map(expertKey), "entreprise"].filter((k) => groups.has(k));
  if (!order.length) return <Empty text="Aucun livrable ne correspond." />;
  return (
    <div className="flex flex-col gap-4">
      {order.map((k) => {
        const rows = groups.get(k)!.sort((a, b) => b.modified - a.modified);
        const expert = rows[0].expert;
        const mine = projects.filter((p) => p.rows.some((r) => expertKey(r.expert) === k));
        const follow = mine.filter((p) => p.followUp).length;
        const proj = mine.length - follow;
        const href = agentTabPath(rows[0].agentId, "files", expert?.profileId);
        return (
          <section key={k} className="rounded-card border border-line bg-surface p-4">
            <div className="mb-3 flex items-center gap-3">
              {expert ? <ExpertAvatar expert={{ ...expert, gateway: null }} size="md" /> : <span className="grid size-12 place-items-center rounded-full bg-tint text-brand-ink"><Folder className="size-5" /></span>}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-ink">{expert?.displayName ?? "Chat d’entreprise"}</span>
                <span className="block truncate text-xs text-ink-3">{expert?.role ?? expert?.title ?? ""}</span>
              </span>
              <button type="button" onClick={() => onAll(href)} className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full px-3 text-[13px] font-semibold text-brand-ink hover:bg-tint">
                Tout voir ({rows.length}) <ChevronRight className="size-4" />
              </button>
            </div>
            <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:gap-3 [&>li]:w-[44%] [&>li]:shrink-0 sm:[&>li]:w-[200px]">
              {rows.slice(0, 6).map((d) => (
                <li key={`${d.agentId}:${d.path}`}>
                  <Card d={d} title={d.folder ? projectTitle(d.name) : d.name} onClick={() => onOpen(d)} fresh={isNew(d)}>
                    <span className="truncate text-xs text-ink-3">{formatMtime(d.modified)}</span>
                  </Card>
                </li>
              ))}
            </ul>
            {(proj > 0 || follow > 0) && (
              <p className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-ink-2">
                {proj > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-soft-2 px-2.5 py-1"><Folder className="size-3.5" /> {proj === 1 ? "1 projet" : `${proj} projets`}</span>}
                {follow > 0 && <span className="inline-flex items-center gap-1.5 rounded-full bg-soft-2 px-2.5 py-1"><Repeat className="size-3.5" /> {follow === 1 ? "1 suivi régulier" : `${follow} suivis réguliers`}</span>}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}

// A project's files, or the imported ones: one row each, who made it, when, its versions, and its menu.
function FileRows({
  rows,
  onOpen,
  onAsk,
  onFolder,
  pick,
}: {
  rows: Row[];
  onOpen: (r: Row) => void;
  onAsk: (r: Row) => void;
  onFolder?: (r: Row) => void;
  pick?: { picked: ReadonlyMap<string, unknown>; toggle: (r: Row) => void };
}) {
  return (
    <ul className="overflow-hidden rounded-card border border-line bg-surface">
      <li className="hidden grid-cols-[minmax(0,1fr)_180px_150px_170px_44px] gap-4 border-b border-line px-4 py-2.5 text-xs font-semibold text-ink-3 md:grid">
        <span>Nom</span>
        <span>{rows.some((r) => r.imported) ? "Rangé chez" : "Fait par"}</span>
        <span>Modifié</span>
        <span>{rows.some((r) => r.imported) ? "" : "Versions"}</span>
        <span />
      </li>
      {rows.map((r) => {
        const who = r.expert?.displayName ?? (r.imported ? "dans le chat" : "Chat d’entreprise");
        return (
          <li key={`${r.agentId}:${r.file.path}`} className="grid min-h-16 grid-cols-[minmax(0,1fr)_44px] items-center gap-x-4 border-b border-line px-4 py-2 last:border-0 md:grid-cols-[minmax(0,1fr)_180px_150px_170px_44px]">
            <button type="button" onClick={() => (pick ? pick.toggle(r) : onOpen(r))} aria-pressed={pick ? pick.picked.has(`f:${r.agentId}:${r.file.path}`) : undefined} className="flex min-w-0 items-center gap-3 py-1 text-left">
              {pick && <Tick on={pick.picked.has(`f:${r.agentId}:${r.file.path}`)} />}
              <FileIcon name={r.file.name} imported={r.imported} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-ink">{fileLabel(r.file)}</span>
                <span className="block truncate text-xs text-ink-3 md:hidden">
                  {r.imported ? "Importé, " : ""}
                  {who}, {formatMtime(r.file.modified)}
                  {r.older.length > 0 && `, ${r.older.length + 1} versions`}
                </span>
              </span>
            </button>
            <span className="hidden min-w-0 items-center gap-2 text-sm text-ink-2 md:flex">
              {r.imported ? (
                <span className="inline-flex items-center gap-1.5 truncate rounded-full border border-dashed border-line px-2.5 py-0.5 text-xs font-semibold text-ink-3">
                  <Upload className="size-3.5" /> Importé, {who}
                </span>
              ) : (
                <>
                  {r.expert && <ExpertAvatar expert={{ ...r.expert, gateway: null }} size="xxs" />}
                  <span className="truncate">{who}</span>
                </>
              )}
            </span>
            <span className="hidden text-sm text-ink-2 md:block">{formatMtime(r.file.modified)}</span>
            <span className="hidden text-xs text-ink-3 md:block">
              {r.older.length > 0 && (
                <>
                  <span className="mr-1.5 rounded-full bg-tint px-2 py-0.5 font-semibold text-brand-ink">{versionLabel(r.file.name)}</span>
                  {r.older.length === 1 ? "1 ancienne version" : `${r.older.length} anciennes versions`}
                </>
              )}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label={`Actions pour ${fileLabel(r.file)}`} className="grid size-11 place-items-center rounded-lg text-ink-3 hover:bg-soft hover:text-ink">
                  <MoreHorizontal className="size-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onSelect={() => onOpen(r)}>
                  <ExternalLink className="size-4" /> Ouvrir
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={contentUrl(r.agentId, r.file.path, "attachment")} download={fileLabel(r.file)}>
                    <Download className="size-4" /> Télécharger
                  </a>
                </DropdownMenuItem>
                {onFolder && r.href && (
                  <DropdownMenuItem onSelect={() => onFolder(r)}>
                    <FolderOpen className="size-4" /> {r.older.length ? "Voir les versions" : "Voir dans son dossier"}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onAsk(r)} className="text-destructive focus:text-destructive">
                  <Trash2 className="size-4" /> Supprimer
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        );
      })}
    </ul>
  );
}

const versionLabel = (name: string) => /[-_ .](v\d{1,4})(\.[^.]+)?$/i.exec(name)?.[1].toLowerCase() ?? "";

const EXT_TONE: [RegExp, string, string][] = [
  [/\.pdf$/i, "PDF", "bg-red-50 text-red-700"],
  [/\.(docx?|gdoc|odt|rtf)$/i, "W", "bg-blue-50 text-blue-700"],
  [/\.(xlsx?|xlsm|csv|gsheet|ods)$/i, "X", "bg-emerald-50 text-emerald-700"],
  [/\.(pptx?|gslides|odp)$/i, "P", "bg-orange-50 text-orange-700"],
  [/\.(png|jpe?g|webp|gif|avif|svg)$/i, "IMG", "bg-violet-50 text-violet-700"],
  [/\.(mp4|mov|webm|m4v)$/i, "VID", "bg-violet-50 text-violet-700"],
];

function FileIcon({ name, imported }: { name: string; imported?: boolean }) {
  if (imported)
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-xl border-[1.5px] border-dashed border-line text-ink-3">
        <Upload className="size-4" />
      </span>
    );
  const hit = EXT_TONE.find(([re]) => re.test(name));
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl text-[11px] font-bold", hit?.[2] ?? "bg-tint text-brand-ink")}>{hit?.[1] ?? <FileText className="size-5" />}</span>;
}

function Avatars({ experts }: { experts: (Expert | null)[] }) {
  return (
    <span className="flex shrink-0 -space-x-1.5">
      {experts.slice(0, 3).map((e, i) =>
        e ? (
          <span key={i} className="rounded-full ring-2 ring-surface">
            <ExpertAvatar expert={{ ...e, gateway: null }} size="xxs" />
          </span>
        ) : (
          <span key={i} className="grid size-6 place-items-center rounded-full bg-tint text-brand-ink ring-2 ring-surface">
            <Folder className="size-3" />
          </span>
        )
      )}
    </span>
  );
}

function Card({ d, title, onClick, fresh, checked, children }: { d: Deliverable; title: string; onClick: () => void; fresh: boolean; checked?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={checked}
      className={cn("relative flex w-full flex-col overflow-hidden rounded-card border bg-surface text-left hover:border-brand/40", checked ? "border-brand ring-2 ring-brand/40" : "border-line")}
    >
      {checked !== undefined && <Tick on={checked} className="absolute right-2.5 top-2.5 z-10" />}
      {/* The cover sits in a box of its own: a spreadsheet or a long document never stretches the card
          (Leslie, 04/12: « ça respecte plus les cartes »), and its page counter stays out of the tile. */}
      <span className="relative block aspect-[4/3] overflow-hidden bg-soft [&_[data-page-count]]:hidden">
        <span className="absolute inset-0 overflow-hidden">
          <Cover d={d} />
        </span>
        {fresh && <NewBadge className="absolute left-2.5 top-2.5" />}
      </span>
      <span className="flex min-w-0 flex-col gap-1 p-3">
        <span className="truncate text-sm font-semibold text-ink">{title}</span>
        {children}
      </span>
    </button>
  );
}

/** « A », « A et B », « A, B et C », « A, B, C et 2 autres ». */
function pickedNames(labels: string[]): string {
  if (labels.length <= 1) return labels[0] ?? "";
  const shown = labels.length > 4 ? [...labels.slice(0, 3), `${labels.length - 3} autres`] : labels;
  return `${shown.slice(0, -1).join(", ")} et ${shown[shown.length - 1]}`;
}

function Tick({ on, className }: { on: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("grid size-6 shrink-0 place-items-center rounded-full border-2", on ? "border-brand bg-brand text-white" : "border-line bg-surface/90", className)}>
      {on && <Check className="size-3.5" strokeWidth={3} />}
    </span>
  );
}

function SelectButton({ picking, onClick }: { picking: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={picking}
      className={cn("inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold", picking ? "border-brand bg-tint text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-soft")}
    >
      <CheckSquare className="size-4" /> Sélectionner
    </button>
  );
}

function SectionTitle({ title, count, hint }: { title: string; count?: number; hint?: string }) {
  return (
    <h2 className="mb-2.5 flex flex-wrap items-baseline gap-x-2 text-[15px] font-semibold text-ink">
      {title}
      {count !== undefined && <span className="text-[13px] font-normal text-ink-3">{count}</span>}
      {hint && <span className="text-[13px] font-normal text-ink-3">{hint}</span>}
    </h2>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line py-14 text-center text-sm text-ink-3">
      <Folder className="size-6" />
      {text}
    </p>
  );
}

function SearchBox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-11 w-full min-w-0 items-center gap-2 rounded-xl border border-line bg-surface px-3 sm:w-auto sm:max-w-xs sm:flex-1">
      <Search className="size-4 shrink-0 text-ink-3" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Rechercher un livrable"
        aria-label="Rechercher un livrable"
        className="h-full min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-3 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} aria-label="Effacer la recherche" className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-soft">
          <X className="size-4" />
        </button>
      )}
    </label>
  );
}

function Segmented<V extends string>({ label, value, onChange, options, big }: { label: string; value: V; onChange: (v: V) => void; options: readonly (readonly [V, string])[]; big?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex h-11 shrink-0 items-center rounded-xl border border-line bg-surface p-1 text-sm", big && "max-sm:w-full")}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn("h-full whitespace-nowrap rounded-lg px-3 font-semibold", big && "max-sm:flex-1", value === v ? "bg-soft-2 text-ink" : "text-ink-3 hover:text-ink")}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// « Cette semaine », then one heading per month, newest first.
function byMonth(rows: Deliverable[]): (readonly [string, Deliverable[]])[] {
  const weekAgo = Date.now() - 7 * 86_400_000;
  const groups = new Map<string, Deliverable[]>();
  for (const d of [...rows].sort((a, b) => b.modified - a.modified)) {
    const at = new Date(d.modified);
    const key =
      d.modified >= weekAgo
        ? "Cette semaine"
        : at.toLocaleDateString("fr-FR", { month: "long", ...(at.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
    const label = key.charAt(0).toUpperCase() + key.slice(1);
    groups.set(label, [...(groups.get(label) ?? []), d]);
  }
  return [...groups.entries()];
}

const maker = (d: Deliverable) => d.expert?.displayName ?? "Chat d’entreprise";
const count = (d: Deliverable) => (d.folder ? (d.files === 1 ? "1 fichier" : `${d.files} fichiers`) : "1 fichier");

function Maker({ d, className }: { d: Deliverable; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2 text-sm text-ink-2", className)}>
      {d.expert ? (
        <ExpertAvatar expert={{ ...d.expert, gateway: null }} size="xs" />
      ) : (
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-tint text-brand-ink">
          <Lock className="size-3.5" />
        </span>
      )}
      <span className="truncate">{maker(d)}</span>
    </span>
  );
}

function NewBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-brand-ink", className)}>
      <span className="size-1.5 rounded-full bg-brand" aria-hidden /> Nouveau
    </span>
  );
}

// The cover is the real thing: a picture reduced on the server, a PDF's or document's first page.
function Cover({ d }: { d: Deliverable }) {
  const [failed, setFailed] = useState(false);
  const icon = (
    <span className="grid size-full place-items-center text-brand-ink">
      {d.folder ? <Folder className="size-9" /> : <FileText className="size-9" />}
    </span>
  );
  if (!d.cover || failed) return icon;
  const name = d.cover.split("/").pop()!;
  const kind = docKind(name);
  if (kind === "image")
    return <ReducedImage thumb={thumbUrl(d.agentId, d.cover, 480, d.coverModified)} original={thumbUrl(d.agentId, d.cover, 480)} alt="" className="size-full object-cover" onFail={() => setFailed(true)} />;
  if (kind === "video")
    return (
      <video
        src={contentUrl(d.agentId, d.cover, "inline")}
        className="size-full object-cover"
        muted
        preload="metadata"
      />
    );
  return (
    <span className="pointer-events-none block size-full">
      <DocPreview agentId={d.agentId} doc={{ name, path: d.cover, size: null, modified: d.coverModified, kind }} />
    </span>
  );
}
