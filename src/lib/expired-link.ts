// No imports: tested on its own.

// A deliverable's signed link lives 15 minutes (file-link.ts). Copied into a salon or a message and opened later, it
// answered raw JSON (« Lien expiré ou invalide », its accent garbled by a browser without a charset). A member signed
// in now gets the file anyway (expiredLinkTarget); anyone else gets a page in French that leads into the app.

/** Where a signed-in member is sent for the same file: the app's own route, checked against their session. */
export function expiredLinkTarget(agentId: string, path: string): string {
  return `/api/agents/${encodeURIComponent(agentId)}/files/content?${new URLSearchParams({ path: `~/${path}`, disposition: "inline" }).toString()}`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/** The page shown instead of the raw error: what happened, and one button into the app. */
export function expiredLinkPage(fileName: string, appHref: string): string {
  const name = fileName ? `« ${esc(fileName)} »` : "ce fichier";
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Lien expiré</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f5fb;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1d1b2e}
main{max-width:420px;margin:24px;padding:32px 28px;background:#fff;border:1px solid #e6e3f1;border-radius:20px;text-align:center}
h1{margin:0 0 8px;font-size:20px}
p{margin:0 0 24px;color:#5b5873}
a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border-radius:999px;background:#301667;color:#fff;font-weight:600;text-decoration:none}
</style></head>
<body><main>
<h1>Ce lien a expiré</h1>
<p>Pour votre sécurité, un lien de téléchargement ne vaut que quelques minutes. Ouvrez ${name} depuis Yelema.</p>
<a href="${esc(appHref)}">Ouvrir dans Yelema</a>
</main></body></html>`;
}
