"use client";

import { useEffect, useState } from "react";
import type { DriveTree } from "@/lib/drive-paths";
import { driveTree, onDriveChanged } from "@/lib/drive-store";

/** The drive trees of `agentIds` (the tab's one shared reading), read again when a drive changes; null until read. */
export function useDriveTrees(agentIds: readonly string[]): Record<string, DriveTree> | null {
  const key = agentIds.join(",");
  const [trees, setTrees] = useState<Record<string, DriveTree> | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const offs = key ? key.split(",").map((a) => onDriveChanged(a, () => setTick((t) => t + 1))) : [];
    return () => offs.forEach((off) => off());
  }, [key]);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const ids = key.split(",");
    void Promise.all(ids.map((a) => driveTree(a).catch((): DriveTree => ({ entries: [], complete: false })))).then((all) => {
      if (live) setTrees(Object.fromEntries(ids.map((a, i) => [a, all[i]])));
    });
    return () => {
      live = false;
    };
  }, [key, tick]);
  return trees;
}
