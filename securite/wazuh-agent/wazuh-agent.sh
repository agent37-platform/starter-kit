#!/usr/bin/env bash
# Installe l'agent Wazuh 4.14 sur un serveur Debian ou Ubuntu et l'inscrit auprès du serveur central Wazuh.
#
# À copier sur le serveur, puis à lancer en root :
#   WAZUH_MANAGER=<adresse Tailscale du serveur central> \
#   WAZUH_PASSWORD_FILE=<fichier contenant le mot de passe d'inscription> \
#   bash wazuh-agent.sh
#
# WAZUH_MANAGER : adresse Tailscale (100.64.0.0/10) ou nom MagicDNS (*.ts.net). L'inscription et les événements
# passent par Tailscale, qui chiffre la liaison et authentifie le serveur central.
#
# WAZUH_AGENT_GROUP (facultatif) : groupes de l'agent, séparés par des virgules, par exemple default,mon-application.
# Sans valeur : groupe default. Chaque groupe doit déjà exister sur le serveur central.
#
# Le mot de passe d'inscription est lu dans un fichier (droits 600, propriétaire root) : il n'apparaît ni dans la
# commande ni dans l'historique du shell. L'installateur Wazuh en écrit une copie dans /var/ossec/etc/authd.pass ;
# le script la supprime une fois l'agent inscrit. Supprimer aussi le fichier passé dans WAZUH_PASSWORD_FILE.
#
# Seul le dépôt Wazuh est mis à jour (pas les autres sources APT du serveur) : le script fonctionne aussi sur un
# système dont les dépôts ne répondent plus.
set -euo pipefail

readonly WAZUH_VERSION="4.14.11-1"
readonly KEY_URL="https://packages.wazuh.com/key/GPG-KEY-WAZUH"
# Empreinte de la clé de signature Wazuh (Wazuh.com (Wazuh Signing Key) <support@wazuh.com>, expire le 2027-05-15)
readonly KEY_FINGERPRINT="0DCFCA5547B19D2A6099506096B3EE5F29111145"
readonly KEYRING="/usr/share/keyrings/wazuh.gpg"
readonly SOURCE_FILE="/etc/apt/sources.list.d/wazuh.list"
readonly SOURCE_LINE="deb [signed-by=${KEYRING}] https://packages.wazuh.com/4.x/apt/ stable main"
readonly OSSEC_CONF="/var/ossec/etc/ossec.conf"
readonly CLIENT_KEYS="/var/ossec/etc/client.keys"
readonly AGENT_PASSWORD_COPY="/var/ossec/etc/authd.pass"
readonly ENROLLMENT_PORT="1515"
readonly EVENTS_PORT="1514"

fail() { echo "wazuh-agent.sh : $*" >&2; exit 1; }
info() { echo "wazuh-agent.sh : $*"; }

is_tailscale_address() {
  local address="$1"
  if [[ "${address}" =~ ^100\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]]; then
    local second=$((10#${BASH_REMATCH[1]})) third=$((10#${BASH_REMATCH[2]})) fourth=$((10#${BASH_REMATCH[3]}))
    (( second >= 64 && second <= 127 && third <= 255 && fourth <= 255 ))
    return
  fi
  [[ "${address}" =~ ^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.ts\.net$ ]]
}

port_is_reachable() {
  timeout 5 bash -c 'exec 3<>"/dev/tcp/$1/$2"' _ "$1" "$2" 2>/dev/null
}

# Supprime la copie du mot de passe d'inscription écrite par l'installateur Wazuh. L'agent inscrit ne la lit plus.
remove_agent_password_copy() {
  if [[ -e "${AGENT_PASSWORD_COPY}" ]]; then
    rm -f "${AGENT_PASSWORD_COPY}"
    info "copie du mot de passe supprimée : ${AGENT_PASSWORD_COPY}"
  fi
}

# Les attaques SSH ne sont détectées que si l'agent lit les journaux SSH : journald ou /var/log/auth.log.
check_ssh_log_collection() {
  grep -qE '<location>(journald|/var/log/auth\.log)</location>' "${OSSEC_CONF}" \
    || fail "l'agent ne lit ni journald ni /var/log/auth.log : les attaques SSH ne seront pas détectées (voir ${OSSEC_CONF}, blocs <localfile>)"
}

# ── Vérifications ────────────────────────────────────────────────────────────────────────────────────────────────
[[ ${EUID} -eq 0 ]] || fail "à lancer en root"

[[ -r /etc/os-release ]] || fail "/etc/os-release introuvable"
# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in
  debian|ubuntu) ;;
  *) fail "système non pris en charge : ${ID:-inconnu} (Debian ou Ubuntu attendu)" ;;
esac

for cmd in curl gpg apt-get systemctl timeout; do
  command -v "${cmd}" >/dev/null || fail "commande introuvable : ${cmd}"
done

[[ -n "${WAZUH_MANAGER:-}" ]] || fail "WAZUH_MANAGER manquant (adresse Tailscale du serveur central)"
is_tailscale_address "${WAZUH_MANAGER}" \
  || fail "WAZUH_MANAGER doit être une adresse Tailscale (100.64.0.0/10) ou un nom *.ts.net"

WAZUH_AGENT_GROUP="${WAZUH_AGENT_GROUP:-default}"
[[ "${WAZUH_AGENT_GROUP}" =~ ^[A-Za-z0-9_-]+(,[A-Za-z0-9_-]+)*$ ]] \
  || fail "WAZUH_AGENT_GROUP invalide : noms de groupes (lettres, chiffres, - et _) séparés par des virgules"

