#!/usr/bin/env bash
# On the saving computer: put the work in the repository and tell the owner what only they can do. Runs nothing out of the work.
# Usage: save.sh WORK.tar RESULT, in a signed-in checkout of main
set -uo pipefail
bad=0; sum() { sha256sum vault/OWNER.md 2>/dev/null | cut -c1-64; }; before=$(sum)
tell() { gh issue list --state open --limit 100 --json title --jq '.[].title' | grep -qxF "$1" || gh issue create --title "$1" --body "$2"; }
if [ -f "$1" ]; then
  T=$(mktemp -d); tar -xf "$1" -C "$T" --no-same-owner || bad=1
  if [ $bad = 0 ]; then
    rsync -a --delete --no-links --exclude=.git --exclude=/.github --exclude=/system --exclude=/CLAUDE.md --exclude=/.claude --exclude=/.gitignore --exclude=/.mcp.json "$T/" ./ || bad=1   # what did come over is still saved, and the owner is told
    git add -A && { git diff --cached --quiet || git commit -qm "Work"; } || bad=1
    ok=0; for n in 1 2 3 4; do git push -q origin HEAD:main && { ok=1; break; }; sleep "${RETRY:-5}"; git pull -q --rebase origin main || { git rebase --abort; break; }; done
    [ $ok = 1 ] || bad=1
  fi
fi
[ $bad = 0 ] && [ "$2" = success ] || tell "The money system stopped working" "The last run failed. Open the Actions page of this repository and look at the newest run of \"work\". Close this issue to be told again next time." || bad=1
if [ "$before" != "$(sum)" ]; then   # one open issue, kept up to date: a new one every time is a mail every time
  T="Something only you can do"; n=$(gh issue list --state open --limit 100 --json number,title --jq "[.[]|select(.title==\"$T\").number]|max // empty") || bad=1
  if [ -n "$n" ]; then gh issue edit "$n" --body-file vault/OWNER.md; else gh issue create --title "$T" --body-file vault/OWNER.md; fi || bad=1
fi
exit $bad
