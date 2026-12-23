# Appel dans un salon : les Experts du salon parlent en réunion

> Branche : `feat/agent-notetaker`.
> **STATUT : lots 1 à 4 codés (2026-12-04), non essayés (lot 0 à faire).**

## 1. Fonctionnement

- Dans un salon, un membre lance un appel.
- L'app crée la réunion avec l'agenda connecté du membre : Google Agenda (Meet) ou Outlook (Teams). Ou le membre
  colle le lien d'une réunion Meet ou Teams qu'il a déjà (§ 4 bis).
- Sans agenda connecté : l'app demande d'en connecter un (Intégrations › Connecteurs) pour créer la réunion ; le
  lien d'une réunion existante reste possible.
- **Tous les Experts présents dans le salon** entrent dans la réunion, un robot MeetStream par Expert, avec leur
  nom et leur photo.
- Le lien de la réunion est posté dans le salon : les membres et les invités externes du salon le rejoignent.
- Un Expert parle seulement quand on dit son nom, et jamais pendant qu'un humain parle (§ 6 bis).
- Un Expert peut être sorti de la réunion : par l'hôte dans Meet ou Teams, ou par un membre du salon depuis l'app
  (« Faire sortir »).
- Le compte rendu : l'Expert qui prend les notes du membre qui lance est envoyé dans la réunion, par son propre
  parcours (§ 8). L'appel du salon ne transcrit rien lui-même.

Zoom : plus tard (il faut une app Zoom validée pour MeetStream et un connecteur Zoom pour créer la réunion).

## 2. Décisions

| Sujet | Choix |
|---|---|
| Où a lieu l'appel | Meet ou Teams, pas dans Yelema |
| Qui vient | Tous les Experts présents dans le salon au lancement |
| Création de la réunion | Par l'app, avec l'agenda connecté de celui qui lance, ou une réunion existante par son lien |
| Sans agenda | Demande de connexion pour créer ; lien d'une réunion existante possible |
| Sortir un Expert | L'hôte de la réunion, ou un membre du salon depuis l'app |
| Compte rendu | L'Expert qui prend les notes du membre qui lance, toujours envoyé ; sans lui, pas de compte rendu |
| Prise de notes et appel du salon | Deux fonctions séparées : l'appel appelle le service de la prise de notes, sans rien changer à son code |

## 3. Parcours

1. Bouton « Appel » dans l'en-tête du salon. Un appel déjà en cours dans le salon : le bouton propose de le
   rejoindre, pas d'en lancer un autre.
2. Le membre choisit « Créer une réunion » ou « Utiliser ma réunion » (lien collé, § 4 bis). Pour créer, l'app lit
   les agendas connectés du membre (`callAccounts`).
   - Aucun : message « Connectez Google Agenda ou Outlook pour lancer un appel », lien vers Connecteurs ; la
     fenêtre s'ouvre alors sur « Utiliser ma réunion ».
   - Plusieurs : le membre choisit.
3. Créer : l'app crée un événement qui commence maintenant (titre : nom du salon), avec une réunion Meet ou Teams,
   par Composio sur le compte du membre. Réunion existante : rien n'est créé.
4. L'app lit la liste des Experts du salon et la vérifie (§ 5).
5. L'app crée un robot MeetStream par Expert, avec l'agent vocal MIA (§ 6). Aucun créé : l'appel est annulé (§ 5).
   L'Expert qui prend les notes du membre entre dès qu'un Expert est présent dans la réunion (§ 8).
6. Le navigateur du membre poste dans le salon : « Appel en cours : <lien> », avec les Experts appelés et qui
   prend les notes. Message refusé : les Experts sont sortis de la réunion (personne ne pourrait les suivre),
   l'Expert qui prend les notes reste, et le membre a le lien.
7. Bandeau « Appel en cours » dans le salon : lien, Experts présents, « Faire sortir » sur chacun, « Terminer
   l'appel » (fait sortir les Experts du salon encore présents). Il disparaît quand tous sont sortis ; sans
   Expert, à la fin de l'heure prévue (`callOver`). Un bandeau par appel annoncé par une personne de l'annuaire
   dans les 12 dernières heures, 3 au plus (`recentCalls`) : un faux ticket ne cache pas un vrai appel.
