"""Run retrieval-backed goldens and classify a Git diff without changing operator history."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

import app as domain


MAX_DIFF = 4 * 1024 * 1024


def git_diff(base, head):
    if not all(re.fullmatch(r"[0-9a-fA-F]{40}|[0-9a-fA-F]{64}", v or "") for v in (base, head)):
        raise ValueError("Two commit SHAs are required.")
    with tempfile.TemporaryFile() as out:
        subprocess.run(["git", "diff", "--no-ext-diff", "--no-textconv", "--unified=0",
                        base + "..." + head, "--"], check=True, stdout=out, timeout=60)
        if out.tell() > MAX_DIFF:
            raise ValueError("Diff exceeds the review budget; manual review required.")
        out.seek(0)
        return out.read().decode("utf-8", errors="replace")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--diff", type=Path, help="local unified diff fixture")
    group.add_argument("--golden-only", action="store_true")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as state:
        domain.EVAL_DB = str(Path(state) / "ci.sqlite3")
        run = domain.run_golden_regression_internal()
        print(json.dumps({k: run[k] for k in ("total","passed","failed","against_original_labels","relabeled","trap_count","trap_silence_rate")}))
        for row in run["items"]:
            if not row["passed"]:
                print(json.dumps(row,ensure_ascii=True))
        if run["failed"]:
            return 1
        if args.golden_only:
            return 0
        if args.diff:
            if args.diff.stat().st_size > MAX_DIFF:
                raise ValueError("Diff exceeds the review budget.")
            changes = args.diff.read_text(encoding="utf-8-sig")
        else:
            changes = git_diff(os.getenv("DARKOPS_BASE_SHA"), os.getenv("DARKOPS_HEAD_SHA"))
        if not changes.strip():
            print("No changed lines.")
            return 0
        if not any(line.startswith("diff --git ") for line in changes.splitlines()):
            raise ValueError("Expected a Git unified diff; manual review required.")
        result = domain.run_abstention_pipeline(changes, service="ENSAPIA", lang="KO", input_type="pr_diff")
        print(json.dumps({"decision": result["decision"], "risk_code": result.get("risk_code"),
                          "owner": (result.get("owner") or {}).get("code")}))
        return 0 if result["decision"] in ("AUTO_DRAFT_READY","SILENT_NOOP") else 1


if __name__ == "__main__":
    raise SystemExit(main())
