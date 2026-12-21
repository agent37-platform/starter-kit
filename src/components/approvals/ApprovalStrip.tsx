"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShieldCheck, X } from "lucide-react";
import { usePendingApprovals } from "@/components/activity/ActivityProvider";
import { ExpertAvatar } from "@/components/experts/ExpertAvatar";
import { useApprovalFace } from "@/components/approvals/ApprovalRow";
import { chipLine, shortLeft, stripShown } from "@/lib/pending-approvals";
import { cn } from "@/lib/utils";

/**
 * Under the top bar, only while an expert waits for a yes (Leslie, 02/12, option D): an orange tag
 * « À valider » with the count, one chip per request (face, action, time left), « Tout voir », a close.
 * On a phone, the tag and « Tout voir » only. Closed, it stays hidden until a new request arrives.
 */
export function ApprovalStrip() {
  const { items } = usePendingApprovals();
  const face = useApprovalFace();
  const pathname = usePathname();
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set());
  // The minutes left move on their own.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!items.length) return;
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [items.length]);

  if (pathname === "/a-valider" || !stripShown(items, dismissed)) return null;
  return (
    <div role="status" className="flex min-h-[46px] shrink-0 items-stretch gap-3 border-b border-line bg-surface pr-2 md:pr-4">
      <Link
        href="/a-valider"
        className="flex flex-1 items-center gap-2 bg-orange-600 pl-4 pr-7 text-[13.5px] font-bold text-white sm:flex-none md:pl-8 [clip-path:polygon(0_0,100%_0,calc(100%-12px)_100%,0_100%)]"
      >
        <ShieldCheck className="size-4 shrink-0" strokeWidth={2.2} />
        À valider
        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1.5 text-[12px] text-orange-600">{items.length}</span>
      </Link>
      <span className="hidden min-w-0 flex-1 items-center gap-2 overflow-hidden sm:flex">
        {items.slice(0, 3).map((p) => {
          const left = shortLeft(p.expiresAt, now);
          return (
            <Link
              key={p.requestId}
              href="/a-valider"
              className="inline-flex h-[30px] min-w-0 shrink items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-surface pl-1 pr-3 text-[13px] font-medium text-ink hover:bg-soft"
            >
              <ExpertAvatar expert={face(p)} size="xxs" />
              <span className="min-w-0 truncate">{chipLine(p.message)}</span>
              {left && <span className={cn("shrink-0 font-semibold text-orange-700 dark:text-orange-300", left.soon && "text-ko")}>{left.text}</span>}
            </Link>
          );
        })}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <Link href="/a-valider" className="inline-flex h-8 items-center rounded-lg bg-ink px-3 text-[12.5px] font-semibold text-bg hover:opacity-90 pointer-coarse:h-10">
          Tout voir
        </Link>
        <button
          type="button"
          aria-label="Masquer"
          title="Masquer"
          onClick={() => setDismissed(new Set(items.map((p) => p.requestId)))}
          className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-soft hover:text-ink pointer-coarse:size-10"
        >
          <X className="size-4" />
        </button>
      </span>
    </div>
  );
}
