# Sécurité

Ce dossier n'est pas utilisé par l'application. Il contient les fichiers des outils de sécurité, à installer sur les serveurs.

## Wazuh 4.14 (compléments 2, 6 et 14)

Surveillance des fichiers sensibles, contrôle des rootkits, alertes par e-mail et blocage des attaques SSH, sur tout serveur Linux (Debian ou Ubuntu).

| Dossier | Où l'installer |
|---|---|
| `wazuh-central/` | Sur la machine du serveur central Wazuh |
| `wazuh-agent/wazuh-agent.sh` | Sur chaque serveur à surveiller, copié à la main |

Mode d'emploi complet : `wazuh-central/README.md`.

Tests du script de configuration du serveur central (sans droits root, sans Wazuh) :

```sh
bash wazuh-central/tests/test-configurer-central.sh
```
