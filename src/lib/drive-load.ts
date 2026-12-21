// What the file browser shows when a folder cannot be read. No React, no `@/` import: tested.

import { withoutAccents } from "./drive-paths.ts";
import type { FileListResponse } from "./types.ts";

/** A folder that cannot be read: an error (false), the drive's root (true), or, for an Expert's own folder, its
 * accent-free spelling then an empty folder ("home"), never the whole drive. */
export type LoadMode = boolean | "home";

export interface LoadRequest {
  target?: string;
  mode: LoadMode;
}

export type FolderReading =
  | { kind: "show"; res: FileListResponse }
  | { kind: "root" }
  /** `retry` is the reading that failed, as it was asked (same folder, same mode). */
  | { kind: "error"; message: string; retry: LoadRequest };

const statusOf = (e: unknown): number | null =>
  typeof e === "object" && e !== null && "status" in e && typeof e.status === "number" ? e.status : null;

/** The drive answered that the folder does not exist: the only failure that reads as an empty folder. */
export const isMissingFolder = (e: unknown): boolean => statusOf(e) === 404;

export const loadErrorMessage = (e: unknown): string => (e instanceof Error && e.message) || "Ce dossier n’a pas pu être ouvert.";

/** What follows a failed reading of `req.target` (`e`); `fetchList` reads the folder's other spelling. */
export async function afterFailedRead(
  e: unknown,
  req: LoadRequest,
  fetchList: (path: string) => Promise<FileListResponse>,
): Promise<FolderReading> {
  const { target, mode } = req;
  if (mode === "home" && target && isMissingFolder(e)) {
    const plain = withoutAccents(target);
    if (plain !== target) {
      try {
        return { kind: "show", res: await fetchList(plain) };
      } catch (err) {
        if (!isMissingFolder(err)) return { kind: "error", message: loadErrorMessage(err), retry: req };
      }
    }
    return { kind: "show", res: { path: target, parentPath: null, entries: [], truncated: false } };
  }
  if (mode === true && target) return { kind: "root" };
  return { kind: "error", message: loadErrorMessage(e), retry: req };
}