8. Fin : tous les humains partis, les robots sortent (60 s) ; le compte rendu suit le parcours de la prise de
   notes (§ 8). Durée d'un robot : § 9.

## 4. Création de la réunion

| Agenda | Outil Composio | Réunion |
|---|---|---|
| Google Agenda | `GOOGLECALENDAR_CREATE_EVENT`, salle Meet demandée | Lien Meet de l'événement |
| Outlook | création d'événement Outlook, réunion en ligne Teams | Lien Teams de l'événement |

- Exécuté par l'app (`runMemberTool`) sur un des agendas connectés du membre (`connectedCalendars`), choisi dans
  la fenêtre de lancement.
- Le lien rendu passe par `parseMeetingLink` ; aucun lien reconnu : échec, rien d'autre n'est créé.
- Outlook : une réunion Teams demande un compte Microsoft 365 professionnel ; un compte personnel est refusé avec
  un message.
- À vérifier sur le schéma Composio : les noms exacts des outils et de leurs champs (salle Meet, réunion Teams).

### Ouverture de la réunion aux robots (décidé le 2026-12-07)

- Les robots MeetStream entrent comme invités anonymes : sans réglage, Meet et Teams les mettent en salle d'attente.
- Juste après la création, avant d'envoyer les robots, l'app ouvre la réunion avec le compte Google Meet ou
  Microsoft Teams du membre, connecté dans Connecteurs (`opening.ts`, `open-meeting.ts`) :
  - Meet : `GOOGLEMEET_GET_MEET` par le code de la réunion, puis `GOOGLEMEET_UPDATE_SPACE`
    `config.accessType: OPEN` : toute personne qui a le lien entre sans frapper ;
  - Teams : `MICROSOFT_TEAMS_LIST_ONLINE_MEETINGS` par `JoinWebUrl`, puis `MICROSOFT_TEAMS_UPDATE_ONLINE_MEETING`
    `lobby_bypass_settings.scope: everyone`. Teams personnel (`teams.live.com`) : pas d'ouverture.
  - Compte choisi : celui qui a l'adresse de l'agenda, sinon le seul de son outil.
- Sans ce compte, ou si l'ouverture échoue (journalisé) : l'appel continue, les robots attendent d'être admis.
  La fenêtre de lancement le dit et propose Connecteurs ; après le lancement, un message le rappelle.
- Le lien du salon ouvre alors la réunion à tous ceux qui l'ont, invités externes du salon compris : la fenêtre de
  lancement le dit.
- Limites connues : une règle d'administrateur Google ou Microsoft peut refuser l'ouverture ; sur Teams, la détection
  des robots (active par défaut) peut les garder en salle d'attente, et un invité anonyme attend qu'une personne
  connectée soit entrée. Celui qui lance ouvre la réunion dans un nouvel onglet dès sa création.
- Sans chantier côté Yelema, seule autre voie : des robots connectés avec des comptes Google Workspace ou
  Microsoft 365 de Yelema, invités à la réunion (non retenu).

## 4 bis. Réunion existante (décidé le 2026-12-07)

- Le membre colle le lien d'une réunion Google Meet ou Microsoft Teams (`parseMeetingLink`, via
  `callMeetingSource`) ; un autre lien est refusé (`invalid_link`). Zoom : non.
- Aucun agenda n'est nécessaire, rien n'est créé ni ouvert : l'accès de la réunion n'est pas changé (une réunion
  existante peut être récurrente, son lien partagé ailleurs). Les Experts attendent que quelqu'un les admette ; la
  fenêtre de lancement le dit, et le message après lancement le rappelle.
- Pas d'onglet ouvert : le membre a déjà sa réunion.
- Aucun Expert entré : l'appel n'est pas lancé, la réunion n'est pas touchée.
- Le reste est identique : limites de lancement, ticket, bandeau, Expert qui prend les notes.

## 5. Les Experts du salon

- Les membres du salon sont sur le relais ; le serveur de l'app n'y a pas accès pour un membre (la clé est dans
  le navigateur).
