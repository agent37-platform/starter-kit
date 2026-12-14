import { Suspense } from "react";
import { PendingApprovalsPage } from "@/components/approvals/PendingApprovalsPage";

// « Accords »: every request an expert waits on and every answer already given, opened from the bell, the banner
// and « Voir les accords de … » above a chat, never from the menu.
export default function Page() {
  return (
    <Suspense>
      <PendingApprovalsPage />
    </Suspense>
  );
}
