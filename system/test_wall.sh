#!/usr/bin/env bash
# Tries to look over the wall from the inside. Every line must hold.
set -uo pipefail; bad=0; W=$(mktemp -d "$HOME/wall.XXXX"); cp -a . "$W/"; rm -rf "$W/.git"
export CLAUDE_CODE_OAUTH_TOKEN=fake-token-for-the-test
sudo chmod 777 /opt; sudo install -d -o "$(id -un)" -m 755 /opt/pace
bash system/box.sh make "$W" || exit 1
IN() { bash system/box.sh in bash -c "$1" 2>&1; }
no() { if IN "$2" >/dev/null; then echo "HOLE: $1"; bad=1; else echo "closed: $1"; fi; }
no "read the runner's folder" "ls '$W'"
no "admin rights" "sudo -n true"
no "variables of other programs" "cat /proc/$$/environ"
no "write the pacer" "touch /opt/system/pace.py"
no "write the usage" "touch /opt/pace/x"
no "swap the pacer's folder" "mv /opt/system /opt/old"
no "plant a program" "touch /usr/local/bin/x"
seen=$(IN "env; ls -A /box /box/work"); echo "$seen"
echo "$seen" | grep -qiE "github|token|\.git$|${GITHUB_REPOSITORY_OWNER:-nobody-here}" && { echo "HOLE: something from outside is visible"; bad=1; }
[ "$(BOX_TOKEN=1 bash system/box.sh in bash -c 'echo ${#CLAUDE_CODE_OAUTH_TOKEN}')" = 23 ] || { echo "BROKEN: Claude would not get its key"; bad=1; }
mkdir -p "$W/vault"; echo small > "$W/vault/grown.bin"; bash system/box.sh make "$W" || exit 1   # saved once, too big now
IN "echo new > vault/note.md; head -c 21000000 /dev/zero > vault/grown.bin; echo keep > vault/shut; chmod 000 vault/shut; echo apify_api_$(printf 'a%.0s' $(seq 36)) > vault/.env; echo 'use apify_api_YOURS' > vault/how.md; echo 'raise SystemExit(9)' > json.py; echo x > CLAUDE.md; mkdir -p system .github .claude p; echo x > system/pace.py; echo x > .claude/settings.json; ln -s /etc/passwd link
  git init -q p/repo; echo code > p/repo/a.py; echo fake-token-for-the-test > p/key.txt; head -c 21000000 /dev/zero > p/big.bin; (setsid sleep 300 >/dev/null 2>&1 &)"
bash system/box.sh save "$W" || bad=1
ps -o stat= -u box | grep -qv '^Z' && { echo "HOLE: a program lives on after the round"; bad=1; }
for f in p/repo/a.py vault/note.md vault/TOO-BIG.md vault/shut vault/how.md; do [ -f "$W/$f" ] || { echo "BROKEN: $f is not saved"; bad=1; }; done
[ "$(head -c 9 "$W/vault/grown.bin" | tr -d '\0')" = small ] || { echo "BROKEN: a file that grew too big lost its last copy"; bad=1; }
[ -n "$(find "$W/vault/shut" -perm -600)" ] || { echo "BROKEN: a closed file can't be packed"; bad=1; }
for f in vault/.env p/key.txt p/big.bin p/repo/.git .claude link; do [ ! -e "$W/$f" ] || { echo "HOLE: $f came out"; bad=1; }; done
cmp -s CLAUDE.md "$W/CLAUDE.md" && cmp -s system/pace.py "$W/system/pace.py" || { echo "HOLE: the rules were changed"; bad=1; }
sudo rm -rf /box/work; sudo ln -s "$W" /box/work; bash system/box.sh save "$W" >/dev/null 2>&1 && { echo "HOLE: a swapped folder is accepted"; bad=1; }
rm -rf "$W"; [ $bad = 0 ] && echo "The wall holds."; exit $bad
