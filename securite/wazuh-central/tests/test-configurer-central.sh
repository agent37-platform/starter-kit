#!/usr/bin/env bash
# Teste apply_settings de configurer-central.sh sur une copie des blocs par défaut de ossec.conf (Wazuh 4.14.1,
# etc/templates/config/generic : global.template, global-ar.template, alerts.template, auth.template).
# À lancer sans droits root : bash tests/test-configurer-central.sh
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=../configurer-central.sh
. "${script_dir}/../configurer-central.sh"

workdir="$(mktemp -d)"
trap 'rm -rf "${workdir}"' EXIT
conf="${workdir}/ossec.conf"
failures=0

check() {
  local description="$1"; shift
  if "$@"; then echo "OK      ${description}"; else echo "ÉCHEC   ${description}"; failures=$((failures + 1)); fi
}

count() { grep -cF "$2" "$1" || true; }
not() { ! "$@"; }

cat > "${conf}" <<'EOF'
<ossec_config>
  <global>
    <jsonout_output>yes</jsonout_output>
    <alerts_log>yes</alerts_log>
    <logall>no</logall>
    <logall_json>no</logall_json>
    <email_notification>no</email_notification>
    <smtp_server>smtp.example.wazuh.com</smtp_server>
    <email_from>wazuh@example.wazuh.com</email_from>
    <email_to>recipient@example.wazuh.com</email_to>
    <email_maxperhour>12</email_maxperhour>
    <email_log_source>alerts.log</email_log_source>
    <agents_disconnection_time>15m</agents_disconnection_time>
    <agents_disconnection_alert_time>0</agents_disconnection_alert_time>
    <update_check>yes</update_check>
  </global>

  <alerts>
    <log_alert_level>3</log_alert_level>
    <email_alert_level>12</email_alert_level>
  </alerts>

  <command>
    <name>firewall-drop</name>
    <executable>firewall-drop</executable>
    <timeout_allowed>yes</timeout_allowed>
  </command>

  <auth>
    <disabled>no</disabled>
    <port>1515</port>
    <use_source_ip>no</use_source_ip>
    <purge>yes</purge>
    <use_password>no</use_password>
    <ssl_verify_host>no</ssl_verify_host>
  </auth>
</ossec_config>

<ossec_config>
  <global>
    <white_list>127.0.0.1</white_list>
    <white_list>^localhost.localdomain$</white_list>
  </global>
</ossec_config>
EOF

apply_settings "${conf}" "alertes@exemple.org,equipe@exemple.org" "wazuh@exemple.org" "203.0.113.7,198.51.100.0/24"
first_pass="$(cat "${conf}")"

check "e-mails activés"                 test "$(count "${conf}" '<email_notification>yes</email_notification>')" -eq 1
check "relais SMTP local"               test "$(count "${conf}" '<smtp_server>localhost</smtp_server>')" -eq 1
check "premier destinataire"            test "$(count "${conf}" "<email_to>alertes@exemple.org</email_to>")" -eq 1
check "second destinataire"             test "$(count "${conf}" "<email_to>equipe@exemple.org</email_to>")" -eq 1
check "deux destinataires seulement"    test "$(count "${conf}" "<email_to>")" -eq 2
check "expéditeur"                      test "$(count "${conf}" '<email_from>wazuh@exemple.org</email_from>')" -eq 1
check "niveau d'e-mail 12"              test "$(count "${conf}" '<email_alert_level>12</email_alert_level>')" -eq 1
check "inscription par mot de passe"    test "$(count "${conf}" '<use_password>yes</use_password>')" -eq 1
check "Tailscale jamais bloqué"         test "$(count "${conf}" '<white_list>100.64.0.0/10</white_list>')" -eq 1
check "adresse ajoutée"                 test "$(count "${conf}" '<white_list>203.0.113.7</white_list>')" -eq 1
check "réseau ajouté"                   test "$(count "${conf}" '<white_list>198.51.100.0/24</white_list>')" -eq 1
check "white_list dans le bloc global"  grep -qzP '<white_list>127\.0\.0\.1</white_list>\n    <white_list>' "${conf}"
check "blocage SSH ajouté une fois"     test "$(count "${conf}" '<rules_id>5712,5763</rules_id>')" -eq 1

apply_settings "${conf}" "alertes@exemple.org,equipe@exemple.org" "wazuh@exemple.org" "203.0.113.7,198.51.100.0/24"
check "relance sans changement"         test "$(cat "${conf}")" == "${first_pass}"

check "fichier XML valide"              python3 -I -c 'import sys,xml.etree.ElementTree as E;E.fromstring("<r>"+open(sys.argv[1]).read()+"</r>")' "${conf}"

check "e-mail invalide refusé"          not is_email "a@b"
check "e-mail valide accepté"           is_email "alertes@exemple.org"
check "adresse IP invalide refusée"     not is_ipv4_or_cidr "300.1.1.1"
check "réseau invalide refusé"          not is_ipv4_or_cidr "10.0.0.0/33"
check "réseau valide accepté"           is_ipv4_or_cidr "10.0.0.0/8"

# fail() arrête le script : la balise absente est testée dans un processus séparé.
broken="${workdir}/sans-email-to.conf"
grep -v '<email_to>' "${conf}" > "${broken}"
check "balise absente : arrêt"          not bash -c '. "$1"; apply_settings "$2" a@b.org c@d.org "" 2>/dev/null' \
                                          _ "${script_dir}/../configurer-central.sh" "${broken}"

echo
[[ "${failures}" -eq 0 ]] && echo "Tous les tests passent." || { echo "${failures} test(s) en échec."; exit 1; }
