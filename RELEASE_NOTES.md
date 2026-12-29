# v0.6.0

- Keep the main task recognizable when the project badge is hidden. Update the current phase as the request changes without replacing manual titles.
- Cancel title generation when the plugin unloads or restarts. A stale provider cannot start a fallback request or return a late generated title. Existing route preferences and manual titles are unchanged.

# v0.5.0 — Native title model option, privacy and request limits

- With an empty priority list, opt in to the DSH session title model and its reasoning effort. This can send samples to a different provider and incur charges. Existing routes take priority. Without opt-in, an empty list still follows the session.
- If the native service is unavailable, pause title generation rather than changing providers. Disable both built-in title generators while this bundle handles titles.
- Redact selected model input, request events, current automatic titles, and failure logs within a fixed bound; reject sensitive or oversized model titles and try the next route. Manual titles stay untouched.
- Keep failure logs at mode `0600`, redact fields, and refuse symlinks and multiply linked files.
- Remove bidi controls, normalize full-width brackets, preserve plain `404`/version text, and cut the 120-byte title ceiling at grapheme boundaries.
- Fix main-line term support filtering, remove spread-based `Math.max` over long watermark lists, and deduplicate fresh sequence numbers.
- Enforce a hard deadline across `prepareCall`, stream reads, and stream cleanup; reject tool calls, excessive chunks, and oversized text; a late answer cannot overwrite fallback.
- Settings reject missing routes, preserve omitted reasoning effort, serialize saves, reject stale/aborted saves, and update live route state. The page adds filtering, pin-to-top, undo, and locks all mutation controls for read-only profiles and pending saves.
- The native option uses the DSH 0.4.0-rc.1 title service. The supported engine range is unchanged.

# v0.4.1 — DSH 0.4 compatibility

- Declare support for DeepSeek Harness 0.4.0-alpha.1 by extending `engines.dsh` to `^0.3.0-rc.4 || ^0.4.0-alpha.1`.
- No runtime code changes; all 83 automated tests pass against the installed DSH 0.4.0-alpha.1 host packages.

# v0.4.0 — Configurable reasoning effort and single title requests

- Add a configurable `reasoningEffort` (default `off`; one of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`). It is applied only when the route's model advertises that effort; a model without reasoning metadata keeps the provider default. Also selectable in **Settings → Title models**.
- Raise the default `maxOutputTokens` from 96 to 512 and shorten the default `timeoutMs` from 60000 to 15000, so reasoning models no longer fail once and retry every turn, and a stuck route is abandoned sooner.
- Log one `session/title-llm-request` per generation instead of one per attempted route; retries and fallbacks reuse the first record. Each failed route and an exhausted-routes summary are appended to `~/.local/state/dsh-session-title-format/failures.log` (rotated at 256 KB).
- Shorten the title system prompt while keeping its shape and stability rules.
- Block slow same-project drift: appending details the earliest request does not support no longer rewrites the title step by step.
- Add regression tests for effort selection, failure logging, single request logging, and slow-drift protection.

# v0.3.0 — Priority title models

- Add a **Title models** settings tab. Pick models from the same catalog as the session model selector; no manual provider or model typing.
- Configure an ordered priority list. Each title request tries model 1, falls back to model 2 when the first route is unavailable, fails, times out, or returns unusable output, and so on through the list.
- Save the list through DSH's config editor so it persists in the profile configuration; an empty list keeps the previous behavior of using the session's current model route.
- Log one `session/title-llm-request` event per attempted route, and report every attempted route if all of them fail.
- Retry a route once with a larger output budget (at least 4096 tokens) when a reasoning model reaches `max-tokens` before writing a title.

# v0.2.0 — Unnumbered main-line titles

- Drop workspace numbering entirely. Automatic titles are now `[<project>]<task>`: one stable project bracket plus the conversation's main line. The plugin no longer reads or writes a number registry; a `numbers.json` left by an older build stays on disk untouched.
- Keep local follow-ups from replacing the main line. Three messages about the same detail, or three unrelated follow-ups, do not open the title gate; only a main-request-supported recovery or a sustained move to another project with at least three supporting new messages updates it.
- Reject a project rename that keeps the task, and do not narrow a main line that the earliest request already covers just because that request mentions the detail. Recovery to a wider main-request-supported title remains available.
- Protect manual titles exactly, including a number the user typed. Continuing an old numbered session writes the next automatic title without the number; historical title events and session logs are not rewritten, and old logs remain loadable.
- Keep title input bounded: earliest requests, representative middle turns, newest turns, and the current title; middle turns are dropped first when the configured byte budget is tight. Tool output and search indexes are not title inputs.

Upgrade: restart Harness and continue a conversation that uses automatic titles. No log migration is needed; the old state file is left in place but unused.
