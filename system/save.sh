#!/usr/bin/env bash
# On the saving computer: put the work in the repository and tell the owner what only they can do. Runs nothing out of the work.
# Usage: save.sh WORK.tar RESULT, in a signed-in checkout of the commit the work began from. What others pushed meanwhile is kept.
set -uo pipefail
bad=0; sum() { sha256sum vault/OWNER.md 2>/dev/null | cut -c1-64; }; before=$(sum)
STOPPED="The money system stopped working"; ASK="Something only you can do"
open() { gh issue list --state open --limit 100 --json number,title,body --jq "[.[]|select(.title==\"$1\")]|max_by(.number)|$2 // empty"; }
if [ -f "$1" ]; then
  T=$(mktemp -d)
  if tar -xf "$1" -C "$T" --no-same-owner; then
    rsync -a --delete --no-links --exclude=.git --exclude=/.github --exclude=/system --exclude=/CLAUDE.md --exclude=/.claude --exclude=/.gitignore --exclude=/.mcp.json --exclude=/vault/FROM-OWNER.md --exclude=/vault/ANSWER.md "$T/" ./ || bad=1   # what did come over is still saved, and the owner is told
    git add -A && { git diff --cached --quiet || git commit -qm "Work"; } || bad=1
    ok=0; for n in 1 2 3 4 5 6; do   # GitHub away for a moment: try again; both changed the same line: the work wins
      git pull -q --rebase -X theirs origin main || git rebase --abort 2>/dev/null
      git push -q origin HEAD:main && { ok=1; break; }; sleep $(( ${RETRY:-10} * n ))
    done
    [ $ok = 1 ] || { bad=1; git push -q origin "HEAD:refs/heads/unsaved-$(date +%s)" && echo "::error::could not join it with main, the work is in the branch unsaved-*"; }
  else bad=1; fi
else echo "::error::the work did not arrive"; bad=1; fi
if [ $bad = 0 ] && [ "$2" = success ]; then n=$(open "$STOPPED" .number) && { [ -z "$n" ] || gh issue close "$n"; } || bad=1   # so that the next stop is told again
else n=$(open "$STOPPED" .number); [ -n "$n" ] || gh issue create --title "$STOPPED" --body "The last run failed. Open the Actions page of this repository and look at the newest run of \"work\". This closes by itself when it works again." || bad=1; fi
if [ -s vault/OWNER.md ]; then   # one open issue, kept up to date: a new one every time is a mail every time
  if n=$(open "$ASK" .number) && old=$(open "$ASK" .body); then
    if [ -n "$n" ]; then [ "$(tr -d '\r' <<< "$old")" = "$(tr -d '\r' < vault/OWNER.md)" ] || gh issue edit "$n" --body-file vault/OWNER.md || bad=1
    elif [ "$before" != "$(sum)" ]; then gh issue create --title "$ASK" --body-file vault/OWNER.md || bad=1; fi
  else bad=1; fi
fi
exit $bad
