# Wazuh 4.14

Wazuh a deux parties :

- **l'agent**, installé sur chaque serveur à surveiller : il observe les fichiers sensibles et les connexions, et envoie tout au serveur central ;
- **le serveur central**, sur une machine à part : il analyse, envoie les alertes par e-mail et commande le blocage des attaques.

Le serveur central est séparé des serveurs surveillés : un intrus sur un serveur ne doit pas pouvoir effacer les alertes. Agents et serveur central communiquent uniquement par Tailscale, qui chiffre la liaison et authentifie le serveur central.

Source des commandes : documentation Wazuh 4.14 (`documentation.wazuh.com/4.14`).

## Fichiers

| Fichier | Rôle |
|---|---|
| `../wazuh-agent/wazuh-agent.sh` | Installe et inscrit l'agent sur un serveur (étape 7) |
| `configurer-central.sh` | Configure le serveur central : règles, surveillance commune, e-mails, mot de passe, blocage SSH (étape 5) |
| `shared/default/agent.conf` | Surveillance commune à tous les serveurs, posée par `configurer-central.sh` |
| `rules/yelema_rules.xml` | Règles d'alerte, posées par `configurer-central.sh` |
| `modeles/application.conf` | Modèle pour surveiller les fichiers d'une application (étape 8) |
| `ism-retention.json` | Suppression des alertes de plus de 90 jours (étape 6) |
| `tests/test-configurer-central.sh` | Tests de `configurer-central.sh`, sans root ni Wazuh |

## Ce qui est surveillé

**Sur tous les serveurs** (groupe `default`), en temps réel :
- les clés SSH autorisées ;
- la configuration SSH ;
- les comptes du système, les mots de passe et les droits administrateur ;
- les tâches planifiées et les services ;
- la configuration des serveurs web (Apache, Nginx) et de fail2ban.

**Fichiers d'une application** (groupe à créer par application, étape 8) : son `.env` et sa configuration des conteneurs.

Le contenu des fichiers qui peuvent contenir des secrets (`.env`, mots de passe du système, tâches planifiées, services) n'est jamais envoyé au serveur central : seul le fait qu'ils ont changé est signalé.

**Blocage :** après 8 échecs de connexion SSH en moins de 2 minutes depuis une même adresse, le serveur attaqué bloque cette adresse 1 heure. Les adresses Tailscale et celles de `WAZUH_WHITE_LIST` ne sont jamais bloquées. Après chaque détection, la règle de Wazuh s'interrompt 60 secondes pour toutes les adresses : une autre adresse qui attaque pendant ce temps est bloquée à la reprise, si elle continue.

## Machine du serveur central

- Ubuntu 24.04 ; 4 vCPU, 8 Gio de mémoire, 50 Go de disque (dimensionnement Wazuh pour 1 à 25 agents).
- Tailscale installé et connecté au réseau de l'équipe.
- Tout accès entrant hors Tailscale fermé (étape 1).

## Mise en place

### 1. Fermer le serveur central à tout sauf Tailscale

Se connecter au serveur **par son adresse Tailscale** avant d'activer le pare-feu, sinon la connexion SSH en cours est coupée.

```sh
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow in on tailscale0
sudo ufw enable
sudo ufw status verbose
```

Le tableau de bord (443), l'API (55000), la base des alertes (9200), les ports des agents (1514, 1515) et SSH ne sont alors joignables que par Tailscale.

### 2. Installer le serveur central

```sh
curl -sO https://packages.wazuh.com/4.14/wazuh-install.sh && sudo bash ./wazuh-install.sh -a
```

Le mot de passe de l'administrateur du tableau de bord s'affiche à la fin de l'installation. Le ranger dans le coffre de l'équipe, puis supprimer `wazuh-install-files.tar` du serveur une fois les mots de passe rangés.

### 3. Créer le mot de passe d'inscription des agents

```sh
sudo sh -c 'umask 027 && openssl rand -base64 32 > /var/ossec/etc/authd.pass'
sudo chown root:wazuh /var/ossec/etc/authd.pass
sudo chmod 640 /var/ossec/etc/authd.pass
```

