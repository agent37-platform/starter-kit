import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { branding } from "@/config/branding";
import { appContext } from "@/lib/app-context";
import { WorkspaceProvider } from "@/components/WorkspaceProvider";
import { UnlinkedAccount } from "@/components/UnlinkedAccount";
import { AppShell } from "@/components/app/AppShell";
import { CoffretGuard } from "@/components/noel/CoffretGuard";
import { tabBootstrap } from "@/lib/bootstrap-server";
import type { Bootstrap } from "@/lib/bootstrap-client";
import { decodeFirstName, FIRST_NAME_COOKIE, isCompanyAccess } from "@/lib/coffret";

// The tab says whose space this is (Leslie, 13/12: « SACRI | Yelema » rather than « Yelema » among her tabs).
export async function generateMetadata(): Promise<Metadata> {
  const name = (await appContext()).workspaces[0]?.name?.trim();
  return { title: name ? `${name} | ${branding.appName}` : branding.appName };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, me, workspaces, initial } = await appContext();
  if (!user) redirect("/login");
  // One client per deployment: the back-office creates THE workspace and its admin, and everyone
  // else joins by invitation. A signed-in account with no membership is simply not attached yet.
  if (!initial) return <UnlinkedAccount email={user.email ?? ""} />;
  // The coffret's company account is named « Accès E001 »: the registrant's first name (cookie), never that.
  const firstName = isCompanyAccess(user.email) ? decodeFirstName((await cookies()).get(FIRST_NAME_COOKIE)?.value) : user.firstName;

  // Un seul chrome pour tout le groupe (app), espace expert compris : c'est ce qui remplace
  // l'écran de choix d'instance. Le <main> ne pose aucune marge — chaque page choisit son mode
  // en enveloppant ou non son contenu dans <Page>.
  return (
    <WorkspaceProvider initialWorkspaces={workspaces} userEmail={user.email ?? ""} userName={user.name} userFirstName={firstName} userAvatarUrl={me?.user.avatarUrl ?? null}>
      {/* The tab's first read starts here, not after the JS loaded: not awaited, it streams in behind the page. */}
      <AppShell initialExperts={initial.experts} initialAgents={initial.agents} initialCatalogue={initial.catalogue} bootstrap={tabBootstrap().catch(() => null) as Promise<Bootstrap | null>}>
        <CoffretGuard>{children}</CoffretGuard>
      </AppShell>
    </WorkspaceProvider>
  );
}