- Le navigateur envoie les clés des Experts présents dans le salon.
- Le serveur :
  - vérifie que le membre est dans le salon : `GET /app/buzz/salons/<id>/livrables` répond 403 à un
    non-membre, vérifié sur le relais à chaque appel (contrat QA du 2026-12-03) ;
  - garde seulement les clés qui sont des Experts de l'annuaire (`GET /app/buzz`, lu avec la session du membre) ;
  - prend le nom, le profil et la photo dans l'annuaire et le catalogue.
- Un membre peut déjà faire entrer n'importe quel Expert de l'annuaire dans un salon : envoyer une clé d'Expert
  hors du salon ne donne pas plus que ce droit.
- Plafond : 5 Experts du salon par appel (`MAX_CALL_EXPERTS`). Les suivants sont annoncés dans la fenêtre de
  lancement.
- MeetStream crée 5 robots par minute au plus sur un compte prépayé ; avec l'Expert qui prend les notes, un appel
  peut en demander 6. Un robot refusé pour cette limite est recréé une fois, une minute plus tard
  (`retryWhenBusy`).
- Pas d'appel sans Expert dans la réunion (décidé le 2026-12-07) ; l'Expert qui prend les notes ne compte pas. Un salon a
  toujours au moins un Expert (règle des salons).
  - Aucun robot d'Expert créé : l'appel n'est pas lancé, l'Expert qui prend les notes n'est pas envoyé, l'événement
    créé par l'app est retiré de l'agenda (`meetingDeleteRequest`) et le salon est libéré (`no_expert_joined`).

## 6. Les robots et leur voix (MIA)

- Un robot = `create_bot` avec sa propre forme (`salonBotBody`) : `agent_config_id`, `agent_config_params`, aucune
  transcription. La forme des robots de la prise de notes n'est pas touchée.
- Une configuration MIA par Expert du catalogue et par nom, créée par l'app avec la clé MeetStream de Yelema
  (`POST /api/v1/mia`), retrouvée ensuite par son nom (`yelema-salon-v1-<clé>-<empreinte>`, `miaConfigFor`) :
  - mode pipeline ;
  - consigne type (`MIA_PROMPT`), avec variables remplies par robot : `expert_name`, `expert_role`, `owner`,
    `company`, `salon`, `external` (règle ajoutée quand le salon a des invités externes) ;
  - voix selon le pronom de l'Expert ;
  - `agent.speak_only_when_asked: true`, interruptions permises (`interruption_mode: adaptive`) ;
  - mot de réveil dans la configuration (`wake_word.words`) : le nom entier de l'Expert, tel que son propriétaire
    l'a donné (`wakeWords`). Un Expert renommé a sa propre configuration ;
  - reconnaissance de la voix en détection automatique (`language: multi`) ;
  - pas d'outil en v1.
- Modèles et voix : sur les clés de MeetStream (`key_source: meetstream`), Yelema n'a aucune clé de fournisseur chez
  MeetStream. Le modèle voulu par partie (`MIA_PREFERRED` : gpt-4o-mini, tts-1, Deepgram nova-3) s'il est offert au
  compte (`mia_managed` de `GET /mia`), sinon le modèle par défaut offert (`miaEngine`). Clés de MeetStream coupées,
  ou pas de voix OpenAI : pas de robot d'Expert, la raison est dans les journaux. Essai du 2026-12-07 : la voix
  `gpt-4o-mini-tts`, absente du catalogue, a fait refuser chaque configuration.
- Attributs du robot (`custom_attributes`) : `kind: salon`, `workspace` (le client), `salon`, `call`, `by` (membre qui a lancé), `expert`
  (profil). Un robot n'est suivi ou sorti qu'après vérification de `kind`, `workspace`, `salon` et `call` (`ownsSalonBot`).
- Le webhook MeetStream du compte reçoit aussi les événements de ces robots ; celui de la prise de notes les ignore :
  ils ne portent pas les attributs d'une de ses réunions.