Le ranger aussi dans le coffre de l'équipe.

### 4. Installer le relais d'e-mail

Installer Postfix en relais vers le fournisseur d'e-mail de l'équipe, en écoute sur `127.0.0.1` seulement : Wazuh envoie ses e-mails à `localhost`, port 25, sans authentification.

### 5. Configurer le serveur central

Copier le dossier `wazuh-central/` sur le serveur central, puis depuis ce dossier :

```sh
sudo WAZUH_EMAIL_TO=<adresses qui reçoivent les alertes, séparées par des virgules, sans espace> \
     WAZUH_EMAIL_FROM=<adresse d'expédition> \
     WAZUH_WHITE_LIST=<adresses jamais bloquées, séparées par des virgules> \
     bash configurer-central.sh
```

`WAZUH_WHITE_LIST` (facultatif) : adresses fixes de l'équipe et des outils qui se connectent en SSH sans passer par Tailscale. Un déploiement automatique (GitHub Actions) dont les adresses changent doit passer par Tailscale.

Le script sauvegarde la configuration, modifie les réglages à leur place, vérifie la configuration avec les outils de Wazuh, puis redémarre le serveur central. En cas d'erreur, il remet les fichiers d'avant. Il peut être relancé.

### 6. Supprimer les alertes de plus de 90 jours

Sans cette règle, les alertes s'accumulent jusqu'à remplir le disque.

Dans le tableau de bord : **Index Management** → **State management policies** → **Create policy** → **JSON editor**. Nom : `wazuh-alert-retention-policy`. Coller le contenu de `ism-retention.json`, puis **Create**.

Les nouvelles alertes reçoivent la règle automatiquement. Pour les alertes déjà présentes : **Index Management** → **Indices**, sélectionner les index `wazuh-alerts-*` → **Actions** → **Apply policy**.

### 7. Inscrire chaque serveur

Copier `wazuh-agent.sh` sur le serveur (Tailscale doit y être actif), puis en root :

```sh
# Fichier du mot de passe d'inscription : coller le mot de passe de l'étape 3, puis Ctrl-D
(umask 077 && cat > /root/wazuh-authd.pass)

WAZUH_MANAGER=<adresse Tailscale du serveur central> \
WAZUH_PASSWORD_FILE=/root/wazuh-authd.pass \
bash wazuh-agent.sh

rm /root/wazuh-authd.pass
```

Le script vérifie que le serveur central est joignable par Tailscale, vérifie l'empreinte de la clé de signature de Wazuh, installe l'agent, puis supprime la copie du mot de passe que l'installateur de Wazuh laisse sur le serveur. Il vérifie enfin que l'agent lit bien les journaux SSH.

Sans autre précision, le serveur entre dans le groupe `default`. S'il héberge une application qui a son groupe (étape 8), ajouter avant `bash wazuh-agent.sh` :

```sh
WAZUH_AGENT_GROUP=default,<nom du groupe> \
```

Pour réinscrire un serveur déjà inscrit : le retirer (voir « Retour arrière »), puis relancer cette étape.

### 8. Surveiller les fichiers d'une application (facultatif)

Sur le serveur central, créer un groupe au nom de l'application, avec le modèle :

```sh
sudo /var/ossec/bin/agent_groups -a -g <nom du groupe> -q
sudo cp modeles/application.conf /var/ossec/etc/shared/<nom du groupe>/agent.conf
# Remplacer DOSSIER_APPLICATION (deux fois) par le dossier de l'application sur son serveur
sudo chown wazuh:wazuh /var/ossec/etc/shared/<nom du groupe>/agent.conf
sudo /var/ossec/bin/verify-agent-conf
```

### 9. Vérifier les agents

```sh
sudo /var/ossec/bin/agent_control -l
```

Chaque serveur apparaît « Active ».

### 10. Tableau de bord

