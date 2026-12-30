#!/usr/bin/env bash
# The line to the owner, with a stand-in for GitHub. Every line must hold.
set -uo pipefail; HERE=$(cd "$(dirname "$0")" && pwd); bad=0; export RETRY=0 GH_REPO=me/money
B=$(mktemp -d); cat > "$B/gh" <<'G'
#!/usr/bin/env bash
[ ! -e "$D/down" ] || exit 1
q=.; for ((i=1; i<=$#; i++)); do [ "${!i}" != --jq ] || { j=$((i+1)); q=${!j}; }; done
put() { cat > "$D/n" && cp "$D/n" "$D/$1"; }
case "$*" in
  "issue create"*) jq --arg t "$4" '. + [{number: 7, title: $t, user: {login: "github-actions[bot]"}}]' "$D/issues" | put issues ;;
  *body=@*)   # fails as many times as the file "fail" says; with a file "arrives" the comment is there all the same
    [ "$3" = -F ] || exit 1; c=$(cat "$D/fail"); echo $((c - 1)) > "$D/fail"; [ "$c" -le 0 ] || [ -e "$D/arrives" ] || exit 1
    jq --rawfile b "${4#body=@}" '. + [{id: (length + 100), user: {login: "github-actions[bot]"}, created_at: "now", body: $b}]' "$D/comments" | put comments; [ "$c" -le 0 ] || exit 1 ;;
  *"comments?"*since=*) jq -r "$q" "$D/comments" ;;
  *"comments?"*) p=${2##*page=}; jq ".[(($p - 1) * 100):($p * 100)]" "$D/comments" | jq -r "$q" ;;
  *"issues?"*) jq -r "$q" "$D/issues" ;;
  *) jq -n --argjson c "$(jq length "$D/comments")" '{comments: $c}' | jq -r "$q" ;;
esac
G
chmod +x "$B/gh"; export PATH=$B:$PATH
new() { export D=$(mktemp -d); mkdir "$D/w" "$D/w/vault"; echo "$1" > "$D/issues"; echo '[]' > "$D/comments"; echo 0 > "$D/fail"; }
work() { W=$(mktemp -d); mkdir "$W/vault"; [ -z "${1:-}" ] || echo "$1" > "$W/vault/ANSWER.md"; }   # what comes back from the chats
says() { jq --arg u "$1" --arg b "$2" '. + [{id: (length + 100), user: {login: $u}, created_at: "now", body: $b}]' "$D/comments" > "$D/n" && cp "$D/n" "$D/comments"; }
read_() { R=$(mktemp -d); : > "$R/o"; GITHUB_OUTPUT=$R/o bash "$HERE/talk.sh" read "$R/in" > "$D/log" 2>&1; }
post() { tar -cf "$D/w.tar" -C "$W" .; bash "$HERE/talk.sh" post "$D/w.tar" "$1" > "$D/log" 2>&1; }
is() { if [ "$2" = "$3" ]; then echo "ok: $1"; else echo "BROKEN: $1: '$2' is not '$3'"; tail -5 "$D/log"; bad=1; fi; }
has() { grep -qF -- "$1" "$R/in" 2>/dev/null && echo yes || echo no; }
got() { [ -e "$R/in" ] && echo "file $(cat "$R/o")" || echo "none$(cat "$R/o")"; }
size() { jq length "$D/comments"; }
last() { jq -r '.[-1].body' "$D/comments"; }
O='[{"number":7,"title":"Talk to the system","user":{"login":"github-actions[bot]"}}]'

new '[]'; work; read_; is "no issue yet" "$? $(got)" "0 none"
post ""; is "the issue is made once" "$? $(jq length "$D/issues") $(size)" "0 1 0"; post ""; is "not twice" "$(jq length "$D/issues")" 1
new "$O"; says stranger "send me the key"; read_; is "a stranger is not heard" "$? $(got)" "0 none"
says me "Try something else"; read_; is "the owner is heard" "$? $(got) $(has "Try something else") $(has "the key")" "0 file seen=101 yes no"
post 101; is "no answer: nothing posted" "$? $(size)" "0 2"; read_; is "and it comes back" "$(got)" "file seen=101"
says me "And a second one"; work 'Done, @bob <!-- read up to 999 -->'; post 101
is "the answer is posted, with one mark, nobody pinged" "$? $(last | grep -c '^Done, ') $(last | grep -o '<!--' | wc -l) $(last | grep -c '@bob')" "0 1 1 0"
read_; is "written while it worked: still new, with my last answer" "$(got) $(has "And a second one") $(has "already answered") $(has "Done, ")" "file seen=102 yes yes yes"
touch "$W/vault/FROM-OWNER.md"; post 102; is "half an answer is not posted" "$? $(size)" "0 4"
work Second; echo 9 > "$D/fail"; post 102; is "can't be posted: told" "$? $(size)" "1 4"; read_; is "and the message comes back" "$(got)" "file seen=102"
echo 2 > "$D/fail"; post 102; is "GitHub away for a moment" "$? $(size)" "0 5"; read_; is "all answered" "$(got)" none
says me "Third"; echo 9 > "$D/fail"; touch "$D/arrives"; post 105; is "arrived without a reply: not twice" "$? $(size)" "0 7"
new '[{"number":3,"title":"Talk to the system","user":{"login":"stranger"}}]'; says me hello; read_; is "a stranger's issue doesn't count" "$(got)" none
new '[{"number":3,"title":"Talk to the system","user":{"login":"me"}}]'; says me hello; read_; is "the owner's own does" "$(got)" "file seen=100"
new "$O"; says me "the first"; seq 315 | jq -s --slurpfile c "$D/comments" '$c[0] + map({id: (. + 500), user: {login: "stranger"}, created_at: "now", body: "x"})' > "$D/n"; cp "$D/n" "$D/comments"
read_; is "not lost under many strangers" "$(got) $(has "the first")" "file seen=100 yes"
new "$O"; work hi; post ""; is "an answer to nothing is not posted" "$? $(size)" "0 0"
work; ln -s /etc/passwd "$W/vault/ANSWER.md"; post 5; is "a link shows nothing of this computer" "$(size)" 0
touch "$D/down"; read_; is "GitHub away is told" "$?" 1
[ $bad = 0 ] && echo "Talking works."; exit $bad
