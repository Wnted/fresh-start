#!/usr/bin/env python3
"""Usage pacer, outside Claude. 95% of the week spread evenly, never over 95% of a 5-hour window.
  pace.py read FILE   take a reading (one 1-token call) and write it to FILE; needs CLAUDE_CODE_OAUTH_TOKEN
  pace.py start FILE  exit 0 when a new round may start
  pace.py hook FILE   hook inside a round: stops the work at 95%, and says when the chat is too big"""
import json, os, sys, time, urllib.error, urllib.request
CAP, NEAR, AHEAD, WEEK, OLD, BIG = 95, 85, 5, 7 * 86400, 1800, 120_000
MODELS = "claude-haiku-4-5", "claude-haiku-5-5", "claude-sonnet-5-6"   # the next one when one is retired
PRE = "anthropic-ratelimit-unified-"


def parse(h, now):
    h = {k.lower(): v for k, v in h.items()}
    return {"at": now, "week": float(h[PRE + "7d-utilization"]) * 100, "week_end": float(h[PRE + "7d-reset"]), "five": float(h[PRE + "5h-utilization"]) * 100}


def read(now):
    for m in MODELS:
        try: return ask(m, now)
        except Exception as e: last = e
    raise last


def ask(model, now):
    body = {"model": model, "max_tokens": 1, "system": "You are Claude Code, Anthropic's official CLI for Claude.", "messages": [{"role": "user", "content": "hi"}]}
    q = urllib.request.Request("https://api.anthropic.com/v1/messages", json.dumps(body).encode(), {
        "Authorization": "Bearer " + os.environ["CLAUDE_CODE_OAUTH_TOKEN"], "anthropic-beta": "oauth-2025-04-20", "anthropic-version": "2023-06-01", "content-type": "application/json"})
    try: h = urllib.request.urlopen(q, timeout=30).headers
    except urllib.error.HTTPError as e: h = e.headers   # a full window answers 429, with the numbers
    return parse(h, now)


def verdict(r, now):
    """(may a round start, must the work stop, text)"""
    if not r or now - r["at"] > OLD: return False, True, "no fresh usage reading"
    line = CAP * min(max(1 - (r["week_end"] - now) / WEEK, 0), 1)
    text = f"week {r['week']:.0f}% (even line {line:.0f}%), 5-hour window {r['five']:.0f}%"
    stop = r["week"] >= CAP or r["five"] >= CAP
    return not stop and r["five"] < NEAR and r["week"] < line + AHEAD, stop, text


def load(f):
    try: return json.load(open(f))
    except (OSError, ValueError): return None


def size(path):
    n = 0
    try:
        with open(path, encoding="utf-8", errors="ignore") as t: lines = [l for l in t if '"usage"' in l]
        for l in lines:
                try: u = json.loads(l).get("message", {}).get("usage") or {}
                except (ValueError, AttributeError): continue
                n = sum(u.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens", "output_tokens")) or n
    except OSError: pass
    return n


def hook(e, r, now):
    _, stop, text = verdict(r, now)
    if e.get("hook_event_name") == "PreToolUse":
        file = os.path.normpath(os.path.join(e.get("cwd") or "/", str((e.get("tool_input") or {}).get("file_path", ""))))
        if stop and not (e.get("tool_name") in ("Read", "Write", "Edit") and "/vault/" in file):
            return {"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": f"Pacer: STOP, {text}. Only update vault/STATE.md, then end."}}
    elif size(e.get("transcript_path", "")) > BIG:
        return {"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": "This chat is too big and every step reads all of it again. Finish the step you are on, bring vault/STATE.md up to date and end. A fresh chat goes on from there."}}


if __name__ == "__main__":
    cmd, f, now = sys.argv[1], sys.argv[2], time.time()
    if cmd == "read":
        try: r = read(now)
        except Exception as e: print("pacer: reading failed:", type(e).__name__, e); sys.exit(1)
        with open(f + ".new", "w") as o: json.dump(r, o)
        os.chmod(f + ".new", 0o644); os.replace(f + ".new", f)
    elif cmd == "start":
        go, _, text = verdict(load(f), now); print("pacer:", "GO" if go else "WAIT", text); sys.exit(0 if go else 1)
    elif cmd == "hook":
        out = hook(json.load(sys.stdin), load(f), now)
        if out: print(json.dumps(out))
