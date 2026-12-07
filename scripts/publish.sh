#!/bin/sh
# Schiebt den Stand von HEAD ohne interne Notizen als einen Commit ins öffentliche Repository (Remote "public")
# und die gebaute Seite in den Zweig gh-pages (GitHub Pages).
set -e
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain)" ] || { echo "Erst committen." >&2; exit 1; }
npm test
npm run build
export GIT_INDEX_FILE="$(mktemp -u)"
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git read-tree HEAD
git rm -rq --cached --ignore-unmatch docs HANDOFF.md AGENTS.md CLAUDE.md
export GIT_AUTHOR_NAME="lowkii studio" GIT_AUTHOR_EMAIL="358724632+lowkii-studio@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
parent=$(git ls-remote public refs/heads/main | cut -f1)
[ -z "$parent" ] || git fetch -q public main
msg=$(printf '%s\n\nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>' "${1:-Vasenwerkstatt aktualisiert}")
commit=$(git commit-tree "$(git write-tree)" ${parent:+-p "$parent"} -m "$msg")
git push public "$commit:refs/heads/main"

# Gebaute Seite
rm -f "$GIT_INDEX_FILE"
touch dist/.nojekyll
git --work-tree=dist add -Af .
site=$(git commit-tree "$(git write-tree)" -m "$msg")
git push -f public "$site:refs/heads/gh-pages"
