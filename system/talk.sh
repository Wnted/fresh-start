#!/usr/bin/env bash
# The line between the owner and the chats: one issue on GitHub. Only what the owner of this repository writes there gets in.
#   talk.sh read OUT         write the owner's new messages to OUT (no file when there are none); seen=ID goes to GITHUB_OUTPUT
#   talk.sh post TAR SEEN    make the issue if it isn't there; post vault/ANSWER.md out of the work as the answer to all up to SEEN
set -uo pipefail
TITLE="Talk to the system"; OWNER=${GH_REPO%%/*}; I="repos/$GH_REPO/issues"
try() { local o; for n in 1 2 3 4; do o=$("$@") && { printf '%s' "$o"; return 0; }; sleep $(( ${RETRY:-10} * n )); done; return 1; }
# made by this system or its owner: a stranger's issue with the same title doesn't count
issue() { try gh api "$I?state=all&sort=created&direction=asc&per_page=100" --jq "[.[]|select(.title==\"$TITLE\" and (.user.login==\"github-actions[bot]\" or .user.login==\"$OWNER\"))][0].number // empty"; }
n=$(issue) || { echo "::error::GitHub's issues can't be read"; exit 1; }
case "$1" in
  read)
    [ -n "$n" ] || exit 0
    count=$(try gh api "$I/$n" --jq .comments) || exit 1; last=$(( (count + 99) / 100 )); T=$(mktemp)
    for p in $(seq $last); do try gh api "$I/$n/comments?per_page=100&page=$p" --jq '.[]' >> "$T" || exit 1; done
    jq -rs --arg owner "$OWNER" '
      map(select(.user.login == $owner or .user.login == "github-actions[bot]")) | sort_by(.id) as $all
      | ([$all[] | select(.user.login != $owner) | .body | scan("<!-- read up to ([0-9]+) -->\\s*$") | .[0] | tonumber] | max // 0) as $seen
      | [$all[] | select(.user.login == $owner and .id > $seen)] as $new
      | def show: "## " + (if .user.login == $owner then "Owner" else "You" end) + ", " + .created_at + "\n" + (.body | gsub("<!-- read up to [0-9]+ -->"; "")) + "\n";
        if ($new | length) == 0 then empty else
        ($new[-1].id | tostring), "# New from the owner\n", ($new[] | show),
        (($all - $new)[-6:] | if length > 0 then "# Before that, already answered\n", (.[] | show) else empty end) end' "$T" > "$T.out" || exit 1
    [ -s "$T.out" ] || { echo "nothing new from the owner"; exit 0; }
    mkdir -p "$(dirname "$2")"; tail -n +2 "$T.out" > "$2"; echo "seen=$(head -1 "$T.out")" >> "${GITHUB_OUTPUT:-/dev/null}"; echo "the owner wrote something" ;;
  post)
    if [ -z "$n" ]; then
      gh issue create --title "$TITLE" --body "Write a new comment here (a change in an old one is not seen). The next chat that works reads it first and answers here. That can take a while: nothing is read while the usage pacer says wait. Only comments by the owner of this repository count. Everybody can read this page, so write nothing private." || exit 1; exit 0   # nobody can have written in it yet
    fi
    if [ -f "$2" ] && tar -tf "$2" | grep -xF ./vault/FROM-OWNER.md >/dev/null; then echo "::warning::not answered to the end, the next run gets the message again"; exit 0; fi
    A=$(mktemp); [ ! -f "$2" ] || tar -xOf "$2" ./vault/ANSWER.md 2>/dev/null | head -c 50000 | sed 's/<!--//g; s/@/@\xe2\x80\x8b/g' > "$A"   # nobody gets pinged
    grep -q '[^[:space:]]' "$A" || { [ -z "${3:-}" ] || echo "::warning::no answer yet, the next run gets the message again"; exit 0; }
    [ -n "${3:-}" ] || { echo "an answer, but the owner asked nothing: not posted"; exit 0; }
    printf '\n\n<!-- read up to %s -->' "$3" >> "$A"
    for k in 1 2 3 4; do gh api "$I/$n/comments" -F "body=@$A" --jq .html_url && exit 0
      sleep $(( ${RETRY:-10} * k )); since=$(date -u -d '-1 hour' +%FT%TZ)   # it may have arrived all the same: never twice
      there=$(gh api "$I/$n/comments?per_page=100&since=$since" --jq "[.[]|select(.user.login==\"github-actions[bot]\" and (.body|contains(\"<!-- read up to $3 -->\")))]|length") || there=0
      [ "${there:-0}" = 0 ] || exit 0
    done; echo "::error::the answer could not be posted, the next run gets the message again"; exit 1 ;;
esac