# ── Agent déjà présent ───────────────────────────────────────────────────────────────────────────────────────────
# ${db:Status-Status} : état du paquet seul ; ${Status} commence par « hold » après apt-mark hold.
installed="$(dpkg-query -W -f='${db:Status-Status} ${Version}' wazuh-agent 2>/dev/null || true)"
if [[ "${installed}" == "installed "* ]]; then
  version="${installed##* }"
  [[ "${version}" == "${WAZUH_VERSION}" ]] || fail "wazuh-agent ${version} déjà installé, ${WAZUH_VERSION} attendu : rien n'est modifié"
  if systemctl is-active --quiet wazuh-agent && [[ -s "${CLIENT_KEYS}" ]]; then
    remove_agent_password_copy
    check_ssh_log_collection
    info "wazuh-agent ${version} déjà installé, actif et inscrit : rien à faire"
    exit 0
  fi
  fail "wazuh-agent ${version} installé mais inactif ou non inscrit : voir journalctl -u wazuh-agent et /var/ossec/logs/ossec.log"
fi

# ── Mot de passe et serveur central ──────────────────────────────────────────────────────────────────────────────
[[ -n "${WAZUH_PASSWORD_FILE:-}" ]] || fail "WAZUH_PASSWORD_FILE manquant"
[[ -f "${WAZUH_PASSWORD_FILE}" && -r "${WAZUH_PASSWORD_FILE}" ]] || fail "fichier du mot de passe illisible"
[[ "$(stat -c '%U' "${WAZUH_PASSWORD_FILE}")" == "root" ]] || fail "le fichier du mot de passe doit appartenir à root"
[[ "$(stat -c '%a' "${WAZUH_PASSWORD_FILE}")" =~ ^[0-7]00$ ]] \
  || fail "le fichier du mot de passe ne doit être lisible que par root (chmod 600)"
[[ "$(grep -c '' "${WAZUH_PASSWORD_FILE}")" -le 1 && -s "${WAZUH_PASSWORD_FILE}" ]] \
  || fail "le fichier du mot de passe doit contenir une seule ligne, non vide"

for port in "${ENROLLMENT_PORT}" "${EVENTS_PORT}"; do
  port_is_reachable "${WAZUH_MANAGER}" "${port}" \
    || fail "serveur central injoignable sur ${WAZUH_MANAGER}:${port} (Tailscale actif ? pare-feu du serveur central ?)"
done

# ── Dépôt Wazuh ──────────────────────────────────────────────────────────────────────────────────────────────────
workdir="$(mktemp -d)"
trap 'rm -rf "${workdir}"' EXIT

info "téléchargement et vérification de la clé de signature Wazuh"
curl -fsS --proto '=https' --tlsv1.2 "${KEY_URL}" -o "${workdir}/key.asc"
mapfile -t fingerprints < <(
  GNUPGHOME="${workdir}" gpg --batch --with-colons --show-keys "${workdir}/key.asc" 2>/dev/null \
    | awk -F: '$1 == "pub" { primary = 1; next } primary && $1 == "fpr" { print $10; primary = 0 }'
)
[[ "${#fingerprints[@]}" -eq 1 && "${fingerprints[0]}" == "${KEY_FINGERPRINT}" ]] \
  || fail "clé de signature inattendue (${fingerprints[*]:-aucune}), ${KEY_FINGERPRINT} attendue : rien n'est installé"

# --dearmor convertit la clé au format binaire lu par APT, sans gpg-agent (absent des systèmes minimaux).
GNUPGHOME="${workdir}" gpg --batch --yes --dearmor -o "${workdir}/wazuh.gpg" "${workdir}/key.asc"
install -m 644 "${workdir}/wazuh.gpg" "${KEYRING}"
echo "${SOURCE_LINE}" > "${SOURCE_FILE}"

apt-get update \
  -o Dir::Etc::sourcelist="${SOURCE_FILE}" \
  -o Dir::Etc::sourceparts="-" \
  -o APT::Get::List-Cleanup="0"

# ── Installation et inscription ──────────────────────────────────────────────────────────────────────────────────
info "installation de wazuh-agent ${WAZUH_VERSION}, groupe ${WAZUH_AGENT_GROUP}"
WAZUH_MANAGER="${WAZUH_MANAGER}" \
WAZUH_AGENT_GROUP="${WAZUH_AGENT_GROUP}" \
WAZUH_AGENT_NAME="$(hostname -s)" \
WAZUH_REGISTRATION_PASSWORD="$(head -n 1 "${WAZUH_PASSWORD_FILE}")" \
  apt-get install -y "wazuh-agent=${WAZUH_VERSION}"

# L'agent doit rester à la même version que le serveur central, ou plus ancienne.
apt-mark hold wazuh-agent >/dev/null

systemctl daemon-reload
systemctl enable --now wazuh-agent

# ── Contrôle ─────────────────────────────────────────────────────────────────────────────────────────────────────
for _ in $(seq 1 30); do
  if systemctl is-active --quiet wazuh-agent && [[ -s "${CLIENT_KEYS}" ]]; then
    remove_agent_password_copy
    check_ssh_log_collection
    info "agent actif et inscrit : nom $(hostname -s), groupe ${WAZUH_AGENT_GROUP}"
    info "supprimer maintenant le fichier du mot de passe : ${WAZUH_PASSWORD_FILE}"
    exit 0
  fi
  sleep 2
done
fail "l'agent ne s'est pas inscrit en 60 s : voir /var/ossec/logs/ossec.log (adresse, mot de passe, port ${ENROLLMENT_PORT} du serveur central)"
