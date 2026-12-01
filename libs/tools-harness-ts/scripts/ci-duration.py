"""Check hosted stage durations, including admission and runner queues."""
import json
import math
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone

HEADROOM_WARNING_FRACTION = 0.8


def load_budgets():
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ci-budgets.json")
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)["stages"]


def duration_table():
    stages = load_budgets()
    names = {"pr": "Verify PR", "health": "Health", "release": "Release", "nightly": "Verify Nightly"}
    return {
        label: (
            stages[stage]["workflows"][0]["file"],
            stages[stage]["targetSeconds"]["max"],
            stages[stage]["ceilingSeconds"],
        )
        for stage, label in names.items()
    }


WORKFLOW_DURATION_SECONDS = duration_table()

def eligible(stage, run):
    if stage == "Verify PR":
        return run["event"] == "pull_request"
    if stage == "Health":
        return run["event"] in ("schedule", "workflow_dispatch")
    if stage == "Release":
        return run["head_branch"] == "main" and run["display_title"] in (
            "Release · push", "Release · manual"
        )
    return run["display_title"] in (
        "Verify Nightly · schedule", "Verify Nightly · manual"
    )

def report(stage, runs, now):
    _, target, ceiling = WORKFLOW_DURATION_SECONDS[stage]
    missed = []
    successful_seconds = []
    over_target = passed = failed = cancelled = skipped = incomplete = 0
    for run in runs:
        if not eligible(stage, run):
            continue
        if run["status"] != "completed":
            incomplete += 1
        elif run["conclusion"] == "cancelled":
            cancelled += 1
        elif run["conclusion"] == "skipped":
            skipped += 1
        elif run["conclusion"] != "success":
            failed += 1
        start = datetime.fromisoformat(run["created_at"])
        end = datetime.fromisoformat(run["updated_at"]) if run["status"] == "completed" else now
        seconds = (end - start).total_seconds()
        if seconds < 0:
            raise ValueError(f"Invalid run timestamps for {run['html_url']}")
        if seconds > ceiling:
            missed.append(f"{run['html_url']} ({seconds:.0f}s, {run['conclusion'] or run['status']})")
        if seconds >= target:
            over_target += 1
        if run["conclusion"] == "success":
            passed += 1
            successful_seconds.append(seconds)
    if successful_seconds:
        successful_seconds.sort()
        for percentile in (50, 95, 99):
            rank = math.ceil(passed * percentile / 100)
            print(f"{stage} successful p{percentile}: {successful_seconds[rank - 1]:.0f}s (n={passed})")
        print(f"{stage} successful max: {successful_seconds[-1]:.0f}s (n={passed})")
        p95 = successful_seconds[math.ceil(passed * 95 / 100) - 1]
        if p95 > ceiling * HEADROOM_WARNING_FRACTION:
            print(f"::warning::{stage} p95 {p95:.0f}s is above {HEADROOM_WARNING_FRACTION:.0%} of its {ceiling}s ceiling; remove the bottleneck before it breaches")
    print(f"{stage}: {passed} successful, {failed} failed, {cancelled} cancelled, "
          f"{skipped} skipped, {incomplete} incomplete, {over_target} at or above "
          f"{target}s target, {len(missed)} over {ceiling}s ceiling")
    for line in missed:
        print(line)
    return len(missed)

def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    now = datetime.now(timezone.utc)
    since = (now - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    until = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    missed = 0
    for stage, (workflow, _, _) in WORKFLOW_DURATION_SECONDS.items():
        url = f"repos/{repo}/actions/workflows/{workflow}/runs?per_page=100&created={since}..{until}"
        pages = json.loads(subprocess.check_output(["gh", "api", "--paginate", "--slurp", url]))
        runs = [run for page in pages for run in page["workflow_runs"]]
        if len({run["id"] for run in runs}) < pages[0]["total_count"]:
            raise ValueError(f"Incomplete run history for {stage}")
        missed += report(stage, runs, now)
    return 1 if missed else 0

if __name__ == "__main__":
    sys.exit(main())
