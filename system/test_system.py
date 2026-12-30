#!/usr/bin/env python3
import json, os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(__file__))
import pace
NOW = 1_800_000_000.0
def r(week=10, five=10, gone=0.5, age=0): return {"at": NOW - age, "week": week, "five": five, "week_end": NOW + pace.WEEK * (1 - gone)}


class Pace(unittest.TestCase):
    def test_start(self):
        for want, x in ((True, r()), (False, r(week=60)), (True, r(week=50)), (False, r(five=86)), (False, r(week=96, gone=1)), (False, r(age=4000)), (False, None)):
            self.assertEqual(pace.verdict(x, NOW)[0], want, x)
    def test_headers(self):
        p = pace.PRE; x = pace.parse({p.title() + "7d-utilization": "0.25", p + "7d-reset": "1800000100", p + "5h-utilization": "0.5"}, NOW)
        self.assertEqual((x["week"], x["five"]), (25, 50))
    def test_retired_model(self):
        real, asked = pace.ask, []
        def ask(m, now): asked.append(m); return pace.parse({} if len(asked) < 2 else {pace.PRE + "7d-utilization": "0.1", pace.PRE + "7d-reset": "1", pace.PRE + "5h-utilization": "0.2"}, now)
        pace.ask = ask
        try: self.assertEqual(pace.read(NOW)["week"], 10); self.assertEqual(len(asked), 2)
        finally: pace.ask = real
    def test_stop_only_saving(self):
        def call(tool, **i): return pace.hook({"hook_event_name": "PreToolUse", "tool_name": tool, "cwd": "/box/work", "tool_input": i}, r(five=95), NOW)
        self.assertIsNone(call("Write", file_path="/box/work/vault/STATE.md")); self.assertTrue(call("Bash", command="ls"))
        self.assertTrue(call("Write", file_path="/box/work/vault/../x.py")); self.assertIsNone(pace.hook({"hook_event_name": "PreToolUse", "tool_name": "Bash"}, r(), NOW))
    def test_no_reading_stops(self):
        for x in (None, r(age=4000)): self.assertTrue(pace.hook({"hook_event_name": "PreToolUse", "tool_name": "Bash"}, x, NOW))
    def test_big(self):
        with tempfile.NamedTemporaryFile("w", suffix=".jsonl") as f:
            for n in (100, pace.BIG + 1): f.write(json.dumps({"type": "assistant", "message": {"usage": {"input_tokens": n}}}) + "\n")
            f.flush(); self.assertIn("too big", str(pace.hook({"hook_event_name": "PostToolUse", "transcript_path": f.name}, r(), NOW)))


if __name__ == "__main__": unittest.main()
