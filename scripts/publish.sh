#!/bin/sh
# Schiebt den Stand von HEAD ohne interne Notizen und ohne Lampenwerkstatt/Pro-Code
# als einen Commit ins öffentliche GPL-Repository (Remote "public") und die gebaute Seite nach gh-pages.
# Nutzung:
#   sh scripts/publish.sh --dry-run                 (prüft alles lokal inkl. Tests im öffentlichen Baum, pusht NICHT)
#   sh scripts/publish.sh "Commit-Nachricht"        (baut, prüft und pusht)
set -e
cd "$(git rev-parse --show-toplevel)"
REPO_ROOT="$(pwd)"

DRY_RUN=0
MSG="Vasenwerkstatt aktualisiert"
for arg in "$@"; do
  if [ "$arg" = "--dry-run" ]; then
    DRY_RUN=1
  else
    MSG="$arg"
  fi
done

if [ "$DRY_RUN" = "0" ]; then
  [ -z "$(git status --porcelain)" ] || { echo "Erst committen." >&2; exit 1; }
fi

export GIT_INDEX_FILE="$(mktemp -u)"
STAGE_DIR="$(mktemp -d)"
trap 'rm -f "$GIT_INDEX_FILE"; rm -rf "$STAGE_DIR"' EXIT
git read-tree HEAD

# Interne Dokumente, Lampenwerkstatt (PolyForm/Pro), Lampen-Tests und Server-Komponenten strikt entfernen
git rm -rq --cached --ignore-unmatch \
  docs \
  HANDOFF.md \
  AGENTS.md \
  CLAUDE.md \
  GEMINI.md \
  .agentignore \
  .env \
  .env.* \
  LICENSE-LAMPE.md \
  wildwuchs.html \
  src/organic \
  src/styles/wildwuchs.css \
  public/organic \
  e2e/wildwuchs.spec.ts \
  scripts/muster-bilder.mjs \
  scripts/startbild.mjs \
  scripts/organic-water-check.py \
  scripts/mehrfarb-testdateien.py \
  scripts/public-body-stub.ts \
  services \
  packages/core-pro \
  packages/web-pro \
  tests/body.test.ts \
  tests/hirnloecher.test.ts \
  tests/lichtbilder.test.ts \
  tests/mehrfarb.test.ts \
  tests/organic-ui.test.ts \
  tests/organic.test.ts \
  tests/schirm.test.ts \
  tests/schlaufen.test.ts \
  tests/wabenbild.test.ts \
  tests/zeichennetz.test.ts

# src/domain/body.ts (Wildwuchs-Körperform) im öffentlichen Baum durch den No-op-Platzhalter ersetzen
STUB_BLOB="$(git hash-object -w scripts/public-body-stub.ts)"
git update-index --cacheinfo "100644,$STUB_BLOB,src/domain/body.ts"

# Sicherheits-Sperre: bricht ab, falls geschützte Dateien noch im öffentlichen Index stehen
LEAKED="$(git ls-files | grep -E '(^|/)(HANDOFF|AGENTS\.md|CLAUDE\.md|GEMINI\.md|wildwuchs|src/organic|public/organic|services/|core-pro/|web-pro/|LICENSE-LAMPE|public-body-stub|startbild\.mjs|organic-water-check|mehrfarb-testdateien|muster-bilder|tests/(body|hirnloecher|lichtbilder|mehrfarb|organic|schirm|schlaufen|wabenbild|zeichennetz)|\.env|.*\.map$)' || true)"
if [ -n "$LEAKED" ]; then
  echo "ABBRUCH: Geschützte oder interne Dateien wären im öffentlichen Repo gelandet:" >&2
  echo "$LEAKED" >&2
  exit 1
fi

# Bereinigten öffentlichen Baum in Temp-Ordner auschecken und dort Typecheck, Tests & Build ausführen!
PUBLIC_TREE="$(git write-tree)"
git archive "$PUBLIC_TREE" | tar -x -C "$STAGE_DIR"
ln -s "$REPO_ROOT/node_modules" "$STAGE_DIR/node_modules"
(
  cd "$STAGE_DIR"
  npm run typecheck
  npm test
  WILDWUCHS= npm run build
)

if [ "$DRY_RUN" = "1" ]; then
  echo "DRY-RUN OK: Öffentlicher Baum enthält $(git ls-files | wc -l | tr -d ' ') Dateien, alle Tests & Build grün, keine Leaks."
  exit 0
fi

export GIT_AUTHOR_NAME="lowkii studio" GIT_AUTHOR_EMAIL="358724632+lowkii-studio@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_COMMITTER_EMAIL"
parent=$(git ls-remote public refs/heads/main | cut -f1)
[ -z "$parent" ] || git fetch -q public main
commit=$(git commit-tree "$PUBLIC_TREE" ${parent:+-p "$parent"} -m "$MSG")
git push public "$commit:refs/heads/main"

# Gebaute Seite aus dem geprüften öffentlichen Baum veröffentlichen
rm -f "$GIT_INDEX_FILE"
touch "$STAGE_DIR/dist/.nojekyll"
git --work-tree="$STAGE_DIR/dist" add -Af .
site=$(git commit-tree "$(git write-tree)" -m "$MSG")
git push -f public "$site:refs/heads/gh-pages"
