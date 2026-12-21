import { instanceFetch } from "@/lib/agent37";
import { requireAgentAccess } from "@/lib/auth";
import { agentTabPath } from "@/lib/expert-tabs";
import { expiredLinkPage, expiredLinkTarget } from "@/lib/expired-link";
import { insideLivrables } from "@/lib/deliverables-shape";
import { fileLinkVerifyKeys, verifyFileLink } from "@/lib/file-link";
import { ApiError, handleError } from "@/lib/http";
import { asService } from "@/lib/service-call";
import { pinnedWorkspaceId } from "@/lib/tenant";

type Ctx = { params: Promise<{ id: string }> };

// A deliverable by its signed link (lib/file-link.ts), no session: what the phone opens, shares or downloads.
// Same answer as the back office's `/app/deliverables/file`; an expert's file never runs script on this origin.
export async function GET(request: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const q = new URL(request.url).searchParams;
    const path = q.get("p") ?? "";
    const workspace = (await pinnedWorkspaceId()) ?? "";
    if (!insideLivrables(path)) throw new ApiError(404, "not_found", "Lien expiré ou invalide.");
    if (!fileLinkVerifyKeys().some((key) => verifyFileLink(key, workspace, id, path, Number(q.get("e")), q.get("s") ?? ""))) {
      // Expired (copied into a salon, opened later): a member signed in gets the file by the app's own route,
      // checked against their session; anyone else a page in French that leads into the app, never raw JSON.
      const member = await requireAgentAccess(id).then(() => true, () => false);
      if (member) return new Response(null, { status: 302, headers: { Location: expiredLinkTarget(id, path), "Cache-Control": "no-store" } });
      const folder = path.split("/").slice(0, -1).join("/");
      return new Response(expiredLinkPage(path.split("/").at(-1) ?? "", `${agentTabPath(id, "files")}?${new URLSearchParams({ dossier: `~/${folder}`, fichier: `~/${path}` }).toString()}`), {
        status: 410,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" },
      });
    }
    const upstream = await asService("signed-file-link", () => instanceFetch(id, `/v1/files/content?path=${encodeURIComponent(`~/${path}`)}`));
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel().catch(() => undefined);
      throw new ApiError(404, "not_found", "Fichier introuvable.");
    }
    const headers = new Headers({
      "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(path.split("/").at(-1) ?? "fichier")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    });
    const length = upstream.headers.get("content-length");
    if (length) headers.set("Content-Length", length);
    return new Response(upstream.body, { status: 200, headers });
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 300;
