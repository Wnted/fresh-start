#!/usr/bin/env bash
# Saves for real into a throwaway repository, with a stand-in for GitHub's issues. Every line must hold.
set -uo pipefail; HERE=$(cd "$(dirname "$0")" && pwd); bad=0; export RETRY=0
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@t GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@t
new() {   # D/o = GitHub, D/r = the saving computer, D/w = the work, D/issues.json = the open issues
  export D=$(mktemp -d); mkdir -p "$D/bin" "$D/w/vault"; echo '[]' > "$D/issues.json"; : > "$D/log"
  cat > "$D/bin/gh" <<'G'
#!/usr/bin/env bash
echo "$2" >> "$D/log"; [ ! -e "$D/down" ] || exit 1
case "$2" in
  list) while [ $# -gt 0 ]; do [ "$1" = --jq ] && q=$2; shift; done; jq -r "$q" "$D/issues.json" ;;
  create) t=$4; [ "$5" = --body-file ] && b=$(cat "$6") || b=$6; jq --arg t "$t" --arg b "$b" '. + [{number: (length + 1), title: $t, body: $b}]' "$D/issues.json" > "$D/n" && cp "$D/n" "$D/issues.json" ;;
  edit) jq --argjson n "$3" --arg b "$(cat "$5")" 'map(if .number == $n then .body = $b else . end)' "$D/issues.json" > "$D/n" && cp "$D/n" "$D/issues.json" ;;
  close) jq --argjson n "$3" 'map(select(.number != $n))' "$D/issues.json" > "$D/n" && cp "$D/n" "$D/issues.json" ;;
esac
G
  chmod +x "$D/bin/gh"; git init -q --bare -b main "$D/o"; git clone -q "$D/o" "$D/r" 2>/dev/null
  mkdir "$D/r/vault"; cp -r "$HERE" "$D/r/system"; echo ask1 > "$D/r/vault/OWNER.md"; printf 'one\ntwo\nthree\n' > "$D/r/vault/STATE.md"
  (cd "$D/r" && git add -A && git commit -qm start && git push -q origin HEAD:main) 2>/dev/null; cp -a "$D/r/vault" "$D/w/"
}
save() { tar -cf "$D/w.tar" -C "$D/w" .; (cd "$D/r" && PATH=$D/bin:$PATH bash system/save.sh "${2:-$D/w.tar}" "$1") > "$D/out" 2>&1; }
other() { git clone -q "$D/o" "$D/x"; (cd "$D/x" && eval "$1" && git add -A && git commit -qm other && git push -q origin HEAD:main) 2>/dev/null; }
on() { git -C "$D/o" show "main:$1" 2>/dev/null; }
is() { if [ "$2" = "$3" ]; then echo "ok: $1"; else echo "BROKEN: $1: '$2' is not '$3'"; tail -5 "$D/out"; bad=1; fi; }

new; echo a > "$D/w/vault/a"; echo hi | tee "$D/w/vault/ANSWER.md" > "$D/w/vault/FROM-OWNER.md"; echo ask2 longer > "$D/w/vault/OWNER.md"; save success
is "good save" "$? $(on vault/a) $(jq -c 'map(.body)' "$D/issues.json")" '0 a ["ask2 longer"]'
is "the talk with the owner is not saved as files" "$(on vault/ANSWER.md)$(on vault/FROM-OWNER.md)" ""
echo ask3 > "$D/w/vault/OWNER.md"; save success; is "the same issue is kept up to date" "$(jq -c 'map(.body)' "$D/issues.json")" '["ask3"]'
: > "$D/log"; save success; is "nothing new, nobody told" "$(grep -cv list "$D/log")" 0
new; other "echo b > vault/b; sed -i 's/three/owner line/' vault/STATE.md"; echo a > "$D/w/vault/a"; sed -i 's/one/first line/' "$D/w/vault/STATE.md"; save success
is "what others pushed meanwhile stays" "$? $(on vault/a)$(on vault/b)" "0 ab"
new; other "sed -i 's/two/theirs/' vault/STATE.md"; sed -i 's/two/our own/' "$D/w/vault/STATE.md"; save success
is "same line: the work wins" "$? $(on vault/STATE.md | sed -n 2p)" "0 our own"
new; other "git rm -q vault/STATE.md"; echo more >> "$D/w/vault/STATE.md"; echo a > "$D/w/vault/a"; save success
is "can't be joined: kept in a branch, owner told" "$? $(git -C "$D/o" show "$(git -C "$D/o" branch --list 'unsaved-*' --format='%(refname:short)' | head -1):vault/a") $(jq length "$D/issues.json")" "1 a 1"
new; echo a > "$D/w/vault/a"; mv "$D/o" "$D/away"; (sleep 2; mv "$D/away" "$D/o") & RETRY=1 save success; is "GitHub away for a moment" "$? $(on vault/a)" "0 a"; wait
new; save success "$D/none.tar"; is "lost work is told" "$? $(jq -r '.[].title' "$D/issues.json")" "1 The money system stopped working"
new; save failure; save failure; is "a stop is told once" "$(jq length "$D/issues.json")" 1; save success; is "and closes when it works again" "$(jq length "$D/issues.json")" 0
save failure; is "so that the next stop is told" "$(jq length "$D/issues.json")" 1
new; echo ask2 longer > "$D/w/vault/OWNER.md"; echo '[{"number":1,"title":"Something only you can do","body":"ask1"}]' > "$D/issues.json"; touch "$D/down"; save success; mv "$D/down" "$D/up"; save success
is "issues away: told the next time" "$(jq -c 'map(.body)' "$D/issues.json")" '["ask2 longer"]'
[ $bad = 0 ] && echo "Saving works."; exit $bad