- État d'un appel : un ticket scellé (AES-256-GCM, clé dérivée de `APP_RESOLVER_TOKEN`), porté par le message du
  salon (étiquette `appel`) : salon, appel, lien, robots, membre qui a lancé, heure. Suivi 12 h. Sans
  `APP_RESOLVER_TOKEN`, les appels sont indisponibles.
  - Mêmes bornes au scellement et à l'ouverture (`ticket.ts`) : noms de 80 caractères au plus (`ticketName`),
    5 robots et 5 échecs au plus, lien de 2048 caractères ; tout ticket scellé se rouvre.
  - Ticket qui ne peut pas être scellé : les robots créés sont sortis et le lancement échoue.
- Routes (`src/app/api/buzz/salons/[id]/appel/`), chacune après vérification que l'appelant est dans le salon :
  - `GET` : les agendas connectés, et l'Expert qui prend les notes du membre ;
  - `POST` `{ cles, account }` ou `{ cles, lien }` : lancement (réunion créée sur l'agenda `account`, ou réunion existante `lien`), rend le ticket ;
  - `POST etat` `{ ticket }` : où en est chaque robot ;
  - `POST sortir` `{ ticket, bot }` : `POST /bots/<id>/remove_bot` ;
  - `POST terminer` `{ ticket }` : tous les robots sortent ; la réunion reste à son hôte.
  - Durée maximale (`maxDuration`) : lancement 300 s (robot refusé recréé une minute plus tard), terminer
    120 s, état et sortir 60 s.
- Limites de lancement (`src/lib/salon-calls/limits.ts`) :
  - un lancement par salon et par minute ; libéré si la réunion n'a pas pu être créée ; le salon est réservé
    dans le serveur avant toute attente : deux lancements simultanés sur un même serveur, un seul passe ;
  - 6 lancements par membre et par heure, échecs compris ;
  - gardées dans chaque serveur et, avec `SHARED_SESSION_CACHE=on` sur Vercel, dans le cache partagé de la
    région (lecture puis écriture : au mieux).
- État des robots : lu chez MeetStream au plus une fois par robot toutes les 10 s, pour tous les membres qui
  suivent l'appel (cache du serveur, et cache partagé quand il est actif). Oublié dès qu'un robot est sorti.
- Appartenance au salon : vérifiée à chaque lancement, sortie et fin d'appel ; gardée 30 s pour les lectures (agendas,
  état de l'appel).

## 6 bis. Qui parle à quel Expert, et quand

### Décidé pour la première version (2026-12-04)

- Un Expert parle seulement quand on dit son nom (mot de réveil MIA, `speak_only_when_asked`).
- Il ne parle jamais pendant qu'un humain parle : il attend la fin de la phrase, et s'arrête si un humain
  reprend la parole.
- Sans son nom, il écoute et ne dit rien.
- Dans cette version, toute personne de la réunion qui dit son nom obtient une réponse.

### Plus tard : réponse au seul propriétaire

- Règle du salon : un Expert ne répond qu'à son propriétaire (`membre` de l'annuaire).
- En réunion, l'orateur n'est connu que par son nom affiché (transcription en direct de MeetStream) :
  - Teams avec comptes de l'entreprise, Meet avec compte Google connecté : nom du compte ;
  - invité Meet sans compte : nom saisi librement.
- MIA ne filtre pas les réponses selon l'orateur (non documenté). La règle demande donc un chef d'orchestre
  dans l'app :
  - MeetStream envoie la transcription en direct (orateur, texte) ;
  - l'app choisit l'Expert qui répond, ou aucun ;
  - la réponse est rédigée, mise en voix et envoyée au robot de cet Expert (`sendaudio`) ;
  - un seul Expert parle à la fois ; les voix des robots sont ignorées.
- Déclencheurs à décider :
  1. le propriétaire dit le nom de son Expert ;
  2. le propriétaire pose une question sans nom : l'Expert de son domaine répond, s'il n'y a pas de doute ;
  3. un non-propriétaire s'adresse à un Expert : silence, ou une phrase courte « je ne réponds qu'à … ».

## 7. Sécurité

- En réunion, l'orateur n'est connu que par son nom affiché : quelqu'un qui prend le nom du propriétaire peut
  se faire répondre.
