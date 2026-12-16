"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { coffretHidden } from "@/lib/coffret";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { useCoffretMode } from "./useCoffret";

// Mode coffret : les écrans cachés du menu (équipe, salons, membres…) ne s'ouvrent pas non plus par leur adresse.
export function CoffretGuard({ children }: { children: React.ReactNode }) {
  const coffret = useCoffretMode();
  const { current } = useWorkspace();
  const hidden = coffret && coffretHidden(usePathname() ?? "", current?.role === "admin");
  const router = useRouter();
  useEffect(() => {
    if (hidden) router.replace("/");
  }, [hidden, router]);
  return hidden ? null : children;
}
