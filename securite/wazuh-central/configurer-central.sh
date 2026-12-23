#!/usr/bin/env bash
# Configure le serveur central Wazuh 4.14 :
#   - règles d'alerte (rules/yelema_rules.xml) et surveillance commune à tous les serveurs (shared/default/agent.conf) ;
#   - alertes par e-mail, par le relais SMTP local ;
#   - inscription des agents par mot de passe (/var/ossec/etc/authd.pass) ;
#   - adresses jamais bloquées : réseau Tailscale et WAZUH_WHITE_LIST ;
#   - blocage pendant 1 h des adresses qui attaquent SSH par force brute (règles 5712 et 5763), sur le serveur attaqué.
#
# Les réglages sont modifiés à leur place dans /var/ossec/etc/ossec.conf (sauvegardé avant). La configuration est
# vérifiée avant le redémarrage ; en cas d'erreur, les fichiers d'avant sont remis. Le script peut être relancé.
#
# À lancer en root sur le serveur central :
#   WAZUH_EMAIL_TO=<adresses qui reçoivent les alertes, séparées par des virgules> \
#   WAZUH_EMAIL_FROM=<adresse d'expédition des alertes> \
#   WAZUH_WHITE_LIST=<adresses ou réseaux jamais bloqués, séparés par des virgules> \
#   bash configurer-central.sh
#
# WAZUH_WHITE_LIST (facultatif) : adresses fixes de l'équipe et des outils qui se connectent en SSH hors Tailscale.
set -euo pipefail

readonly OSSEC_DIR="/var/ossec"
readonly TAILSCALE_RANGE="100.64.0.0/10"
readonly ALERT_EMAIL_LEVEL="12"
readonly ACTIVE_RESPONSE_MARKER="<!-- Yelema : blocage des attaques SSH par force brute -->"

fail() { echo "configurer-central.sh : $*" >&2; exit 1; }
info() { echo "configurer-central.sh : $*"; }

