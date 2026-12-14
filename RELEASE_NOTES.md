# v0.2.0 — Unnumbered main-line titles

- Drop workspace numbering entirely. Automatic titles are now `[<project>]<task>`: one stable project bracket plus the conversation's main line. The plugin no longer reads or writes a number registry; a `numbers.json` left by an older build stays on disk untouched.
- Keep local follow-ups from replacing the main line. Three messages about the same detail, or three unrelated follow-ups, do not open the title gate; only a main-request-supported recovery or a sustained move to another project with at least three supporting new messages updates it.
- Reject a project rename that keeps the task, and do not narrow a main line that the earliest request already covers just because that request mentions the detail. Recovery to a wider main-request-supported title remains available.
- Protect manual titles exactly, including a number the user typed. Continuing an old numbered session writes the next automatic title without the number; historical title events and session logs are not rewritten, and old logs remain loadable.
- Keep title input bounded: earliest requests, representative middle turns, newest turns, and the current title; middle turns are dropped first when the configured byte budget is tight. Tool output and search indexes are not title inputs.

Upgrade: restart Harness and continue a conversation that uses automatic titles. No log migration is needed; the old state file is left in place but unused.
