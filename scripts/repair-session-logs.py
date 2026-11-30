#!/usr/bin/env python3
"""Check or repair DSH v4 session logs under ~/.dsh/sessions.

Two failure modes are handled:

1. session/title-llm-request events whose message source kind is not the
   canonical ``dsh-session-title-llm`` (older builds of this plugin wrote
   ``dsh-session-title-format``). DSH refuses to load such a log with
   ``SessionFormatError: session/title-llm-request messages do not represent
   messageSeqs``.
2. Row order / seq gaps left behind when an external writer replaced a log
   while the app was still appending. A missing ``job/registered`` row is
   reconstructed from the matching ``job/settled`` row; everything else is
   sorted by seq.

Usage:
    repair-session-logs.py [--apply] [--root DIR]

Without --apply nothing is written; the exit status reports whether any log
needs repair.
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

CANON = "dsh-session-title-llm"


def decompress(path):
    return subprocess.run(
        ["zstd", "-dc", path], capture_output=True, check=True
    ).stdout.decode("utf-8")


def compress(text):
    return subprocess.run(
        ["zstd", "-q", "-1", "-c"],
        input=text.encode("utf-8"),
        capture_output=True,
        check=True,
    ).stdout


def parse(raw):
    lines = [line for line in raw.split("\n") if line.strip()]
    if not lines:
        raise ValueError("empty log")
    header = json.loads(lines[0])
    rows = [json.loads(line) for line in lines[1:]]
    return header, rows


def canonicalize(rows):
    fixed = 0
    for row in rows:
        if row.get("type") != "session/title-llm-request":
            continue
        for message in (row.get("data") or {}).get("messages") or []:
            source = message.get("source") or {}
            if source.get("kind") != CANON:
                message["source"] = {"kind": CANON}
                fixed += 1
    return fixed


def rebuild_missing(rows):
    """Recreate job/registered rows that a write race dropped."""
    by_seq = {row["seq"]: row for row in rows if "seq" in row}
    added = 0
    for seq in range(max(by_seq) + 1):
        if seq in by_seq:
            continue
        nxt = by_seq.get(seq + 1)
        if nxt and nxt.get("type") == "job/settled":
            data = nxt["data"]
            by_seq[seq] = {
                "type": "job/registered",
                "seq": seq,
                "time": data["startedAt"],
                "data": {
                    "jobId": data["jobId"],
                    "owner": data["owner"],
                    "kind": data["kind"],
                    "label": data["label"],
                    "startedAt": data["startedAt"],
                    "toolCall": data["toolCall"],
                },
            }
            added += 1
    return list(by_seq.values()), added


def problems(rows):
    issues = []
    seqs = [row.get("seq") for row in rows]
    if any(seq is None for seq in seqs):
        issues.append("row without seq")
        return issues
    if seqs != list(range(len(seqs))):
        first = next(
            (i for i, seq in enumerate(seqs) if seq != i),
            None,
        )
        issues.append(f"seq order broken at row {first} (got {seqs[first]})")
    for row in rows:
        if row.get("type") != "session/title-llm-request":
            continue
        for message in (row.get("data") or {}).get("messages") or []:
            if (message.get("source") or {}).get("kind") != CANON:
                issues.append(f"seq {row['seq']} non-canonical source")
                break
    return issues


def rewrite(path, header, rows):
    body = (
        json.dumps(header, ensure_ascii=False, separators=(",", ":"))
        + "\n"
        + "\n".join(
            json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in rows
        )
        + "\n"
    )
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(compress(body))
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def iter_logs(root):
    for workspace in sorted(os.listdir(root)):
        workspace_dir = os.path.join(root, workspace)
        if not os.path.isdir(workspace_dir):
            continue
        for session in sorted(os.listdir(workspace_dir)):
            session_dir = os.path.join(workspace_dir, session)
            log = os.path.join(session_dir, "session.v4.jsonl.zstd")
            if os.path.isfile(log):
                yield log


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument(
        "--root", default=os.path.expanduser("~/.dsh/sessions")
    )
    args = parser.parse_args()

    dirty = 0
    for log in iter_logs(args.root):
        try:
            header, rows = parse(decompress(log))
        except (subprocess.CalledProcessError, ValueError) as error:
            print(f"SKIP {log}: {error}")
            dirty += 1
            continue
        source_fixes = canonicalize(rows)
        rows, added = rebuild_missing(rows)
        rows.sort(key=lambda row: row["seq"])
        issues = problems(rows)
        if not source_fixes and not added and not issues:
            continue
        dirty += 1
        name = os.path.basename(os.path.dirname(log))
        print(
            f"{name}: sources={source_fixes} rebuilt={added} "
            f"remaining={issues or 'none'}"
        )
        if args.apply:
            if not os.path.exists(log + ".orig-fix"):
                subprocess.run(["cp", "-p", log, log + ".orig-fix"], check=True)
            rewrite(log, header, rows)
            _, after = parse(decompress(log))
            left = problems(after)
            print(f"  rewritten; remaining={left or 'none'}")
            if left:
                dirty += 0
    print(f"logs needing repair: {dirty}")
    return 0 if (dirty == 0 or args.apply) else 1


if __name__ == "__main__":
    sys.exit(main())