Le tableau de bord est installé avec le serveur central (étape 2). Ouvrir `https://<adresse Tailscale du serveur central>`, utilisateur `admin`, mot de passe rangé à l'étape 2. Il n'est joignable que par Tailscale (étape 1).

Il montre toutes les alertes, y compris celles qui n'envoient pas d'e-mail : attaques SSH bloquées, changements de configuration web ou des conteneurs, contrôle des rootkits, sur les 90 derniers jours.

Vue des alertes Yelema (à créer une fois) :

1. **Explore** → **Discover**, index `wazuh-alerts-*`, recherche `rule.groups:yelema`, puis **Save** sous le nom « Alertes Yelema ».
2. **Explore** → **Visualize**, à partir de cette recherche :
   - alertes par serveur (`agent.name`) ;
   - alertes par type (`rule.description`) ;
   - adresses bloquées (recherche `rule.id:5712 or rule.id:5763`, champ `data.srcip`).
3. **Explore** → **Dashboards** → **Create new dashboard**, ajouter les trois visualisations, puis **Save** sous le nom « Sécurité Yelema ».

## Terminé quand

| Test | Résultat attendu |
|---|---|
| `agent_control -l` | Tous les serveurs « Active » |
| Créer puis supprimer `/etc/cron.d/test-wazuh` sur un serveur | E-mail « Tâche planifiée ajoutée ou modifiée » (règle 100104) dans la minute |
| Ajouter une ligne de test à `/root/.ssh/authorized_keys`, puis la retirer | E-mail « Clés SSH autorisées ajoutées, modifiées ou supprimées » (règle 100100) dans la minute |
| Modifier le `.env` d'une application suivie | E-mail « Fichier .env modifié ou supprimé », sans le contenu du fichier |
| Tableau de bord, module « Policy monitoring » | Premier contrôle des rootkits et de la configuration terminé sur chaque serveur |
| Depuis une adresse hors Tailscale et hors `WAZUH_WHITE_LIST` : 8 connexions SSH échouées en 2 minutes sur un serveur | Adresse bloquée 1 h, ligne dans `/var/ossec/logs/active-responses.log` du serveur. Test à faire dans le cadre prévu par le plan d'audit pour les tests offensifs |
| Depuis un autre réseau que Tailscale : ouvrir `https://<adresse publique du serveur central>` | Aucune réponse |
| Tableau de bord « Sécurité Yelema » | Les alertes des tests ci-dessus apparaissent, par serveur et par type |
| Chaque destinataire de `WAZUH_EMAIL_TO` | A reçu les e-mails des tests ci-dessus |
| Tableau de bord, **Index Management** → **Indices** | Les index `wazuh-alerts-*` portent la règle `wazuh-alert-retention-policy` |

## Clé de signature de Wazuh

`wazuh-agent.sh` n'installe que si la clé de Wazuh a l'empreinte `0DCF CA55 47B1 9D2A 6099 5060 96B3 EE5F 2911 1145`. Cette clé expire le 15/05/2027 : avant cette date, vérifier que Wazuh l'a prolongée (même empreinte) et la réinstaller sur chaque serveur, sinon les mises à jour de l'agent seront refusées.

## Retour arrière

Sur un serveur :

```sh
sudo systemctl disable --now wazuh-agent
sudo apt-mark unhold wazuh-agent
sudo apt-get purge -y wazuh-agent
sudo rm -f /etc/apt/sources.list.d/wazuh.list /usr/share/keyrings/wazuh.gpg
```

Sur le serveur central : retirer l'agent avec `sudo /var/ossec/bin/manage_agents -r <identifiant>`.

Pour annuler `configurer-central.sh` : remettre les fichiers du dossier de sauvegarde qu'il indique (`/var/ossec/etc/avant-configurer-central-<date>/`), puis `sudo systemctl restart wazuh-manager`.

## Non couvert

- Alertes GitHub, Cloudflare et dépenses IA (complément 14).
- Journaux des applications : ils peuvent contenir des données de clients, ils ne sont pas envoyés au serveur central.
