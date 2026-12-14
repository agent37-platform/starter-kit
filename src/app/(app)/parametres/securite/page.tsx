import { notFound } from "next/navigation";
import { PageBody } from "@/components/app/PageBody";
import { SecurityView } from "@/components/settings/SecurityView";
import { SECURITY_PAGE } from "@/lib/features";

// Paramètres › Sécurité : ce que chaque Expert fait seul, et les adresses d'où il écrit. Lu et gardé au back-office.
export default function Page() {
  if (!SECURITY_PAGE) notFound();
  return (
    <PageBody>
      <SecurityView />
    </PageBody>
  );
}
