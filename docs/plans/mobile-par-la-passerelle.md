# Contrat : l'app mobile lit son instance par le site

> Étape 7 du plan « back-office hors du chemin de l'utilisateur » (accord du responsable produit).
> Pendant côté mobile : branche `perf/donnees-par-la-passerelle` de `yelema-app-voix-mobile`.
> **STATUT : codé le 2026-11-05 sur `perf/ouverture-instantanee`, non poussé, non déployé.**

## 1. Ce qui change

Le téléphone lit la liste de ses livrables, leurs fichiers et le fil d'événements de son instance sur
l'app web du client (`https://<client>.app.yelema.ai`), qui relaie la passerelle d'exécution (arbre du
disque gardé là-bas, renouvelé par les fins de tour). Le back-office n'est plus sur ce chemin, sauf
pour les images d'aperçu, qu'il est seul à rendre (Gotenberg + `pdftoppm`).

## 2. Authentification : le jeton du back-office, sans cookie

- En-têtes : `Authorization: Bearer <jeton d'accès de l'app>` + `X-Workspace-Id: <espace>`.
- **Seulement** en `GET`/`HEAD` sur `/api/agents/<id>/deliverables`, `files/tree`, `files/content`,
  `files/thumb`, `events`, et pour le chat `chat/sessions`, `chat/sessions/<id>`, `chat/by-profile`,
  `chat/responses/<id>/stream` ; en `POST` seulement sur `chat/files` (pièce jointe vers « Pièces jointes »), `chat/open` (billet du flux direct, § 6), `chat/responses`, `chat/responses/<id>/cancel`,
  `approval` et `steer` (`src/lib/bearer-access.ts`). Le téléphone lit et écrit ainsi les MÊMES
  conversations que le web (gardées sur l'instance). Une conversation : `PATCH` (renommer) et
  `DELETE` sur `chat/sessions/<id>`, jamais la liste ni le partage. Envois en attente d'accord :
  `GET chat/pending-approvals` et `POST chat/pending-approvals/<id 16 hex>`. Routines : `GET routines`
  et `PATCH routines/<id>` pour l'allumer ou l'éteindre seulement (`{ expert, enabled }`) ; le proxy
  marque la requête (`x-yelema-bearer`) et la route refuse toute autre modification en `403`.
  Pour les salons : `GET /api/buzz` (adresse du relais, annuaire, salons) et `POST` sur
  `/api/buzz/devices` (la clé publique du téléphone, la privée ne quitte pas le téléphone),
  `/api/buzz/salons` (ouvrir un salon) et `/api/buzz/sent` (prévenir qu'on a écrit, jamais le texte).
  Les messages vont du téléphone au relais, signés par sa clé, comme le navigateur ; ni renommage,
  ni suppression de salon, ni invités depuis le téléphone. Ailleurs, ou avec un cookie
  de session présent, l'en-tête est ignoré : le cookie garde la main.
- Le proxy (`src/lib/supabase/middleware.ts`) vérifie le jeton contre le JWKS du projet Supabase
  (signature ES256, émetteur, audience, échéance) : expiré, falsifié ou JWKS injoignable ⇒ `401`.
  `X-Workspace-Id` différent du client de l'adresse ⇒ `404`, avant toute vérification.
- Le jeton devient alors la session de **cette seule requête** (jamais renouvelée ni posée en cookie)
  et descend le chemin du cookie : `requireAgentAccess` (le back-office dit l'instance de ce membre,
  l'identifiant demandé doit être le sien, sinon `404`), siège d'équipe ou d'entreprise compris. Un
  jeton ne lit donc que l'instance de son membre, exactement comme le cookie.
- Pas de CORS : seul le téléphone (natif) s'en sert ; l'aperçu web de l'app reste sur le back-office.

## 3. Routes

| Route | Réponse |
|---|---|
| `GET /api/agents/<id>/deliverables` | `{ items: Deliverable[] }`, **même forme et mêmes règles** que `GET /api/v1/app/deliverables` du back-office (mêmes `id`, `expertId`, `folder`, tri, filtres), sans `pages`. `503` si l'arbre est incomplet (un dossier non listé lirait comme des livrables disparus). `404` hors connexion par le back-office ou sans clé de lien. |
| `GET /api/agents/<id>/files/signed?p=&e=&s=` | Le fichier d'un lien signé, **sans session** : HMAC (clé dérivée d'`AGENT37_API_KEY`) sur client + instance + chemin + échéance, 15 min, chemin sous `Livrables/<Expert>/` sans segment caché ni `_…`. En-têtes comme le back-office (`inline`, `nosniff`, CSP `sandbox`). |
| `GET /api/agents/<id>/files/tree`, `files/content`, `files/thumb`, `events` | Inchangées, ouvertes au jeton (§ 2). |

Règles de forme reprises du back-office : `src/lib/deliverables-shape.ts` (miroir pur de
`modules/app-api/deliverables.ts`, mêmes cas de test).

## 4. Côté mobile (replis)

- L'adresse du site et l'instance viennent de `/me` (`workspace.host`, `instance.id`).
- Liste : le site ; à la première lecture le back-office est lu en même temps et répond seul si le
  site n'a pas encore répondu (jamais plus lent qu'avant). Route absente (`404`, site plus ancien) :
  back-office, site redemandé après 10 min. Refus ou panne : back-office.
- Aperçus : pris de la dernière liste du back-office par livrable et version, relue seulement pour un
  aperçu pas encore connu (10 min, 2 min pour une seule page, 1 min pour un fichier absent de sa réponse).
- Fil d'événements au premier plan hors appel : `files.changed`, `instance.changed`, `job.done`
  (`deliverables`) relisent la liste après 4 s de calme (15 s au plus), puis 12 s plus tard. Tant
  qu'il vit, plus de relecture minutée. `404`/`401` : arrêté jusqu'au prochain retour au premier plan.

## 5. Ce que le back-office peut cesser de servir (une fois site et mobile déployés)

- `GET /api/v1/app/deliverables/file` (les liens viennent du site) — à garder tant que des
  téléphones plus anciens sont en service.
- Les relectures de `GET /api/v1/app/deliverables` à chaque retour au premier plan / push : elle n'est
  plus lue que pour les aperçus (première ouverture, nouveau livrable, toutes les 10 min au plus).
- Il garde `GET /api/v1/app/deliverables/page` et le rendu des aperçus, jusqu'à ce que le site sache
  les rendre.

## 6. Un tour ouvert directement sur la passerelle d'exécution (lot M3)

Le web ouvre le flux d'un tour sur la passerelle d'exécution elle-même (`src/lib/direct-stream.ts`), sans
fonction Vercel au milieu, donc sans la coupure des 800 s. Le téléphone fait pareil, avec son jeton.

### 6.1 Obtenir le billet : `POST /api/agents/<instance>/chat/open`

- En-têtes : `Authorization: Bearer <jeton d'accès de l'app>`, `X-Workspace-Id: <espace>`,
  `Content-Type: application/json`. Mêmes contrôles que les autres routes du chat (§ 2) : jeton vérifié
  par le proxy, puis `requireAgentAccess` (l'instance du membre, sinon `404`/`409 instance_moved`).
- Corps : `{ "profile": "<expert>" | null, "session_id": "<conversation>" | null, "wake": true | false }`.
  - `profile` : `null`, `""` ou `"default"` = profil par défaut ; un expert non installé ⇒ `404 profile_not_found`.
  - `session_id` : `^[A-Za-z0-9_-]{1,128}$`, ou `null` pour une nouvelle conversation ; sinon `400`.
  - `wake: true` réveille l'expert (au plus 3 s d'attente, sans effet sur la réponse). Le web le demande
    à l'ouverture d'une conversation, une fois par 5 min et par (instance, expert).
- Réponse `200` (`Cache-Control: no-store`) :
  `{ "direct": { "url": "https://…", "ticket": "yst1.…", "session": "<jeton>", "expiresAt": <ms epoch> } }`
  ou `{ "direct": null }` (passerelle non configurée sur ce site, ou pas de session) ⇒ repli (§ 6.4).
  - `ticket` : `yst1.<claims base64url>.<HMAC-SHA256 base64url>`, claims `{ sub, iid, pro, sid, iat, exp, tip? }` :
    membre, instance, expert, conversation (`null` = nouvelle) ; **240 s** de vie (la passerelle en refuse
    plus de 300). `tip` : l'adresse tailnet de l'appareil, seulement chez un client sensible.
  - `session` : le jeton d'accès du membre (pour le téléphone, celui qu'il vient d'envoyer).
  - Le web n'accepte le billet que si `url` commence par `https://` et `expiresAt` est dans le futur ;
    il le garde par (instance, expert, conversation) jusqu'à `expiresAt − 30 s`, puis en redemande un.
- Erreurs : `401` (jeton expiré ou faux), `404` (`X-Workspace-Id` d'un autre client, instance d'un autre
  membre, expert inconnu), `409 instance_moved`, `400`. Délai du web : 8 s, puis repli.

### 6.2 Envoyer un tour : `POST {url}/v1/instances/{instance}/responses`

- En-têtes : `Authorization: Bearer <ticket>`, `X-Yelema-Session: <session>`,
  `Content-Type: application/json`, `Accept: text/event-stream`. Pas d'`Origin` nécessaire (le CORS ne
  sert qu'au navigateur).
- Corps (≤ 64 Kio, texte ≤ 32 000 caractères), **le même** que pour `POST /api/agents/<id>/chat/responses` :

  ```json
  {
    "input": "<texte>",                  // tour sans texte, fichiers seuls : "Voici des fichiers en pièce jointe. Prenez-en connaissance."
    "profile": "<expert>",               // omis = "default" ; doit égaler `pro` du billet
    "session_id": "<conversation>",      // omis = nouvelle ; doit égaler `sid` du billet
    "model": "<id listé par l'instance>",
    "provider": "<fournisseur du modèle>",
    "reasoning_effort": "none|minimal|low|medium|high|xhigh",
    "files": ["<chemin sur l'instance>"],
    "client_message_id": "m-<uuid>",     // [A-Za-z0-9_-]{8,64} ; le même au renvoi ⇒ la passerelle rejoint le tour, n'en lance pas un second
    "metadata": { "yelema_stream": true } // le texte mot à mot, remplacé par la réponse finale à `response.completed`
  }
  ```
  Les champs vides sont omis. `profile`/`session_id` différents du billet ⇒ `403 ticket_scope`.
- Réponse : le flux SSE du tour, même format que la route du site. `409` avec
  `{ "error": { "code": "session_busy", "response_id": "<rid>" } }` : un autre tour tourne sur la
  conversation ⇒ le rejoindre (§ 6.3) au lieu de renvoyer.

### 6.3 Rejoindre un tour en cours : `GET {url}/v1/instances/{instance}/responses/{rid}/stream`

- En-têtes : `Authorization: Bearer <ticket de cette conversation>`, `X-Yelema-Session: <session>`,
  `Accept: text/event-stream`. Pas de corps. Le billet est celui de (instance, expert, conversation) ;
  après une nouvelle conversation, en demander un avec son `session_id` une fois connu.

### 6.4 Ce que la passerelle accepte d'un billet, et les replis

- **Seulement** ces deux appels (`turn`, `reattach` dans `apps/runtime-gateway/src/streamTicket.ts`) ;
  tout autre chemin ⇒ `403 ticket_scope`. Contrôles : signature et échéance (`401 ticket_invalid`),
  instance du chemin = `iid` (`403`), session valide et `sub` = membre du billet (`401 session_invalid`),
  membre du siège (`403 not_member`) ; chez un client sensible, passage par le vhost tailnet depuis
  l'appareil `tip` (`403 tailnet_required` / `tailnet_identity`) — un téléphone hors tailnet y est refusé
  et se replie.
- Replis, comme le web (`direct-stream.ts`) — la même requête (même corps, même `client_message_id`) part
  sur la route du site, avec le jeton et `X-Workspace-Id` :
  - pas de billet (`direct: null`, `/chat/open` en erreur ou au-delà de 8 s, billet expiré) ⇒
    `POST /api/agents/<id>/chat/responses` ou `GET /api/agents/<id>/chat/responses/<rid>/stream` ;
  - passerelle `401`/`403` ⇒ billet oublié, corps annulé, route du site ; nouveau billet la fois suivante ;
  - passerelle injoignable (erreur réseau, hors annulation) ⇒ route du site, et la route du site seule
    pendant 10 min ;
  - toute autre réponse de la passerelle (`409`, `5xx`…) est la réponse du tour, traitée comme celle du site.
- Le billet ne s'élargit pas : un par (membre, instance, expert, conversation), 4 min.

