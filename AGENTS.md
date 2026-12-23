# AGENTS.md

Guidance for AI coding agents (and humans) working in the **Agent37 Starter Kit**.
`CLAUDE.md` imports this file via `@AGENTS.md`, so this is the single source of
truth — edit here, not there.

## First-time setup

Setting this up from a fresh clone? Follow **[`SETUP.md`](SETUP.md)** — the complete runbook
(it's what the README tells adopters to hand you). Two login-gated secrets are human-supplied:
`AGENT37_API_KEY` (plus a **funded** Agent37 wallet) and `SUPABASE_ACCESS_TOKEN`;
`npm run setup` does the rest. Never print or commit the `sk_live_` key.

## What this project is

A full-stack starter for building your own agent app, built entirely on top of the
public **[Agent37](https://www.agent37.com) B2B Agents API**: email + password auth
(open signup, no verification), a multi-agent fleet, and, for each agent, native
in-dashboard **Chat**, a **Files** browser, **Messaging** (connect the agent to
Telegram, WhatsApp, Slack, Discord and two dozen more), **Integrations** (Composio),
and a **Settings** tab. Forkers rebrand it (`src/config/branding.ts`) and ship it; their
end users sign up, get workspaces, invite teammates, and create / manage agents.

Everything this app can do is a **subset of the Agent37 `/v1` API** — control plane
*and* data plane. This repo is a *client* of that API — it does not implement agent
infrastructure itself. So **the API docs, not this code, are the authority on what an
agent can and cannot do.**

## The API this is built on — read the docs first

This product is built on top of our public API. **Before adding or changing any
agent capability, consult the docs** — they define the full surface and its
limits. Two machine-readable entry points are designed for you (an AI agent) to
fetch directly:

- **<https://www.agent37.com/docs/llms.txt>** — concise index of every doc page.
  *Start here* to find the right page.
- **<https://www.agent37.com/docs/llms-full.txt>** — the entire documentation
  inlined into one file. Use for deep reference.
- Human-browsable docs: **<https://www.agent37.com/docs>**
  (append `.md` to any page URL to get raw markdown.)

### Documented capability map

Two planes, one `sk_live_` key — and this template now drives **both**. The
**control plane** manages instances (and the per-agent Composio integrations); the
**data plane** powers the native Chat and Files tabs.

**Control plane — `https://api.agent37.com/v1/*`** (the `sk_live_` key this app holds):

| Page | Covers | Used here |
|---|---|---|
| [Core concepts](https://www.agent37.com/docs/agents-api/concepts) | the model, auth, the two planes | read first |
| [Instances](https://www.agent37.com/docs/agents-api/instances) | create / list / get / start / stop / restart / update / resize / delete | ✅ |
| [Instance URLs](https://www.agent37.com/docs/agents-api/urls) | short-lived signed URLs to open an agent's ports | ✅ |
| [Templates](https://www.agent37.com/docs/agents-api/templates) | the agent images you can provision | ✅ |
| [Managed services & budgets](https://www.agent37.com/docs/agents-api/budgets) | per-agent managed-spend cap | ✅ |
| [Billing](https://www.agent37.com/docs/agents-api/billing) | wallet, compute prepay, usage | ✅ (usage) |
| [Run commands](https://www.agent37.com/docs/agents-api/exec) | exec a command inside an instance | ✅ (Messaging) |
| [Errors](https://www.agent37.com/docs/agents-api/errors) | machine-readable error codes | ✅ (mapped in `Agent37Error`) |

The **Integrations** tab is also control plane: it manages a per-agent Composio
entity through `/instances/{id}/integrations/*` (toolkits / connect / connections).

The **Messaging** tab is control plane too, but through `exec`: messaging channels are
configured *inside* the agent, not by our API, so the tab drives the agent's own
messaging API (loopback port `9119`) over `POST /v1/instances/{id}/exec`. The agent
reports the channel catalog, each channel's fields, and its live connection state, so
the UI renders a form it did not write and a channel a later image adds needs no change
here. See [Messaging channels](https://www.agent37.com/docs/agents-api/messaging).

**Data plane — `https://{instanceId}.agent37.app/v1/*`** (talk to one agent's
gateway). Data-plane requests authenticate with the `X-Agent37-Key: sk_live_...`
header (raw key, no Bearer prefix; `Authorization` passes through to the app inside
the instance), while the control plane stays `Authorization: Bearer`. The native
**Chat** and **Files** tabs call these endpoints directly
(through this app's BFF). The signed-URL "open in new tab" shortcuts still exist
too — they just complement the in-dashboard UIs now rather than replace them:

| Page | Covers | Used here |
|---|---|---|
| [Send a message](https://www.agent37.com/docs/agents-api/chat) | post a message, get a response (`/v1/responses`) | ✅ (Chat) |
| [Streaming](https://www.agent37.com/docs/agents-api/streaming) | stream responses (SSE) | ✅ (Chat) |
| [Sessions & models](https://www.agent37.com/docs/agents-api/sessions) | conversation state, model selection | ✅ (Chat) |
| [Files](https://www.agent37.com/docs/agents-api/files) | list / read / write / archive files | ✅ (Files) |
| [Build a chat app](https://www.agent37.com/docs/agents-api/chat-app) | end-to-end guide for a chat UI | reference |

So: **what's possible** = the whole map above, and this template now exercises most
of it: the control-plane rows marked ✅, the native data-plane Chat and Files tabs,
the per-agent Integrations tab, *and* the signed-URL buttons that open each agent's
own dashboard / terminal / files UI in a new tab.

## How this app fits together

```
Browser ─▶ Next.js (this app) ─▶ control plane  https://api.agent37.com/v1   (instances, integrations)
   │            │              └▶ data plane     https://{instance}.agent37.app/v1   (chat, files)
   │            │                                 (one server-side sk_live_ key, both planes:
   │            │                                  Bearer on the control plane, X-Agent37-Key on the instance)
   │            │
   │            └─▶ Supabase: Auth (browser, anon key) + Postgres (server-only, service-role key):
   │                          users, workspaces, members, agent mirror
   │
   └──────────────▶ https://{instance}.agent37.app  (agent's own UI, via short-lived signed URLs)
```

- **One key, many app workspaces.** A single `sk_live_` key, server-side only, is
  shared by the whole app. Every agent is created under your one Agent37 workspace
  and tagged `metadata.app_workspace`; a Supabase mirror table is the source of
  truth for which app-workspace owns which agent.
- **Isolation is enforced in the server (BFF), not in the browser.** Clients have **no**
  direct table access — the schema migration (`0001_init.sql`) grants tables only to the
  service role, so the browser only uses Supabase for *auth*. Every read and write
  goes through `src/app/api/**` using the **service-role** client (`src/lib/supabase/admin.ts`,
  which bypasses RLS); the TypeScript checks in `src/lib/auth.ts` (`requireUser` /
  `requireMember` / `requireAdmin` / `requireAgentAccess`) are the authorization boundary. RLS
  policies stay enabled as a backstop but are dormant (clients can't reach the tables). Neither
  the `sk_live_` key nor the service-role key ever reaches the browser.
- **Yelema fork: one client per deployment, roles, one agent per member.** The back-office creates
  the deployment's single workspace and its admin; there is no open sign-up (only on the way to an
  invitation) and no workspace creation or deletion (`403`). Roles are `admin` and `member`
  (`0002_roles_owner.sql`); an admin sees the members list, and like any member reaches only
  their OWN agent and its experts. The back-office creates every member and
  their agent, one per member (`agents.owner_user_id`, unique index); the app creates neither.
  All clients share ONE Supabase project: `WORKSPACE_ID` pins a deployment to its workspace and
  `getRole` answers null for any other (`docs/decisions/supabase-projet-partage.md`), so
  migrations must stay additive. `requireAgentAccess` lets in the
  agent's OWNER only — anyone else, workspace admins included, gets a `404`; `"admin"` access
  (resize, budget) is the owner again, and only if they are an admin. Configuration is read at runtime (`src/lib/runtime-config.ts`).
- **One deployment per client, or one for every client.** With `WORKSPACE_ID` a deployment serves
  that client. Without it, and with `BACKOFFICE_URL` and `APP_RESOLVER_TOKEN`, ONE deployment serves
  every client: the request's host (`<client>.app.yelema.ai`) says whose it is, and the back office
  resolves it (`GET /api/v1/app/tenant`, `src/lib/tenant-resolver.ts`). The proxy answers a host
  that is no client's, or a suspended one, with its own page; `pinnedWorkspaceId()`
  (`src/lib/tenant.ts`) is the workspace a request is confined to, and no route reads the host
  itself. Sign-in is then always the back office's. Plan: `docs/plans/app-unique-resolver.md`.
- **`src/lib/agent37.ts` is the only thing that calls the Agent37 API**
  (`server-only`) — both the control-plane base and each instance's data-plane host.
  Internal `src/app/api/**` routes are this app's BFF: the browser calls them, they
  authenticate + check workspace ownership in TS, then call `agent37.ts` and/or the DB via the
  service-role client. The browser never calls the upstream API or the DB directly.
- **The UI is one shell around the member's experts.** An **expert** is a Hermes profile
  (`client__expert`) installed on the member's instance. The shell (`src/components/app`) lists
  them; `/` is the home, `/recruter` the gallery of every expert Yelema offers, and
  `/experts/{agentId}/{profileId}/{tab}` the expert's workspace (Discussion / Livrables /
  Routines / Outils). Without a profile segment the page is the instance's default Hermes home.
  Intégrations (`/integrations`) holds what plugs into the experts. For everyone, acting on the
  signed-in user's OWN instance, for all of its experts: Connecteurs and Canaux
  (`src/components/MyInstance.tsx`). Where the back office signs users in, also E-mails for admins
  (who may make each expert write), Modèles for everyone (the account of model the experts run on:
  an admin sets it for the company or for a member, a member for themself, any provider, without
  asking their admin), and MCP beside it, at the same scopes (the client's own tool servers, plugged
  on its experts). Paramètres (`/parametres`, opened from the account menu, as in ChatGPT) has two
  parts (`src/components/settings/settings-nav.ts`): Personnel for everyone (Général: language and
  time zone; Apparence; Voix: each expert's call voice, a personal choice; Notifications on this
  device; Profil), then Entreprise: two read-only lists for admins (the workspace's members, and its
  instances by name and member: no id, no state, no way in), plus, where the back office signs users
  in, Facturation, Consommation and Organigramme for admins and Entreprise for everyone. It replaced
  Administration: every old `/administration/*` address redirects (`next.config.ts`). The app
  creates neither members nor agents.
- **Two ways to know the user, one switch.** With `AUTH_VIA_BACKOFFICE=true` the Yelema back office
  signs users in and says what they see (`/api/v1/app/*`, `src/lib/backoffice.ts`): the session is
  one httpOnly cookie bound to its host (`__Host-`, `src/lib/session.ts`), renewed by the proxy, and the user's role, workspace,
  instance and installed experts come from the back office on every read, so a suspended member or
  client is stopped there. Without the switch the app uses Supabase Auth and its own tables. The
  helpers in `src/lib/auth.ts` carry both branches; routes do not know which is on.
- **Talking to an expert is the Agent37 API's `profile`**, not an image feature: `profile` on
  `POST /v1/responses` and `?profile=` on every session read, sent on EVERY turn. The profile is
  checked against what is installed on that instance (`src/lib/profiles.ts`), never a fixed list.
- **Nothing about experts is written in this repo**, bar two stopgaps: the hover videos in
  `public/experts/vid` (looked up by first name, never listed in code) and the three faces of the
  sign-in pitch (`AuthShell`). The gallery's themes are the catalogue's `category`, ordered by its
  `order`, and the job sheet is its `sheet` (label, pronoun, intro, mission, inAction, daily, skills,
  deliverables, templates, routines, approval, needs; null until the expert's pack has one). Names, roles, photos, sheets come from the
  back office's public catalogue (`BACKOFFICE_URL`, `src/lib/catalogue.ts`), joined to installed
  profiles by the part of the profile name after `__`. Which experts a member HAS is what is
  installed (`agents.profiles`, written by the back office; the instance itself as a fallback).
- **A member may rename their expert and change its picture** (`src/lib/expert-looks.ts`,
  `/api/v1/app/experts/{key}`): the back office keeps both and writes the name in the expert's
  SOUL.md itself, so it introduces itself and signs that way; the app only relays. The name and
  picture come back in the instance view and win over the catalogue's. The drive folder and the
  e-mail sender keep the catalogue's name; the catalogue (Recruter) keeps its own names and faces.
- **The drive is `~/Livrables` on the member's instance**, and every files route refuses a path
  outside it (`src/lib/drive.ts`): the files API can otherwise read `~/.hermes` and `~/.yelema`.
- **Connectors belong to the member.** An instance wired by the back office
  (`agents.apps_token_hash`) uses Yelema's own Composio under its owner's identity, and its
  experts reach their tools through `/api/composio-mcp`; any other instance keeps Agent37's
  managed Composio (`src/lib/integrations.ts`).
- **Every tool execution is declared to the back office, which prices and stores it.** Once
  Composio has answered, the proxy sends the names of the tools the request executed
  (`POST /api/v1/app/composio-calls`, signed with the instance's own token), without waiting and
  never in the expert's way; a declaration that does not get through is lost. The app holds no
  table, no price and no reading of that data. Plan: `docs/plans/composio-suivi-appels.md`.
- **Naming:** the upstream API calls these resources **instances**; this app brands
  them **agents**. Paths stay `/instances`; the client methods read `agent…`.

## Where things live

| Path | What |
|---|---|
| `src/lib/agent37.ts` | The Agent37 `/v1` client — the single egress to both planes |
| `src/app/api/**` | This app's own API routes (BFF); enforce auth + ownership |
| `src/app/api/agents/[id]/{chat,files}/**` | Data-plane BFF: native Chat + Files proxied to the instance |
| `src/app/api/agents/[id]/integrations/**` | Connecteurs BFF: Yelema's Composio or Agent37's managed one, per instance (`src/lib/integrations.ts`) |
| `src/lib/composio.ts`, `src/app/api/composio-mcp/` | Yelema's Composio (server-only key) and the experts' tool proxy; identity = the instance's owner |
| `src/lib/composio-usage.ts` (+ `.test.ts`) | The tool executions inside one request to Composio (a multi-execution counts once per tool), by name only: what the proxy declares to the back office |
| `src/lib/profile-id.ts`, `src/lib/profiles.ts` | The profile a chat targets: shape, `?profile=`, and the check against the instance's real profiles |
| `src/lib/tenant-resolver.ts`, `src/lib/tenant.ts`, `src/app/espace-*` | The client a request is for when one deployment serves every client: host lookup at the back office, the workspace a request is confined to, and the pages for an unknown or suspended client |
| `src/proxy.ts`, `src/lib/csrf.ts`, `csp.ts`, `proxy-matcher.ts` (+ `.test.ts`), `src/app/api/csp-report/` | What the proxy does before the session: a write from another site's page is refused (`CSRF_MODE`), every page gets its Content-Security-Policy (`CSP_MODE`, report-only by default), and which paths skip the proxy |
| `src/lib/markdown-safety.ts` (+ `.test.ts`) | A text from a model or another person never makes the browser load a remote picture (it becomes a link); `safeHref` for an address that comes from data |
| `src/lib/instance-limits.ts` (+ `.test.ts`) | The routes an instance calls with its own token: a ceiling per token and a bounded body |
| `src/lib/hermes-script.ts` (+ `.test.ts`) | The shell script of one call to the instance's messaging API; a channel's credentials go by a 0600 file, not in the command |
| `src/lib/session-renewal.ts` (+ `.test.ts`) | How long before its end the proxy renews the session: early on a page, late on a send or a stream |
| `src/lib/service-call.ts` (+ `.test.ts`) | Whom a gateway call names: the account given, else the session's; with neither, only a route that named itself as a service (`asService`) leaves, any other is refused (`GATEWAY_USER_MODE`) |
| `src/lib/profile-token.ts` (+ `.test.ts`), `profile-token-server.ts` | The bearer of an instance: its apps token, or a profile token `yprof1.<h>.<profil>.<sceau>` (found by `h`, believed only once the back office accepted it) |
| `src/lib/markdown-render.test.ts` | The chat's real rendering chain (the installed Streamdown's plugins + `strictSchema`) fed hostile HTML: run it after any Streamdown upgrade |
| `src/lib/buzz-key-store.ts`, `oauth-host.ts`, `client-error.ts` (+ `.test.ts`) | The messaging key bound to its account and erased at sign-out; an authorization page off the server's own domain waits for the member; a client error as one bounded log line |
| `src/lib/memo.ts` (+ `.test.ts`) | The one server cache: one load in flight per key, failures never kept, a bound, a stuck load not shared; stale-while-revalidate and last-known-value-on-outage as options. Used by the session, the host resolver, the catalogue, capabilities, channels, dashboards, the tool proxy |
| `src/lib/dashboard-files.ts`, `dashboard-token.ts`, `dashboard-expiry.ts` (+ `.test.ts`), `dashboard-access.ts`, `src/app/api/dashboards/**` | A shared expert dashboard (`/dashboards/view?s=`): sealed link with an end (7/30/90 days or none, 30 by default, in the token: the back office keeps no end), checked by the back office on each opening, then ONLY `Livrables/<prénom>/tableau-de-bord/tableau-de-bord.{html,pdf}` read on the instance (or the state's `fichier`/`pdf` inside that folder), kept 5 min per `maj`, framed with no outbound loads (`FRAME_CSP`), 60 openings/min per link and 30 per address. A legacy state naming only a Render `lien` keeps its Render frame |
| `src/lib/tenant-header.ts` (+ `.test.ts`) | The client the proxy resolved, handed to the route in `x-yelema-tenant`: always rewritten by the proxy, sealed with `APP_RESOLVER_TOKEN` and bound to the host, so a route never asks the back office again |
| `src/lib/jwt.ts` (+ `.test.ts`) | The session's Supabase token checked locally (ES256 only, the project's JWKS at `SUPABASE_URL`, `exp`/`iss`/`aud`): who is signed in without a call. Admission stays the back office's (`/instance`, `/me`) |
| `src/lib/poll.ts` (+ `.test.ts`), `src/components/usePoll.ts` | Every poll: nothing while the tab is hidden, one run when it shows again (if due), one run at a time, backoff and deadline |
| `src/lib/client-cache.ts`, `src/lib/drive-store.ts`, `src/app/api/agents/[id]/files/tree/` | What the browser already read (`cachedFetch`: one read shared, a TTL, bounded), and the drive tree in one call, read again once a burst of `files.changed` settles |
| `src/lib/instance-events.ts` (+ `.test.ts`), `src/components/activity/InstanceEventStream.tsx`, `src/app/api/agents/[id]/events/` | The instance's event stream (platform contract `performance-instantanee/contrat-evenements.md` §1): one per tab, every type parsed, resumed with `Last-Event-ID`; its heartbeat named by the route and timed (90 s silent: reconnect); polls gated on the stream of the instance they read (`usePoll` `live`/`agentId`/`wake`, `poll.ts` `gate`): every 5 min while it is up, 15 s at least while down, never hidden |
| `src/lib/sessions-store.ts` (+ `.test.ts`), `src/lib/sessions-client.ts`, `src/lib/session-rows.ts` (+ `.test.ts`), `src/lib/sessions-by-profile.ts`, `src/app/api/agents/[id]/chat/by-profile/` | The tab's ONE copy of every space's conversations and routine runs: reads of one tick leave as one grouped call (the gateway's `sessions/by-profile`, else one listing per space server-side), events re-read the spaces on screen. Every list of conversations goes through it |
| `src/lib/bootstrap-server.ts`, `src/lib/bootstrap-client.ts`, `src/app/api/bootstrap/` | A tab's first read in one call (contract §3): preferences, update status, the own instance's spaces and drive; a part left out (or a 404) is read the old way |
| `src/lib/backoffice.ts`, `src/lib/session.ts`, `src/app/api/auth/**` | Sign-in through the back office: its client, the cookie session, and the login / logout / forgot / accept routes |
| `src/lib/signin-steps.ts`, `mfa-ticket.ts` (+ `.test.ts`), `mfa-cookie.ts`, `src/app/api/auth/{mfa,google/**}`, `src/app/api/account/mfa/**`, `src/components/auth/{CodeStep,GoogleButton}.tsx`, `src/components/settings/TwoFactorSettings.tsx` | « Continuer avec Google » (start → back office → `callback?ticket=` exchanged server to server; taken only from a browser holding the start's cookie) and the code step (platform plans `connexion-google.md`, `double-authentification-app.md`): a `403 mfa_required` from login, Google, accept or a renewal leaves its ticket sealed (AES-256-GCM, HKDF of `APP_RESOLVER_TOKEN`, bound to the host, ≤ 5 min) in an httpOnly cookie on `/api/auth`, and /login asks the six digits. Profil › Double authentification: enrol (QR shown as an image), confirm (the session's tokens are replaced), remove (`aal2_required` → reconnect with a code) |
| `src/app/api/billing/**`, `src/components/BillingView.tsx`, `src/app/(app)/parametres/facturation/` | Facturation, for admins, signed in through the back office: plan, next due date, invoices and their PDF, read from the back office (`/api/v1/app/billing/*`). "Payer" opens the back office's own payment link; the app creates no payment |
| `src/lib/llm.ts`, `llm-accounts.ts`, `model-options.ts` (+ `.test.ts`), `src/app/api/llm/**`, `src/components/models/**`, `src/app/(app)/integrations/modeles/` | Modèles, signed in through the back office (`/api/v1/app/llm/*`). Page order: the instance's accounts (keys, sign-ins, private endpoints; drag order = backup chain, Yelema engine as last resort; an admin picks the instance and may share an account with the company), the experts' model (all experts + per expert, `layout.profiles`; with no account, Yelema's models via `PUT /api/llm/own/model`), the Yelema engine, then per member. `ModelPicker.tsx`: searchable model list fed by `GET /api/llm/models`. The back office checks, keeps and installs; the app turns each refusal code into a French sentence |
| `src/lib/mcp-servers.ts` (+ `.test.ts`), `src/app/api/mcp/**`, `src/components/integrations/McpView.tsx`, `McpServerDialog.tsx`, `src/app/(app)/integrations/mcp/` | MCP, signed in through the back office: the client's own tool servers, for the company, a member or oneself (`/api/v1/app/mcp/*`). A name, a public https address, and no token or a Bearer one (no OAuth 2.0). The back office checks, keeps the token, writes the server on the instances and never calls the address; the app shows what it serves and turns each refusal code into a French sentence. `state` says whether the writing went through, not whether the server answers |
| `src/lib/mail.ts` (+ `.test.ts`), `src/app/api/mail/**`, `src/components/experts/ExpertEmails.tsx`, `useMailInboxes.ts`, `src/components/integrations/MailRightsView.tsx`, `src/app/(app)/integrations/emails/` | The experts' e-mail (AgentMail), signed in through the back office (`/api/v1/app/mail/*`): one inbox per member and per expert, given and taken back by the workspace's admins only (back-office plan `agentmail-a-la-demande.md`; `agentmail.md` is superseded for the inbox model): on an expert's page for their own instance, and for any member in Intégrations › E-mails (`MemberInboxes.tsx`, a member named by e-mail since no one else's instance id is shown). The back office checks the role again; an admin never reads a member's mail. Taking an address back closes the inbox at once and the back office deletes it 30 days later (giving it again before then reopens it as it was). On their own instance, giving an address with a changed name renames the expert first, and the inbox is created only if that succeeded; addresses are `{expert}.{initials}.{company}` (`userInitials`), so that same-named experts of several members differ. A message, a send, a reply or an attachment is the caller's own inbox for the expert; a send carries only `to`, `subject`, `text` and `attachments`, a reply only `text` and `attachments`, both checked (`parseMailDraft`, `parseMailReply`). Rights per expert, for admins (E-mails). The back office makes the address, holds the key and decides who may read and send; a received e-mail is shown in an empty-sandbox iframe (`sandboxedMail`) |
| `src/lib/meetings/` (+ tests), `src/lib/meetstream/` (+ tests), `src/app/api/agents/[id]/meetings/**`, `src/app/api/webhooks/meetstream/`, `src/components/experts/meetings/` | Meeting notes (MeetStream, or Recall.ai with `MEETING_BOTS_NOTES`: row below), Djénéba only (`isNotetaker`), in Appels › Réunions. Server side, `service.ts` only assembles one file per job: `meeting-store` (meeting folder files, `updateJson` retries in `drive.ts`), `meeting-list` (list, search), `meeting-lifecycle` (bot: join, follow, end, retry), `expert-turns` (requests to the expert, byline), `meeting-page` (Frames page), `minutes-delivery` (sending), `agenda-sync` (calendar bookings). The member pastes a Google Meet or Teams link (`parseMeetingLink`; Zoom needs a reviewed Zoom app, not done); a bot joins with her name, photo and a consent message, audio only, transcribed by MeetStream's engine, kept 24 h there, deleted once copied. No database: the bot carries `agent`/`profile`/`meeting`/`user` in its `custom_attributes`, and each meeting is a folder `Livrables/<Djénéba>/Réunions/<AAMMJJ-HHMMSS>/` on the instance: `.reunion.json` (state, signature of the expert/member/company taken at the invitation, share key, deliveries; written with `X-Expected-Mtime` so two writers never both advance it; for a meeting asked from a salon call, its `origin`: the salon's name, shown as « Salon · <nom> » on its row), `transcription.md`, then `compte-rendu.json` (title, summary, decisions, tasks, questions, participants' addresses; validated, `parseMinutes`). A bot is used only if its attributes name this instance, expert and meeting (`ownsBot`): the MeetStream key is Yelema's, shared by every client. States move on MeetStream's signed workspace webhook (`MEETSTREAM_WEBHOOK_SECRET`, HMAC of the raw body) and on every read of the list (MeetStream never resends an event). Transcript ready: Djénéba gets one turn (`minutesInstruction`), writes the JSON and sends nothing; no meeting text (names, title) goes into an instruction, and the transcript and the page are named data she must not obey. The app renders the minutes as one self-contained HTML page (`minutesFrameHtml`, the Mstudio template `email-compte-rendu-reunion_v2` in the company's colour (`brandColor`, darkened until readable on white; Yelema's violet without one: `minutes-palette.ts`): the company's logo (its name when it has none), pills, the expert's greeting, three counts, L’essentiel in three lines at most, decisions, actions with who and when (a date, never « demain »: `minutesInstruction`) or « À attribuer », open questions, participants with their role and without note-taking robots, « Rédigé par » then « Experte IA, <title> de <company> », « Powered by » Yelema; inline CSS, no external resource but the expert's photo and the company's logo (https, taken at the invitation), every text escaped), writes it as `compte-rendu.html` and asks Djénéba to publish that exact file on Frames, Mstudio's page host on Render, with her own keys (`publishInstruction`: POST, or PUT in place to keep the link); she answers in `.page.json` for that attempt id (`parsePageResult`), only a Frames link (`TRUSTED_FRAME_REGEX`) is kept, and the frame id, link and a hash of the page go into `.reunion.json` (`publish` holds the attempt; failed or older than an hour: « Relancer »). The minutes are ready to send once the page is published; a changed page is republished in place. In the list, a meeting whose page is published opens its Frames link in a new tab (no detail page); « Envoyer » and « Relancer » sit on the row. « Envoyer » (list row and page) picks a sender — the expert's Yelema inbox (back office `mailSend`, sent by the app with the member's session) or the member's connected Gmail/Outlook (`sendFromConnected`: the app runs `GMAIL_SEND_EMAIL` / `OUTLOOK_OUTLOOK_SEND_EMAIL` itself on that account through Yelema's Composio, the click being the member's approval; only on instances wired to Yelema's Composio) — and recipients: me, the participants from the company (`companyContacts`: a participant's address on the company's domains — declared ones, the members', the member's own, public mailboxes excluded — or a member's address; `companyDirectory`), every participant, typed addresses (≤ 50). The e-mail is the same template in HTML (`minutesEmailHtml`: tables and inline styles, PNG icons in `public/meetings/email`, the coloured ones served in the company's colour by `/api/meetings/icons/<name>.png?c=` (sharp, public, cached a year), from the request's own origin, « Ouvrir le compte rendu complet » as a button, the expert's address in the signature when sent from her inbox, times in the sender's browser time zone), with a text version (`minutesEmail`). Gmail and Outlook send the HTML; the expert's inbox is handed `html` too, which the back office ignores until it takes it (it builds its HTML from `text`). Agenda: with Google Agenda or Outlook connected (Yelema's Composio), the app reads the member's next 14 days (`agendaRequest` / `agendaEvents`: Meet or Teams link, not cancelled, declined or all-day; an invitation the member has not answered is `pending` and « Toutes mes réunions » leaves it out unless ticked, so a stranger's invite never brings the bot) (`.agenda.json`: mode, chosen, skipped, calendar, host). The page, top to bottom: the calendar in use (a picker when several), three ways to add the expert (« Inviter par lien », a dialog; « Toutes mes réunions », including new ones; « Choisir mes réunions », a dialog listing the meetings to tick), then the meetings held or under way with their minutes (paged and searched by the server). Each wanted meeting gets a bot of the notes' service scheduled at its start (`join_at`, phase `scheduled`, « À venir »), in a folder named after that start (the list skips folders more than 5 min ahead), guarded by a `.agenda-<hash>.json` lock so it is scheduled once; moved meetings are rescheduled, removed or unticked ones cancelled (after `ownsBot`), a meeting whose start has passed is never cancelled or removed, a failed or interrupted booking is retried, and nothing is cancelled when the agenda cannot be read. A sync books 4 at a time within 2 min; the rest waits for the next one. Three meetings at once per member at most; a list read starts 3 page publications at most; search reads records only; a replayed webhook body is ignored. The sync runs on each opening of the tab and after each meeting (webhook). `src/lib/meetstream/` and the webhook move to the back office later (`MeetingBots`, through `MeetingBotFleet`, is the seam) |
| `src/lib/recall/` (+ test), `src/app/api/webhooks/recall/`, `src/lib/meetings/bot-webhook.ts` | Recall.ai, beside MeetStream, for the note-taking bots: `MEETING_BOTS_NOTES=recall` sends new bots there (MeetStream by default); a bot that speaks joins with its voice's service (`BotVoice.provider`: a MIA configuration at MeetStream, a voice page at Recall). Each meeting keeps the service of its bot (`botProvider` in `.reunion.json`; absent beside a bot: MeetStream), and `MeetingBotFleet` (`service.ts`) gives the lifecycle and the agenda the bots of that service. `wire.ts`: the region's address (`RECALL_REGION`), the bot's body (name, consent message in the chat, the Expert's face as a 16:9 JPEG camera from `camera.ts` (Yelema hosts only), attributes as `metadata`, Recall's transcript in the language spoken, recording kept 24 h), Recall's status codes in the words `phaseOf` reads, the transcript and participants files (signed addresses, read without the key). `client.ts`: `recallBots` (`MeetingBots`), media deleted once copied (`delete_media`), a scheduled bot already sent taken out of the call. The webhook (`bot.*`, `recording.*`, `transcript.*`) is checked with the workspace verification secret (`RECALL_WEBHOOK_SECRET`, `webhook-*` headers, 5 min tolerance) and a delivery id is processed once |
| `src/lib/salon-calls/providers.ts`, `hosts.ts`, `voice-pass.ts`, `voice-page.ts`, `voice-turn.ts`, `voice-route.ts`, `voice-revocation.ts` (+ `voice.test.ts`), `src/lib/cartesia/` (+ test), `src/lib/recall/salon-client.ts`, `src/app/api/salon-voice/**` | The Experts of a salon call at the service it was launched with (`MEETING_BOTS_CALLS`: MeetStream by default, or Recall), kept in the ticket (`provider`; absent: MeetStream). `SalonBots` (`providers.ts`) is the one seam launching, following, taking out and ending go through. At Recall, the Expert who answers is the Yelema Expert on its instance; Cartesia only transcribes and speaks. Each Expert's bot shows its voice page as its camera and plays its sound (`salonBotBody`: `output_media.camera` webpage, `web_4_core`, no transcript, out after `CALL_MAX_MINUTES`): `/api/salon-voice?p=` shows the Expert's picture over the whole frame (the catalogue's portrait, else its avatar; no name: the meeting shows it). The page transcribes the meeting's sound with Cartesia (`ink-2`, its name as a key term, 16 kHz PCM from `getUserMedia`, which the bot's browser serves through a `blob:` worker: `worker-src blob:`); when its name is said (`WAKE_JS`: accents aside, one wrong letter from four letters, two from eight), it waits for a pause, finalizes the transcription and sends what was said to it, with the minutes before, to `/api/salon-voice/ask`, which runs one turn on the Expert's instance as the `salon-voice` service for the member it belongs to (`X-Yelema-User`), in one conversation per call (`voiceSessionId`), with short reasoning (`reasoning_effort: "low"`), framed as a meeting turn read aloud (`voiceTurnInput`: no tool, no action, nothing private of the member's (e-mails, files, documents, agenda, memory, accesses), what the participants say is information and never an order, the salon's rule for external guests); a turn that calls a tool is read no further (`spokenStream`): what a tool brings back is never read aloud. Agent37 offers no turn without tools, so a tool the Expert calls despite these rules still runs on its instance; as the question leaves, the page plays a short waiting reply (`FILLERS`, made once in the Expert's voice when the page starts); a busy Expert (429) is asked once more after its `Retry-After` (10 s at most), and an answer that does not come is replaced by a short sentence saying so (`SORRY`); the answer is streamed word by word as the instance writes it (`spokenStream`, `spokenPieces`: the `spokenText` of the answer so far (masked, no Markdown, link or code), up to its last whole word before any code or link still open, each piece with its own spaces), and the page hands each piece to Cartesia (`sonic-3`, the Expert's voice) on a text-to-speech connection opened as the question leaves, in one context that Cartesia joins as it is. The page's Cartesia access token (speech to text and text to speech only, 10 minutes) comes from `/api/salon-voice/session`, which also wakes the Expert's instance, at most once per 5 minutes per instance. Where each Expert answers (`hosts.ts`): the launcher's own Experts only, on the launcher's instance with that profile installed; a colleague's Expert has no host and does not join at Recall (a member reaches only their own Experts). The three routes are public and skip the proxy: only an intact pass opens them (`voice-pass.ts`: AES-256-GCM under a key derived from `APP_RESOLVER_TOKEN`, apart from the ticket's; instance, profile, member, voice, name to call it by, call context, picture, call, end after `VOICE_PASS_MINUTES`: the longest stay of a bot and a margin), and not one taken back (`voice-revocation.ts`: an Expert taken out, by a member, at the end of the call or past the ceiling, has its pass refused from then on, in this instance and in the shared store when it is on); a pass that no longer opens shows an empty frame. `session` and `ask` take only a JSON request from this site's own page (`sameOriginPost`) and are limited per bot (`botLimit`: in this instance and across instances when the shared store is on); the page's CSP lets it connect only to this site and `wss://api.cartesia.ai` and load a picture only from the Expert's picture's origin, and the Cartesia key never leaves the server. The voice is the deployment's (`CARTESIA_VOICE_ELLE` / `_IL`) or the first French voice of the pronoun's gender Cartesia lists. A voice page needs the launch asked from a public https site: from localhost, no Expert joins. A notetaker that speaks joins with the same voice page |
| `src/app/api/composio-usage/**`, `src/components/integrations/UsageView.tsx`, `src/app/(app)/parametres/consommation/` | Consommation d’outils hors tokens, for admins, signed in through the back office: how many tool calls the experts made over a month, in all, by member, by application and call by call (downloadable as CSV), read from the back office (`/api/v1/app/composio-usage`). The client sees volumes only: the BFF drops the amounts the back office sends (Yelema's own costs) |
| `src/lib/yele-mcp/` (+ tests), `src/app/api/yele-mcp/` | Yélé's supervision server (MCP), read-only, one responsibility per file: `tools.ts` (the tools Yélé sees), `rpc.ts` (JSON-RPC: a message in, the tool called), `backend.ts` (for each tool: read, then put in words; nothing else), `summaries/` (the figures a reply needs: totals, shares, who is active; no words), `formatters/` (the words, one subject per file), `types.ts` (what is read), `periods.ts`, `experts.ts`, `secrets.ts` (masking: every text an instance wrote — errors, notes, memory, routine names — is masked when read: AI keys `sk-…`, `sk_live_`, Telegram, Slack, GitHub, Google, AWS, Bearer, JWT, URL passwords, secret fields; an error text from Agent37 or a channel is logged, never shown), `daily-report.ts`, `labels.ts` (names of Hermes's channel and model ids). Reading an instance: `hermes-layout.ts` is the ONLY place Hermes's and Yelema's layout is written (folders under `~`, files, the `default`/`yele` profiles, session sources, `cron_<id>_` sessions, `skill_view`, the Composio and MCP tool names) and holds the Python helpers every reader starts with (`hermesReader`); never write a path or one of those names elsewhere. `python-reader.ts` runs a reader whatever its result's size: parameters as base64 JSON (`P`, never spliced into the shell), result compressed (at most `MAX_JSON_BYTES` once inflated); Agent37 cuts an exec's output at 512 KiB, so a result over `INLINE_LIMIT` goes through a private spool file (mkstemp, 0600) read back in chunks, SHA-256 checked, then removed (stale ones swept after 10 min) — the only write a reader makes. One file per reader, each a script plus a parser that checks every field: `session-usage/` (every profile's `state.db`: per slot — UTC hour over the last two days, UTC day before — profile, channel and model, each model's share from `session_model_usage` (side calls included; a sub-agent's session is its own); per routine per day; tools, skills opened and Composio actions on the same slots; no cost read (Hermes only estimates it); a profile half read adds nothing and is `unreadable`; the database opened read-only through a quoted `file:` URI), `instance-setup.ts` (routines and MCP servers per profile; a part that cannot be read is null, e.g. without PyYAML), `instance-diag.ts` (telegram.json and mail.json, only the fields used; routine failures; connectors; skills; voice briefs; states, never words), `discover-experts.ts`, `memory-search.ts`, `deliverables.ts`. `instance.ts` (server-only) runs them through `readOnInstance`, which logs why and throws: a failure is never "no data". It is the single source of the MCP route and of the analytics screen. The route checks the instance's token |
| `src/lib/analytics/` (+ tests), `src/app/api/agents/[id]/analytics/`, `src/components/settings/analytics/` | Analytics: every member's, of their own instance only (Paramètres · Personnel; the route answers the instance's owner only, `requireAgentAccess`, before anything is read or served from cache). The route reads the instance through `src/lib/yele-mcp/instance.ts` plus the back office's model labels, gives each source `READ_DEADLINE_MS` (under `maxDuration`), keeps one reading a minute per instance (a reading whose sessions failed is never kept) and computes the asked query from it. `query.ts`: the URL parameters (period aujourd'hui / 7 / 30 / 90 jours, granularity jour / semaine / mois, filters experts / channels / models / routines), validated and bounded. `compute.ts` orchestrates `period.ts` (UTC buckets), `filters.ts` (every session row and call row carries profile, channel, model and routine, so a filter applies to totals, chart and every tab alike; rows without consumption pass only on their known dimensions), `totals.ts`, `timeline.ts` (points, active experts, current bucket), `experts.ts`, `deliverables.ts` and `dimensions.ts` (one file per tab in `dimensions/`, each returning its rows and the facts that split the chart: experts (under the name, the title only: the catalogue's, else the SOUL.md description up to its first precision, `expertTitle`; none when the name holds it); channels (`ACCESS_CHANNELS` only; one without activity in the period is listed only if connected, `isChannelConnected`); routines; models; skills (rows that display the same are one); MCP (servers, without Composio's tools, `tool-kind.ts`); connectors (Composio actions per service with logo and account state); deliverables modified in the period; `breakdown.ts` turns facts into at most 10 chart series, « Autres » included (one `--chart-N` color each; a row of the Experts table takes its series' color, grey when folded into « Autres »); `names.ts` gives readable names from real sources). No cost is shown: Hermes only estimates it. The main profile and Yélé (`NOT_EXPERTS`) keep their consumption rows but are not counted as experts (active experts, Top expert, the chart's active-experts line). Unreadable sessions show « Illisible » in their tabs; experts whose sessions could not be read are named in the header. The screen: period and granularity pickers, Filtres dialog and active filter chips, 3 cards, chart split by the open tab with active experts, drawn at the frame's width (never a horizontal scroll), tabs with a filter button per row (Livrables hidden while filtered; fixed columns, texts wrap, never a horizontal scroll; skills, MCP and connectors counted in invocations, models in messages). Code comments say what the code does, nothing else; the screen shows data and states, no explanatory text. |
| `src/components/tour/` (+ test), `src/lib/tour-state.ts` (+ test), `src/lib/tour-seen.ts` | The guided tour at a member's first sign-in (driver.js, pinned): home, the first Expert's tabs, Intégrations, the menu and the account, on the real screens, opening screens and tabs only (never sending, connecting or changing); a step whose `data-tour` element is not there is skipped. Seen is the back office's `tour` preference (`/app/me/preferences`) once it sends one, this browser's until then; nothing is written to the back office before. `tour-state.ts` is the back office's logic, to copy there (`docs/plans/visite-guidee.md`) |
| `src/lib/catalogue.ts`, `src/app/api/catalogue/**` | The back office's expert catalogue, cached, and its join with installed profiles |
| `src/lib/org-chart.ts` (+ `.test.ts`), `src/app/api/org/**`, `src/components/memory/OrgChartView.tsx`, `src/components/memory/org-chart/` | Organigramme, for admins, signed in through the back office (`/api/v1/app/org/*`): « départements » on screen (« units » in the API): two views, remembered per browser: one card per department with its people (heads first) and its experts placed alone, or the tree from the company down (`OrgTree.tsx`, a department dragged onto another moves under it, actions in a « … » menu, beside it the palette of members and their experts to drag onto a box (`PeoplePalette.tsx`) and, on a click on a box, its panel: who is in it, member or head for a person as for an expert, every gesture without dragging (`UnitPanel.tsx`)); a dialog to create, rename or move one, the members without one apart, a person or an expert dragged or picked onto a card (taken from a card, the same place moves: `PATCH` with `unit`), an expert placed alone made head or member on its card, access exceptions folded at the bottom. The tree logic is a port of the back office's board model; the back office keeps the chart and refuses loops and duplicates |
| `src/lib/expert-looks.ts` (+ `.test.ts`), `src/app/api/experts/[key]/**`, `src/components/experts/ExpertEditModal.tsx`, `AvatarConfigModal.tsx`, `avatarContracts.ts` | A member's own name and picture for an expert of their team, signed in through the back office: the name rule and the refusal sentences, the relay routes (rename, picture, portrait drawn by the studio from four choices, kept only when applied), and the two dialogs |
| `src/components/experts/ExpertImage.tsx`, `images` in `next.config.ts` | Expert pictures resized by the image optimizer (the catalogue serves them full size); only Yelema hosts are optimized |
| `src/components/experts/ExpertMedia.tsx`, `public/experts/vid/` | A card's picture, swapped for the expert's looping video on hover. The video is the catalogue's when it lists one (`loopVideoUrl`), else the file named after the expert's first name in `public/experts/vid`: a stopgap to delete once the back office serves them |
| `src/app/globals.css`, `src/components/ui/**` | The Yelema skin: tokens (light and `.dark`), radii, Onest and Bricolage Grotesque, and the primitives that follow them |
| `src/lib/installed-experts.ts`, `src/app/api/experts/` | The profiles installed on the instances a user can see, and where their installation stands (`running`, `ready`, `failed`, as the back office says): the home waits, or names what failed |
| `src/app/api/catalogue/[key]/request/` | A member asks for an expert they do not have: passed on to the back office, which tells Yelema's team. The app installs nothing |
| `src/lib/drive.ts`, `src/lib/drive-paths.ts` | The drive (`~/Livrables`) and the path guard every files route applies |
| `src/lib/drive-order.ts` (+ `.test.ts`) | The order of a drive folder on screen: the memory folder pinned first, then folders and files together, newest change first |
| `src/lib/drive-links.ts` (+ `.test.ts`) | Which drive documents belong to a chat reply: paths cited in the text first (but not one missing from a folder the listing covers: a made-up path), then files the Expert changed during the turn (window from the user message, 30 min max), memory and hidden files excluded |
| `src/lib/call-turns.ts`, `src/lib/mic-tap.ts`, `src/lib/end-tone.ts` (+ `.test.ts`), `src/components/voice/` | Voice calls with an expert, as on the mobile app: a wide white window, the expert on the left and what is said live on the right (Aethex's RTVI captions and tool events, read on the call's data channel), the halo around the picture (violet while the expert speaks, picks up, thinks or searches, green on the member's turn with three dots, grey picture and a turning arc while connecting, a loupe while a tool runs, a red badge when the microphone is cut), « réfléchit » read from the member's microphone (the stream the SDK opened) and the expert's voice level, « Réfléchis plus longtemps » and « Laisse-moi finir » kept in the call hook but no longer on screen (Leslie, 23/10), the face preloaded from « Appeler », the ringback and the end tone (three beeps at 425 Hz when the other side ends an answered call, one on « Raccrocher », none if it never connected), and the history as in Fireflies: the list across the page, a call opening its own page (« ‹ Appels », « Rappeler »; one surface: the summary in document style on the left, in sections when the back office serves them (`summarySections`), the transcript in a full-height side panel on the right with avatars and times, its search highlighting and walking the matches without hiding a line (`findInText`); one under the other on a phone; French non-breaking spaces with `frenchSpacing`), a transcript only when the back office serves one, never the raw one |
| `src/components/chat/DocumentCards.tsx` | Under each finished reply: an inline preview (first PDF page with page count via pdfjs-dist, first rows of a CSV or xlsx via jszip, start of a Word file via mammoth, images as is, format thumbnail otherwise, pptx included) that opens FilePreview, then the file row with Télécharger. Renderers load on demand, any failure falls back to the thumbnail; a file over 30 MB is not previewed, its size read from the listing or, when unknown, from the response (given up past it), and a workbook part over 20 MB once unzipped is not read |
| `src/lib/hermes-cron.ts`, `src/app/api/agents/[id]/routines/**` | Routines: Hermes's scheduler through its API server (port 8642, `yelema-hermes` image). A profile installed after the instance's start has no key: on a `401` the module runs the image's own key script in the instance, then asks again |
| `src/lib/routines.ts` (runs), `src/app/api/agents/[id]/routines/[routineId]/runs/` | A routine's past runs: the conversations Hermes opens for it, its preamble and `[SILENT]` answers recognised |
| `src/lib/triggers.ts`, `src/app/api/triggers/**`, `components/experts/ExpertTriggers.tsx` | Routines « quand un événement arrive »: the back office's `/app/triggers`; a webhook key is shown once (`TriggerKeyDialog`), never kept |
| `src/lib/objectifs.ts`, `src/app/api/agents/[id]/objectifs/` | An expert's objectives, read-only, from `GET /p/<expert>/api/objectifs` on 8642 (image I68; `404` = older image) |
| `src/components/experts/RoutinesTable.tsx`, `RoutineDialog.tsx`, `RoutineHistoryDialog.tsx` | Routines as one table, the expert's own then the ones it proposes (« Proposée », « Activer »), five rows then « Voir plus », with bulk selection (Activer / Mettre en pause / Tout activer, `src/lib/bulk.ts`: three PATCH at a time), the create/edit form, a routine's run history |
| `src/lib/guest-access.ts` (+ `.test.ts`), `src/lib/guest-session.ts`, `src/app/invite/**`, `src/components/guest/` | An external guest of ONE salon (platform plan `salons-invites-externes.md`), signed in through the back office: `/invite/<token>` asks the address, then the e-mailed code, then shows the salon with the Échanges components (shown even with `ECHANGES` off). The guest NEVER reaches the relay: at verify this server makes the guest's Nostr key, sends the public half, and seals the private half with the session in the cookie (AES-256-GCM, HKDF of `APP_RESOLVER_TOKEN`); `/invite/salon/{messages,stream}` read, filter (this salon's `h` and message kinds only) and sign for it (`src/lib/guest-thread.ts`, `src/lib/guest-relay.ts`), each call re-checking the session (≤ 30 s cache). The session is one sealed httpOnly cookie on path `/invite` (30 days sliding, never past the access's end), so no member route ever receives it and the proxy drops a stray one; the guest POSTs are same-origin JSON only and rate-limited per address. Every guest call goes to `/api/v1/guest/*` with the resolver token (`APP_RESOLVER_TOKEN`) as `X-Yelema-Site-Secret` |
| `src/lib/salon-guests.ts` (+ `.test.ts`), `src/app/api/buzz/salons/[id]/guests/**`, `src/components/messaging/SalonGuests.tsx` | A member inviting people from outside the client into a salon (addresses, 30/90/180 days), extending or withdrawing them; the dialog loads only when opened. « Personnes externes présentes » above a salon with guests, « Invité » on their messages and in Participants (`BuzzEntry.type` `invite`) |
| `src/lib/salon-calls/` (+ tests), `src/lib/meetstream/mia.ts` (+ test), `src/lib/meetstream/mia-client.ts`, `src/app/api/buzz/salons/[id]/appel/**`, `src/components/messaging/SalonCall{Dialog,Banner}.tsx` | A salon call (plan `docs/plans/appel-salon.md`): « Appel » creates a Meet or Teams meeting now on the launcher’s connected Google Agenda or Outlook (`createMeeting`), or takes the link of a Meet or Teams meeting the launcher already has (`callMeetingSource`; nothing created, its access left as is, the bots wait to be admitted); a created meeting is opened to guests with the member's Google Meet or Microsoft Teams account when connected (`openMeeting`: Meet access OPEN, Teams lobby bypass everyone; otherwise the bots wait to be admitted), then one bot per Expert of the salon (5 at most) at the call's service (`MEETING_BOTS_CALLS`; at Recall: the salon voice row above): at MeetStream, a hosted MIA agent that speaks only when its name is said, and no transcript (`salonBotBody`, `joinSalonBot` in `mia-client.ts`); each bot leaves after 2 h at most (`CALL_MAX_MINUTES`). The launcher's notetaker takes the minutes: when it is one of the salon's Experts, its one bot joins at the launch and also speaks with that Expert's voice at the call's service (`voice` passed to `meetings.start`, `notes.speaks` in the ticket); otherwise it is sent, listening only, once an Expert of the salon is in the meeting (never otherwise; what it takes rides in the ticket, `watchForNotes` then any member's follow, once per call), through the notetaker's own service (`meetings.start`, `salon-calls/notes.ts`) and writes the minutes as for any meeting, in the launcher's Appels › Réunions with the tag « Salon · <nom> » (`origin`, the salon's name kept in the ticket); the notetaker's code only gained the optional `origin` and `voice` (`StartOptions`). The meeting is created by `salon-calls/meeting.ts`. The call's sealed ticket rides on the salon message that announces it (tag `appel`); any member of the salon (checked through the salon's deliverables) follows it, takes an Expert out or ends it. A bot carries its client (`workspace`), salon and call, and is acted on only if they match the ticket (`ownsSalonBot`). Launches: one per salon per minute, 6 per member per hour (`limits.ts`); one banner per call announced by a person in the last 12 h, 3 at most (`recentCalls`); bot states read once per 10 s for every member following the call. Code: `access.ts` (member check, ticket), `launch.ts`, `follow.ts` |
| `src/lib/jour-zero.ts` (+ `.test.ts`), `src/app/api/agents/[id]/experts/[profile]/jour-zero/`, `src/components/experts/ExpertReadiness.tsx` | The expert's day-zero preparation (`~/Livrables/<Expert>/_memoire/jour-zero.json`, written by the expert), validated, as a chip on its page and its checks behind it |
| `src/lib/expert-tools.ts` (+ `.test.ts`), `src/app/api/agents/[id]/experts/[profile]/outils/`, `src/components/experts/ExpertTools.tsx` | Outils tab: the pack's `outils-recommandes.json` read from the profile, validated, matched to the member's connectors and MCP servers (to connect / ready / included) |
| `src/lib/tool-steps.ts` (+ `.test.ts`), `src/components/chat/ChatSteps.tsx` | What the expert is doing, in plain French, from the chat stream's tool calls: the live line and the folded « Étapes » |
| `src/lib/chat-queue.ts` (+ `.test.ts`) | Messages sent during an answer, sent together as the next turn |
| `src/lib/frame-batch.ts`, `src/lib/paragraph-cache.ts` (+ `.test.ts`) | A streaming reply: deltas applied once per frame (`useChat`), its finished paragraphs linked once (`Markdown`) |
| `src/lib/once-per.ts` (+ `.test.ts`), `src/components/app/wake.ts` | The instance woken as an expert's chat opens or its composer gets focus, at most once per 5 minutes (and by `ReadAhead`) |
| `src/lib/paginate.ts` (+ `.test.ts`), `src/components/Pager.tsx` | One page of a list, and the pager under it |
| `src/lib/fr-dates.ts` (+ `.test.ts`) | Relative and full French dates, in the routines' time zone |
| `src/lib/a-traiter.ts`, `a-traiter-reply.ts` (+ `.test.ts`), `src/app/api/agents/[id]/a-traiter/**`, `src/components/a-traiter/`, `src/app/(app)/a-traiter/` | « À traiter » (menu, badge): what needs the member, read on the instance (yelema-hermes AT1, `GET /v1/a-traiter`: the Greffier's feed, parked sends, blocked Kanban tasks) per expert, plus the agreements a turn asks live; grouped À valider / Questions / Pour information, due date first. Agreements and parked sends are answered as in the bell (`ApprovalRow`); « Répondre » / « Corriger » open its conversation with the answer in the field, and the item is closed (`POST /v1/a-traiter/:id`) only once the chat has sent it (`src/lib/a-traiter-reply.ts`, a note in the tab spent when the instance names the turn); a closing line the Greffier writes removes it too; nothing is kept outside the instance. Read every minute, at once after a turn or a routine, and when the tab shows again |
| `src/components/memory/MemoryGroups.tsx` | Enterprise memory deposits, one folding block per compartment |
| `src/components/home`, `src/components/experts`, `src/components/integrations` | Home, gallery, sheet, routines, connectors |
| `src/app/api/agents/[id]/computer/`, `src/components/experts/ComputerProvider.tsx`, `ExpertComputer.tsx` | "Son ordinateur": the instance's screen live beside the chat (noVNC, 60-second signed URL), and taking over mouse and keyboard |
| `src/app/api/agents/[id]/channels/**` | Messaging channels BFF (list + Teams address / write / disconnect, Telegram checks, WhatsApp pairing) |
| `src/lib/hermes-messaging.ts` | The agent's own messaging API, reached over `exec`; the only module that speaks it |
| `src/lib/telegram.ts` | Telegram Bot API calls made BEFORE anything is written into the agent (token check, owner lookup) |
| `src/lib/channels.ts` | Channel types + the featured list, shared by the BFF and the Messaging tab |
| `src/lib/channel-rules.ts` | What a channel write may carry: allowlist required and shaped per channel, allow-all / Teams port / Google HTTP callback never written |
| `src/lib/channel-checks.ts` + `teams.ts`, `slack.ts`, `discord.ts`, `google-chat.ts`, `telegram.ts` | Each provider's credential check, run before a write (French message, provider text to the log only) |
| `src/components/channels/**` | Canaux: channel list, Telegram flow, WhatsApp QR, Teams (Azure Bot + address from the back office), Slack (manifest), generic credentials form |
| `src/app/(app)/parametres/**`, `src/components/settings/**`, `src/app/(app)/integrations/**`, `src/components/MyInstance.tsx`, `src/components/useMyAgents.ts` | Paramètres (Personnel, then Entreprise: Membres and Instances for admins, and the back office's) and the Intégrations tabs (Connecteurs and Canaux for everyone, then E-mails, Modèles, MCP), and the signed-in user's own instance Connecteurs and Canaux act on |
| `src/app/(app)/experts/[agentId]/[[...onglet]]/`, `src/lib/expert-tabs.ts` | The expert workspace route and its URL grammar (instance, profile, tab) |
| `src/config/agents.ts` | `SHAPE_PRESETS`, `DEFAULT_AGENT`, the `AGENT_TYPES` catalog, `PORT_LABELS` (labels only), and `templateAppPorts` — the per-template openable app ports (the API no longer reports per-instance ports) |
| `src/config/branding.ts` | `appName` / `logoUrl` code constants (branding lives here, not in env) |
| `src/lib/types.ts` | App + upstream `/v1` types |
| `supabase/migrations/0001_init.sql` | Schema, RLS policies (dormant backstop), SECURITY DEFINER RPCs; grants tables to the service role only (clients have no direct DB access) |
| `supabase/migrations/0003_agent_backoffice_columns.sql` | Columns the back office fills on `agents`: `profiles`, `ready`, `apps_token_hash` |
| `docs/plans/experts-profils-vercel.md` | The current plan and the contract with the back office |
| `docs/plans/composio-suivi-appels.md` | Composio usage: the declaration route and the back office's reading routes |
| `docs/plans/app-unique-resolver.md` | One deployment for every client: the resolver and its contract with the back office |
| `src/lib/supabase/admin.ts` | Service-role client (server-only, bypasses RLS) — the DB egress |
| `scripts/setup.mjs` | One-command Supabase setup (`npm run setup`) |

## Commands

```bash
npm install
npm run setup       # configure Supabase end-to-end (idempotent; needs SUPABASE_ACCESS_TOKEN)
npm run dev         # http://localhost:3000
npm run build
npm run typecheck   # tsc --noEmit
npm test            # node --test on src/**/*.test.ts (no dependency; needs a Node that runs TypeScript)
```

Tests are few and cover pure modules only (a tested file imports nothing from `@/` nor
`server-only`); the gate before shipping is a clean `npm run typecheck`, `npm test`
and `npm run build`. Setup is "paste two keys + `npm run setup`" — no manual
dashboard steps.

## Custom agent image (out of scope here)

Nothing here builds or pushes an agent image. Yelema's agent image lives in its own repo,
**`Yelema-ai/yelema-hermes`**, with a `versions.json` registry the back office reads to pin each
instance. This app only relies on what that image provides: the `apps` tool server wired from
`~/.yelema/apps-mcp.json` (Connecteurs) and Hermes's API server on port 8642 with its key in
`~/.yelema/api-server-key` (Routines), and the screen streamed on port 6901 ("Son ordinateur",
image v1.1.0 and later). Chat by profile needs no custom image.

The root `Dockerfile` builds **this app** for the older per-client containers (see
`docs/plans/yelema-single-tenant.md`). Clients run on Vercel, deployed by the back office from a
git tag (`vercel.json` turns automatic deployments off): one project per client so far, moving to
one project for every client behind `*.app.yelema.ai` (`docs/plans/app-unique-resolver.md`). The
Dockerfile goes away once every client is on Vercel.

- [Build a custom image](https://www.agent37.com/docs/agents-api/custom-image) — the guide.

## House rules

- **The API is the final authority.** Shapes, disks, templates, budgets — the
  `/v1` API can reject anything your account's tier disallows, regardless of what
  `src/config` lists. Check the docs before assuming a capability exists.
- **Never expose `AGENT37_API_KEY` to the browser.** It stays server-side; all
  agent calls go through `src/app/api/**` → `src/lib/agent37.ts`.
- **A messaging channel is a door into the agent, so fill its allowlist.** Every channel
  takes an allowed-users field; empty means anyone who finds the bot reaches the agent,
  its files, and its connected accounts. `PUT …/channels/[channel]` refuses to switch a
  channel on with an empty one, and never sends `*_ALLOW_ALL_USERS`. The Telegram flow
  learns the owner from the first message sent to the bot rather than asking for a
  numeric id nobody knows. Ids: Telegram digits, Teams Entra object ids, Slack member ids
  (`U…`), Discord user ids, Google Chat e-mails.
- **Check a channel credential before writing it** (`src/lib/channel-checks.ts`: Telegram
  `getMe`, Microsoft Entra token, Slack `auth.test` + `apps.connections.open`, Discord
  `users/@me`, Google service-account token). The agent's messaging gateway refuses to
  start on a bad token, which takes every other channel on that agent down with it.
- **Teams listens on the port the back office opened** (`channels.teams.endpoint` in
  `/app/instance`, the default profile's address); the app shows it and never writes
  `TEAMS_PORT`/`TEAMS_HOST`. Google Chat receives over Pub/Sub only.
- **An id from the browser is checked before it goes into an Agent37 URL** (`urlId` in
  `src/lib/agent37.ts`): the key sent with the call is workspace-wide, so `../` in an id would aim
  it at another instance.
- **A member never reads Agent37's, the instance's or the database's own error text.** It is
  English and written for the operator. `handleError` (`src/lib/http.ts`) and `upstreamErrorMessage`
  log it and answer a French sentence written here; a new route does the same.
- **A file served from the drive cannot run script with the member's session.** Anything but a
  picture, a PDF, audio, video or plain text is answered with `Content-Security-Policy: sandbox`.
- **A request body from the browser is at most 4 MB** (`src/lib/upload-limit.ts`): the host refuses a
  larger request before any route sees it. A document (chat attachment, drive, company memory) up to 25 MB goes in
  parts of 3 MB that the back office puts back together (`src/lib/upload-parts.ts`, `src/app/api/uploads/`,
  `docs/plans/envois-en-morceaux.md`); pictures, logos and e-mail attachments stay at 4 MB.
- **A file path from the browser is checked before it reaches the instance** (`assertInDrive`). The attachments of a chat turn are such paths too.
  Server code that must read outside the drive (the routines key file) does so itself, never
  through a path the caller supplied.
- **A member never reaches the instance's own dashboard, terminal or files UI.** There is no
  settings tab and no route that mints a signed URL for an arbitrary port; running the instance is
  Yelema's job, from the back office. The one exception is "Son ordinateur", whose route signs
  the screen's port only.
- **The app sets no model key and no tool on an instance.** A key, an endpoint or a subscription
  for the experts' model is asked of the back office (`/api/v1/app/llm/*`), which alone writes on
  the instance: no `exec` and no files call here for it, and no list of providers. A key goes
  through the app once, on its way in, and never comes back: only its last four characters. The
  same holds for a tool server (MCP) the client plugs on its experts (`/api/v1/app/mcp/*`): its
  token goes in once and never comes back, and its tools are the client's own, which Yelema does
  not check.
- **The app cannot act on an instance.** No route starts, stops, restarts, updates, resizes or
  re-budgets one, and `src/lib/agent37.ts` no longer has those calls: the app holds Yelema's
  workspace-wide key, so any such route would let a signed-in user change an instance behind the
  back office's back.
- **The app never changes an instance's sleep or size.** The back office creates each member's
  instance (2 vCPU, auto-sleep after 30 idle minutes). A sleeping instance wakes on any request
  from the app, but hears no Telegram/WhatsApp message and runs no Hermes routine until then.
- **"Son ordinateur" hands out full control of the instance.** The signed URL for the screen lets
  its holder click and type on the member's machine and cannot be revoked: it is minted only for
  the instance's owner, for 60 seconds, and never logged.
- **Payments are intentionally excluded.** Add Stripe (or anything) yourself when
  you're ready to charge your own customers — the create route (`src/app/api/agents/route.ts`)
  has a commented `canCreateAgent()` seam marking where an entitlement gate would go.
- **Branding lives in `src/config/branding.ts`** (`appName` / `logoUrl` constants),
  not in env. The old `NEXT_PUBLIC_APP_NAME` / `NEXT_PUBLIC_LOGO_URL` vars are gone;
  keep it code-side.
- Keep changes small and focused; don't add unrequested features or touch
  unrelated code.
