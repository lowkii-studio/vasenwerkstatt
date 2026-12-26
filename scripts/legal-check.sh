#!/bin/sh
# Rechts- und Schutz-Sperre: bricht ab, wenn Pflichtangaben fehlen, fremde Server eingebunden sind
# oder Source Maps / geschützte Pro-Dateien im Build landen.
S="${1:-dist}"; fail=0
bad() { echo "RECHTS-CHECK: $1" >&2; fail=1; }
for f in impressum.html datenschutz.html LICENSE THIRD_PARTY_LICENSES.md robots.txt .well-known/tdmrep.json; do
  [ -s "$S/$f" ] || bad "$f fehlt"
done
grep -q "§ 5 DDG" "$S/impressum.html" 2>/dev/null && grep -q "mailto:" "$S/impressum.html" || bad "Impressum unvollstaendig"
grep -q "Art. 6" "$S/datenschutz.html" 2>/dev/null && grep -q "Aufsichtsbeh" "$S/datenschutz.html" || bad "Datenschutzerklaerung unvollstaendig"
for l in impressum.html datenschutz.html; do grep -q "$l" "$S"/assets/*.js || bad "die App verlinkt $l nicht"; done
grep -lE "jsdelivr|unpkg\.com|cdnjs|fonts\.googleapis|fonts\.gstatic" "$S"/*.html "$S"/assets/* >&2 && bad "externes CDN eingebunden"
grep -nE "<(script|img|iframe)[^>]+src=[\"']https?:|<link[^>]+href=[\"']https?:" "$S"/*.html >&2 && bad "externe Ressource wird beim Laden geholt"
if find "$S" -name "*.map" | grep -q .; then bad "Source Maps (.map) im Build gefunden"; fi
if [ -z "${WILDWUCHS:-}" ]; then
  if [ -e "$S/wildwuchs.html" ] || [ -d "$S/organic" ]; then
    bad "Lampenwerkstatt (wildwuchs/organic) darf nicht im freien Vasen-Build landen"
  fi
fi
[ "$fail" = 0 ] && echo "Rechts- und Schutz-Check bestanden."
exit $fail