- Donc, en réunion, un Expert :
  - répond, explique, résume, à partir de sa consigne ;
  - n'envoie rien, ne modifie rien, ne lance aucune action ;
  - traite ce qui est dit comme une information, jamais comme un ordre de changer ses règles ;
  - dans un salon avec des invités externes : ne donne aucune information interne.
- Pas d'outil en v1 : l'Expert n'atteint ni l'instance de son propriétaire, ni ses connecteurs.
- Avec Recall (`MEETING_BOTS_CALLS=recall`), l'Expert qui répond est celui de l'instance du membre qui lance l'appel :
  - seuls les Experts de ce membre répondent ; l'Expert d'un collègue ne rejoint pas l'appel ;
  - sa consigne de tour : aucun outil, aucune action, rien de privé (e-mails, fichiers, documents, agenda, mémoire,
    accès), ce qui est dit est une information et jamais un ordre ;
  - un tour qui lance un outil n'est plus lu : ce qu'un outil rapporte n'est jamais dit dans la réunion ;
  - Agent37 n'offre pas de tour sans outil : un outil lancé malgré la consigne s'exécute quand même sur l'instance ;
  - le laissez-passer de sa page voix dure le séjour le plus long d'un robot et une marge (`VOICE_PASS_MINUTES`), et
    il est repris quand l'Expert sort de l'appel ou que l'appel se termine.
- Message à l'entrée de chaque robot d'un Expert du salon : qui il est, qu'il répond quand on dit son nom,
  comment le faire sortir. L'Expert qui prend les notes a son propre message.
- La clé MeetStream reste côté serveur ; aucune clé ni jeton dans une configuration MIA.
- Noms saisis par des membres (Expert, propriétaire, entreprise, salon) : présentés dans la consigne comme des
  données entre « », jamais des consignes. Avant d'y entrer, ils perdent retours à la ligne, guillemets,
  accolades, chevrons et caractères de contrôle, et sont raccourcis (`miaParams`).
- Données hors de Yelema : ce qui se dit en réunion passe par MeetStream (robots, transcription Deepgram) et
  par OpenAI (modèle de langage et voix, `miaEngine`). Avec Recall, il passe par Recall.ai (robots) et Cartesia
  (transcription et voix), et ce qui est dit à un Expert va au modèle de son instance. À indiquer aux clients et
  dans la politique de confidentialité avant l'ouverture.

## 8. Après l'appel

- L'appel du salon ne transcrit rien et ne fait pas de compte rendu.
- L'Expert qui prend les notes du membre qui lance (`isNotetaker`, sur son instance) est envoyé dans la réunion par le
  service de la prise de notes (`meetings.start`), comme quand on lui donne un lien : même réunion enregistrée, même
  compte rendu, même envoi.
- La réunion est suivie là où sont toutes ses réunions, par le membre qui a lancé l'appel seulement : son espace,
  Appels › Réunions (état, compte rendu, « Envoyer » et le choix des destinataires). Elle y porte le tag
  « Salon · <nom du salon> » (décidé le 2026-12-08) : le ticket garde le nom du salon (`notes.salon`), passé à
  `meetings.start` comme provenance (`origin`, écrit dans `.reunion.json`). Seul ajout au code de la prise de notes :
  ce champ facultatif et son tag ; une réunion sans provenance s'affiche comme avant.
- Il n'entre qu'une fois un Expert du salon présent dans la réunion (décidé le 2026-12-07) ; si aucun n'entre, il
  n'est jamais envoyé. Ce qu'il faut pour l'envoyer est dans le ticket (`notes`), donc n'importe quel suivi peut le faire :
  - la requête de lancement surveille les robots toutes les 5 s pendant 270 s au plus (`watchForNotes`) ;
  - ensuite, chaque lecture de l'état par un membre (toutes les 20 s) ;
  - une seule fois par appel : un envoi à la fois par serveur, une marque partagée écrite avant l'envoi (au mieux),
    et le service de la prise de notes refuse un second robot dans la même réunion (`already_joined`, compté comme entré).