is_email() { [[ "$1" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; }

is_ipv4_or_cidr() {
  [[ "$1" =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})(/([0-9]{1,2}))?$ ]] || return 1
  local i
  for i in 1 2 3 4; do (( 10#${BASH_REMATCH[i]} <= 255 )) || return 1; done
  [[ -z "${BASH_REMATCH[6]}" ]] || (( 10#${BASH_REMATCH[6]} <= 32 ))
}

# Remplace la valeur de la balise <tag>, qui doit apparaître une seule fois dans le fichier.
set_tag_value() {
  local file="$1" tag="$2" value="$3" count
  count="$(grep -c "<${tag}>[^<]*</${tag}>" "${file}" || true)"
  [[ "${count}" -eq 1 ]] || fail "<${tag}> trouvé ${count} fois dans ${file}, 1 attendu : rien n'est modifié"
  sed -i "s|<${tag}>[^<]*</${tag}>|<${tag}>${value}</${tag}>|" "${file}"
}

# Remplace les destinataires des alertes : une ligne <email_to> par adresse, à la place de la première ligne
# <email_to> existante ; les autres lignes <email_to> sont retirées.
set_email_recipients() {
  local file="$1" recipients="$2" count
  count="$(grep -c "<email_to>[^<]*</email_to>" "${file}" || true)"
  [[ "${count}" -ge 1 ]] || fail "<email_to> absent de ${file} : rien n'est modifié"
  awk -v recipients="${recipients}" '
    /<email_to>[^<]*<\/email_to>/ {
      if (!done) {
        match($0, /^[[:space:]]*/)
        indent = substr($0, 1, RLENGTH)
        n = split(recipients, list, ",")
        for (i = 1; i <= n; i++) print indent "<email_to>" list[i] "</email_to>"
        done = 1
      }
      next
    }
    { print }
  ' "${file}" > "${file}.tmp"
  cat "${file}.tmp" > "${file}"
  rm -f "${file}.tmp"
}

# Ajoute <white_list>address</white_list> à côté de l'entrée 127.0.0.1 créée par l'installation, s'il n'y est pas.
add_white_list() {
  local file="$1" address="$2" anchor="<white_list>127.0.0.1</white_list>"
  grep -qF "<white_list>${address}</white_list>" "${file}" && return 0
  [[ "$(grep -cF "${anchor}" "${file}" || true)" -eq 1 ]] || fail "${anchor} absent de ${file} : rien n'est modifié"
  sed -i "s|^\([[:space:]]*\)${anchor}|&\n\1<white_list>${address}</white_list>|" "${file}"
}

add_active_response() {
  local file="$1"
  grep -qF "${ACTIVE_RESPONSE_MARKER}" "${file}" && return 0
  grep -q "<name>firewall-drop</name>" "${file}" || fail "commande firewall-drop absente de ${file} : rien n'est modifié"
  cat >> "${file}" <<EOF

${ACTIVE_RESPONSE_MARKER}
<ossec_config>
  <active-response>
    <disabled>no</disabled>
    <command>firewall-drop</command>
    <location>local</location>
    <rules_id>5712,5763</rules_id>
    <timeout>3600</timeout>
  </active-response>
</ossec_config>
EOF
}

# Applique tous les réglages à une copie de ossec.conf.
apply_settings() {
  local file="$1" email_to="$2" email_from="$3" white_list="$4" address
  local -a addresses
  set_tag_value "${file}" email_notification "yes"
  set_tag_value "${file}" smtp_server "localhost"
  set_tag_value "${file}" email_from "${email_from}"
  set_email_recipients "${file}" "${email_to}"
  set_tag_value "${file}" email_alert_level "${ALERT_EMAIL_LEVEL}"
  set_tag_value "${file}" use_password "yes"
  add_white_list "${file}" "${TAILSCALE_RANGE}"
  if [[ -n "${white_list}" ]]; then
    IFS=',' read -r -a addresses <<< "${white_list}"
    for address in "${addresses[@]}"; do add_white_list "${file}" "${address}"; done
  fi
  add_active_response "${file}"
}

main() {
  local script_dir backup_dir tmp_conf file
  script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

  # ── Vérifications ──────────────────────────────────────────────────────────────────────────────────────────────
  [[ ${EUID} -eq 0 ]] || fail "à lancer en root"
  [[ -f "${OSSEC_DIR}/etc/ossec.conf" ]] || fail "${OSSEC_DIR}/etc/ossec.conf introuvable : serveur central Wazuh non installé"
  for file in rules/yelema_rules.xml shared/default/agent.conf; do
    [[ -f "${script_dir}/${file}" ]] || fail "${script_dir}/${file} introuvable"
  done

  [[ -n "${WAZUH_EMAIL_TO:-}" ]] || fail "WAZUH_EMAIL_TO manquant"
  local recipient
  local -a recipients
  IFS=',' read -r -a recipients <<< "${WAZUH_EMAIL_TO}"
  for recipient in "${recipients[@]}"; do
    is_email "${recipient}" || fail "WAZUH_EMAIL_TO : adresse invalide « ${recipient} » (adresses séparées par des virgules, sans espace)"
  done
  [[ -n "${WAZUH_EMAIL_FROM:-}" ]] && is_email "${WAZUH_EMAIL_FROM}" || fail "WAZUH_EMAIL_FROM manquant ou invalide"
  local white_list="${WAZUH_WHITE_LIST:-}" address
  local -a addresses
  if [[ -n "${white_list}" ]]; then
    IFS=',' read -r -a addresses <<< "${white_list}"
    for address in "${addresses[@]}"; do
      is_ipv4_or_cidr "${address}" || fail "WAZUH_WHITE_LIST : adresse invalide « ${address} » (IPv4 ou réseau x.x.x.x/n)"
    done
  fi

  [[ -f "${OSSEC_DIR}/etc/authd.pass" ]] || fail "${OSSEC_DIR}/etc/authd.pass absent : créer le mot de passe d'inscription d'abord"
  [[ "$(stat -c '%U:%G %a' "${OSSEC_DIR}/etc/authd.pass")" == "root:wazuh 640" ]] \
    || fail "${OSSEC_DIR}/etc/authd.pass doit appartenir à root:wazuh avec les droits 640"
  timeout 5 bash -c 'exec 3<>/dev/tcp/127.0.0.1/25' 2>/dev/null \
    || fail "aucun relais SMTP local sur le port 25 : installer Postfix d'abord"

  # ── Sauvegarde ─────────────────────────────────────────────────────────────────────────────────────────────────
  backup_dir="${OSSEC_DIR}/etc/avant-configurer-central-$(date +%Y%m%d-%H%M%S)"
  mkdir -m 750 "${backup_dir}"
  cp -p "${OSSEC_DIR}/etc/ossec.conf" "${backup_dir}/ossec.conf"
  [[ ! -f "${OSSEC_DIR}/etc/rules/yelema_rules.xml" ]] || cp -p "${OSSEC_DIR}/etc/rules/yelema_rules.xml" "${backup_dir}/"
  cp -p "${OSSEC_DIR}/etc/shared/default/agent.conf" "${backup_dir}/agent.conf"
  info "sauvegarde : ${backup_dir}"

  restore() {
    cat "${backup_dir}/ossec.conf" > "${OSSEC_DIR}/etc/ossec.conf"
    cat "${backup_dir}/agent.conf" > "${OSSEC_DIR}/etc/shared/default/agent.conf"
    if [[ -f "${backup_dir}/yelema_rules.xml" ]]; then
      cat "${backup_dir}/yelema_rules.xml" > "${OSSEC_DIR}/etc/rules/yelema_rules.xml"
    else
      rm -f "${OSSEC_DIR}/etc/rules/yelema_rules.xml"
    fi
    fail "$1 : fichiers d'avant remis, serveur central non redémarré"
  }

  # ── Réglages ───────────────────────────────────────────────────────────────────────────────────────────────────
  tmp_conf="$(mktemp)"
  # Chemin écrit dans le trap à sa création : tmp_conf, locale à main, n'existe plus à la sortie du script.
  # shellcheck disable=SC2064
  trap "rm -f -- $(printf '%q' "${tmp_conf}")" EXIT
  cp "${OSSEC_DIR}/etc/ossec.conf" "${tmp_conf}"
  apply_settings "${tmp_conf}" "${WAZUH_EMAIL_TO}" "${WAZUH_EMAIL_FROM}" "${white_list}"

  # cat > conserve le propriétaire et les droits des fichiers en place.
  cat "${tmp_conf}" > "${OSSEC_DIR}/etc/ossec.conf"
  install -o wazuh -g wazuh -m 660 "${script_dir}/rules/yelema_rules.xml" "${OSSEC_DIR}/etc/rules/yelema_rules.xml"
  cat "${script_dir}/shared/default/agent.conf" > "${OSSEC_DIR}/etc/shared/default/agent.conf"

  # ── Contrôle ───────────────────────────────────────────────────────────────────────────────────────────────────
  "${OSSEC_DIR}/bin/verify-agent-conf" || restore "shared/default/agent.conf invalide"
  "${OSSEC_DIR}/bin/wazuh-analysisd" -t || restore "configuration ou règles invalides (wazuh-analysisd -t)"
  "${OSSEC_DIR}/bin/wazuh-authd" -t || restore "configuration d'inscription invalide (wazuh-authd -t)"
  "${OSSEC_DIR}/bin/wazuh-maild" -t || restore "configuration des e-mails invalide (wazuh-maild -t)"

  systemctl restart wazuh-manager
  systemctl is-active --quiet wazuh-manager || fail "wazuh-manager ne redémarre pas : voir ${OSSEC_DIR}/logs/ossec.log (sauvegarde : ${backup_dir})"
  info "serveur central configuré et redémarré"
}

if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
  main "$@"
fi
