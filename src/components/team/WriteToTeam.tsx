"use client";

import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { useSalonsOpen } from "@/components/app/useSalonsOpen";
import { Button } from "@/components/ui/button";

/** « Écrire à l’équipe » : seulement quand le back-office a ouvert les Salons de l’entreprise. */
export function WriteToTeam() {
  if (!useSalonsOpen()) return null;
  return (
    <Button asChild>
      <Link href="/echanges">
        <MessagesSquare />
        Écrire à l’équipe
      </Link>
    </Button>
  );
}