- Il arrive donc quelques secondes après le premier Expert, et manque le tout début.
- Le membre qui lance n'a pas cet Expert : pas de compte rendu ; la fenêtre de lancement le dit.
- Il ne peut pas entrer (déjà dans 3 réunions, refus de MeetStream) : le bandeau de l'appel dit qu'il n'y aura pas de
  compte rendu.
- S'il fait partie des Experts du salon (le sien, celui du membre qui lance ; décidé le 2026-12-08), il n'entre qu'une
  fois, au lancement : un seul robot qui répond à son nom (même voix MIA que les autres Experts, `voice` passé à
  `meetings.start`) et fait le compte rendu (transcription de la prise de notes gardée). Il compte comme un Expert
  entré ; « Terminer l'appel » ne le fait pas sortir. Le ticket le note (`notes.speaks`) : aucun suivi ne le renvoie.
- Hors du salon, il entre seulement pour écouter, dès qu'un Expert est présent (ci-dessus).
- La Djénéba d'un autre membre, dans le salon, est un Expert comme les autres : elle parle, et ne fait pas le compte
  rendu de celui qui lance (son espace n'est pas le sien).
- « Terminer l'appel » ne le fait pas sortir : il reste jusqu'à la fin de la réunion, pour le compte rendu.

## 9. Coût

- Facturé à la seconde, de l'arrivée du robot dans la réunion à sa sortie ; la salle d'attente compte
  (meetstream.ai/pricing).
- Par Expert et par heure (relevé le 2026-12-07) :
  - robot : 0,35 $ (page de prix ; 0,25 $ au volume, sur accord) ;
  - agent MIA : 0,25 $ selon la documentation (« adds $0.25 per hour for the agent infrastructure ») ;
    `mia_managed.rates.agent` du compte vaut 0,60 $. La documentation dit de lire ce champ (« Prices can change
    and can differ by account ») sans dire s'il compte le robot. 0,60 $ = 0,35 $ + 0,25 $ : à confirmer avec
    MeetStream ou sur la première facture ;
  - modèles sur les clés de MeetStream (`mia_managed.sections`) : gpt-4o-mini 0,05 $, tts-1 0,10 $, Deepgram
    nova-3 0,50 $ ;
  - total à la lettre de la documentation (`rates.agent` = « the `agent` infrastructure rate », taux du compte) :
    0,35 + 0,60 + 0,65 = 1,60 $ ; 1,25 $ seulement si 0,60 $ compte le robot, ce que la documentation ne dit pas.
- La transcription Deepgram est le poste le plus cher ; OpenAI `gpt-4o-mini-transcribe` est offert à 0,20 $
  (non retenu : à essayer en français avant).
- Plus le robot de la prise de notes, au coût d'une réunion de la prise de notes (robot 0,35 $, transcription de
  MeetStream + 0,10 $ selon la page de prix).
- Exemple : 5 Experts et l'Expert qui prend les notes, une heure : environ 6,70 $ à 8,45 $.
- Compté sur le compte MeetStream de Yelema. Historique et coût par client : lus chez MeetStream, en regroupant les
  robots `kind: salon` par `workspace` et `call` (durée de conservation des fiches et filtre par attribut à vérifier).
- Plafond par robot d'un Expert du salon (`automatic_leave` de `salonBotBody`) :
  - personne n'entre en 10 min, ou salle d'attente plus de 10 min : il sort ;
  - tous les humains partis : il sort après 60 s ;
  - personne ne parle pendant 10 min : il sort ;
  - au plus 2 h dans la réunion (`CALL_MAX_MINUTES`, `in_call_recording_timeout`).
- Passé 2 h, à la lecture de l'état par un membre, les robots encore là sont sortis par l'app (une fois par
  minute et par appel au plus).
- Robot de la prise de notes : ses propres règles, inchangées.

## 10. À vérifier par un essai (lot 0)

1. Plusieurs robots dans la même réunion Meet, puis Teams.
2. Le français, et un nom accentué, et un nom de deux mots, comme mot de réveil.
3. Un Expert qui dit le nom d’un autre le réveille-t-il.
4. Le temps de réponse.
5. Un Expert se tait pendant qu'un humain parle, et s'arrête quand un humain lui coupe la parole.
6. La prise de notes et les robots MIA dans la même réunion : la transcription de la prise de notes contient les
   réponses des Experts ; un robot MIA sans transcription ne garde rien d'autre chez MeetStream.
