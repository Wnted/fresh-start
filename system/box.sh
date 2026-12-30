#!/usr/bin/env bash
# The wall. This computer has no GitHub key at all; another one saves the work. On top of that Claude runs as its own
# user "box" in /box/work: it can't see whose repository this is, change the pacer or become admin.
#   box.sh make FROM       fresh user folder with a copy of FROM
#   box.sh in CMD...       run CMD inside; the Claude key goes in only when BOX_TOKEN=1
#   box.sh save TO         copy the work to TO, without the closed parts
set -euo pipefail
CLOSED=(--exclude=.git --exclude=/.github --exclude=/system --exclude=/CLAUDE.md --exclude=/.claude --exclude=/.gitignore --exclude=/.mcp.json --exclude=node_modules --exclude=.venv --exclude=__pycache__)
clear_out() {   # nothing of the last round lives on
  for n in $(seq 50); do
    sudo pkill -KILL -u box 2>/dev/null || true; sleep 0.1
    ps -o stat= -u box 2>/dev/null | grep -qv '^Z' || return 0
  done; echo "::error::a program of the last round can't be stopped"; return 1
}
case "$1" in
  make)
    id box >/dev/null 2>&1 || sudo useradd --system --no-create-home --home-dir /box --shell /bin/bash box
    clear_out
    sudo chmod 700 "$HOME"; sudo chmod go-w /opt /usr/share /usr/local /usr/local/*   # GitHub leaves these open to every user
    sudo rm -rf /opt/system; sudo install -d -m 755 /opt/system
    sudo install -m 644 "$2/system/pace.py" "$2/system/settings.json" /opt/system/
    sudo rm -rf /box; sudo install -d -o box -g box -m 755 /box /box/work
    sudo rsync -a --exclude=.git --exclude=/.github --exclude=/system --chown=box:box "$2/" /box/work/ ;;
  in)
    shift
    # the key goes over stdin, not on the command line, where every user can read it
    { [ "${BOX_TOKEN:-}" = 1 ] && printf '%s\n' "$CLAUDE_CODE_OAUTH_TOKEN" || echo; } | sudo -u box env -i HOME=/box USER=box LANG=C.UTF-8 PATH="/usr/local/bin:/usr/bin:/bin:/box/.local/bin" \
      bash -c 'IFS= read -r t; [ -z "$t" ] || export CLAUDE_CODE_OAUTH_TOKEN="$t"; unset t; cd /box/work; exec "$@" </dev/null' _ "$@" ;;
  save)
    clear_out
    if sudo test -L /box/work || ! sudo test -d /box/work; then echo "::error::the work folder was replaced, not saved"; exit 1; fi
    big=$(cd / && sudo find /box/work -xdev -type f -size +20M -not -path '*/node_modules/*' -not -path '*/.venv/*' -not -path '*/.git/*' -printf '%P\n')
    sudo find /box/work -maxdepth 1 -type f -empty -delete   # empty placeholders of the sandbox
    if [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]; then   # others can read the folder: a file with the key in it never leaves
      printf '%s\n' "$CLAUDE_CODE_OAUTH_TOKEN" | sudo grep -rlZF -f /dev/stdin /box/work | sudo xargs -0r rm -fv -- | sed 's/^/::warning::had the key in it: /' || true
    fi
    # the same for other keys: a real one looks like this
    KEYS='-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40}|sk-ant-[A-Za-z0-9_-]{40}|sk_live_[A-Za-z0-9]{20}|AKIA[0-9A-Z]{16}|apify_api_[A-Za-z0-9]{30}|xox[baprs]-[A-Za-z0-9-]{20}'
    sudo grep -rlZE -e "$KEYS" /box/work --exclude-dir=node_modules --exclude-dir=.venv | sudo xargs -0r rm -fv -- | sed 's/^/::warning::had a key in it: /' || true
    # --max-size: a file that grew too big keeps its last saved copy
    sudo rsync -a --delete --max-size=20m --chmod=u+rwX --no-links --no-specials --no-devices "${CLOSED[@]}" --chown="$(id -un):$(id -gn)" /box/work/ "$2/"
    rm -f "$2/vault/TOO-BIG.md"
    [ -z "$big" ] || { echo "::warning::too big, not saved: $big"; mkdir -p "$2/vault"; printf '# Not saved: over 20 MB (an older, smaller copy stays if there was one)\n%s\n' "$big" > "$2/vault/TOO-BIG.md"; } ;;
esac