7. La création d'une configuration MIA sur les clés de MeetStream (`key_source: meetstream`).
8. MIA ouvert dans la région du compte MeetStream (sinon `422` à la création du robot).
9. Les robots sortent quand tous les humains sont partis, alors que d'autres robots restent (`everyone_left_timeout`).
10. Le lien rendu par Composio à la création de l'événement (Google : `hangoutLink` ; Outlook : `onlineMeeting.joinUrl`).
11. `in_call_recording_timeout` et `voice_inactivity_timeout` s'appliquent à un robot MIA sans transcription.
12. Ouverture de la réunion : `GOOGLEMEET_GET_MEET` accepte le code de la réunion ; `accessType: OPEN` sur une réunion
    créée par Google Agenda (compte Workspace et compte personnel) ; Teams `UPDATE_ONLINE_MEETING` sur la réunion
    d'un événement Outlook ; les robots entrent alors sans être admis.

## 11. Lots

| Lot | Contenu |
|---|---|
| 0 | Essai : 2 configurations MIA, une réunion Meet de test |
| 1 | Création de la réunion par l'agenda connecté ; demande de connexion sans agenda |
| 2 | Configurations MIA, création des robots, suivi, « Faire sortir », « Terminer l'appel » |
| 3 | Écran du salon : bouton « Appel », bandeau « Appel en cours », message dans le salon |
| 4 | L'Expert qui prend les notes du membre qui lance, envoyé dans la réunion par le service de la prise de notes |
| Plus tard | Outils en lecture seule vers l'instance du propriétaire ; Zoom |

Aucun changement au back-office.

## 12. Fichiers

| Fichier | Rôle |
|---|---|
| `src/lib/salon-calls/meeting.ts` (+ `meeting.test.ts`) | Requête de création d'événement avec réunion (`GOOGLECALENDAR_CREATE_EVENT`, `OUTLOOK_CALENDAR_CREATE_EVENT`), lecture du lien rendu, suppression ; source de la réunion d'un lancement (`callMeetingSource` : agenda ou lien existant) |
| `src/lib/meetstream/client.ts` | Accès HTTP à MeetStream (`request`, `bodyOf`, `failed`), commun ; les robots de la prise de notes |
| `src/lib/meetstream/mia.ts` (+ `mia.test.ts`) | Configurations MIA : forme, nom, lecture des réponses, variables de la consigne (`miaParams`), forme d'un robot du salon (`salonBotBody`) |
| `src/lib/meetstream/mia-client.ts` | `miaConfigFor`, `joinSalonBot`, `removeBot` : les robots du salon chez MeetStream |
| `src/lib/salon-calls/` (+ `salon-calls.test.ts`, `limits.test.ts`) | Modules purs : Experts retenus et Expert qui prend les notes (`experts.ts`), ticket (`ticket.ts`), attributs et état des robots (`bots.ts`), message du salon (`view.ts`), limites de lancement (`limits.ts`) |
| `src/lib/salon-calls/opening.ts` (+ `opening.test.ts`) | Ouverture de la réunion : requêtes Composio (Meet, Teams), lecture des réponses, choix du compte |
| `src/lib/salon-calls/access.ts`, `accounts.ts`, `launch.ts`, `open-meeting.ts`, `follow.ts`, `notes.ts` | Vérification du membre et ouverture du ticket ; agendas et comptes Meet ou Teams du membre ; lancement ; ouverture de la réunion ; état, faire sortir, terminer ; envoi de l'Expert qui prend les notes par `meetings.start` |
| `src/lib/buzz-relay.ts` | Étiquette `appel` d'un message |
| `src/app/api/buzz/salons/[id]/appel/` | Agendas, lancer, état, faire sortir, terminer |
| `src/components/messaging/SalonCallDialog.tsx`, `SalonCallBanner.tsx`, `ExchangeHeader.tsx`, `Messaging.tsx` | Bouton « Appel », fenêtre de lancement, bandeau « Appel en cours » |
