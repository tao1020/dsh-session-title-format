# Main-line session titles

Repository: https://github.com/tao1020/dsh-session-title-format

A DeepSeek Harness bundle that replaces the shipped free-form session-title provider and formats every automatic title as:

```
[cdc]测试kafkachangefeed
```

- `[cdc]` — one short project label chosen from the conversation (repository, product component, or workstream).
- `测试kafkachangefeed` — the session's main line, in the user's language.

Titles carry **no number**. Earlier builds wrote a numeric prefix (`3-[cdc]…`); after this update the next automatic title drops it. Existing title events and session logs are never rewritten.

## How titles evolve

No new command is required. Continue the conversation as usual.

- A detail, acknowledgement, or clarification inside the same project does not replace the main line. A sidebar redesign followed by “restore folding” stays `[global-pins]侧栏与本地搜索优化`.
- If the automatic title became narrower than the earliest request, the next generation can widen it back to the main line.
- A title the earliest request already covers is not narrowed to a detail that request happens to mention.
- Changing only the project label while keeping the task is rejected; a real move changes the task and still needs three supporting messages.
- A move to another project or workstream is accepted only after at least three new human messages actually support the new task. Three unrelated follow-ups, or three messages about the same local detail, do not open the gate.
- Rename a session manually to keep your own title. DSH stops automatic updates for that session.
- Installing the plugin does not batch-rename old sessions.

Titles are deterministic: a stale number, a second bracket pair, quotes, emphasis, and code fences are removed before assembly. The final title stays within the service's 120-byte ceiling.

The title model sees a bounded selection of the earliest requests, representative middle turns, the newest turns, and the current title. Tool output and search indexes are not title inputs.

## Files

| File | Purpose |
| --- | --- |
| `index.js` | Provider registration, main-line prompt, model-output validation |
| `llm.js` | One auxiliary LLM call: route, deadline, stream assembly |
| `format.js` | Unnumbered title parsing and assembly, byte fitting |
| `context.js` | Bounded main-request/middle/recent input, injection framing |
| `stability.js` | Deterministic main-line protection and sustained-shift gate |
| `settings.js` | Host RPC controller for the title-model settings page |
| `client.js` | Settings tab: pick models from the session catalog and order them by priority |
| `cordis.patch.yml` | Disables the shipped provider, inserts this one |
| `test/` | `node --test` unit and simulated-regression tests |

## Install

Install the directory as a local bundle (`plugin_manager` `install_bundle`, or **Plugins** > **Add plugin**), then start a new session or send a message in an existing one. No extra dependencies are needed: the plugin imports nothing from DSH. Uninstall or disable the bundle to return to the shipped free-form titles.

## Configuration

`targetWords`, `targetCjkCharacters`, `maxInputBytes`, `maxOutputTokens`, `timeoutMs`, and `reasoningEffort` live in `cordis.patch.yml`. Defaults: `maxOutputTokens: 512`, `timeoutMs: 15000`, `reasoningEffort: off`.

`reasoningEffort` is one of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. It is applied only when the resolved route's model advertises that effort; a model without reasoning metadata keeps the provider default.

**Settings → Title models** configures the model priority list. The picker is populated from the same model catalog as the session model selector. Saved routes are persisted as `routes` in the plugin config:

```yaml
routes:
  - provider: dsh-opencode-go
    model: deepseek-v4.1-flash
  - provider: deepseek-account
    model: deepseek-flash
```

The title request tries routes in order. If a route is unavailable, its call fails, it times out, or its output is unusable, the next route is tried automatically. When the list is empty (the default), the title request uses the current session's model route. The legacy single `provider`/`model` configuration pair is still accepted and behaves like a one-entry list; saving from the settings page writes `routes` and removes those two fields.

The title request is logged once per generation as a `session/title-llm-request` event (retries and fallback routes reuse that record instead of duplicating the prompt and input). If every route fails, the error names each failed route, and each failed attempt plus the exhausted summary is appended to `~/.local/state/dsh-session-title-format/failures.log` (bounded, rotates at 256 KB).

Reasoning models may spend the entire small `maxOutputTokens` budget on reasoning and stop before writing a title. When a route ends with `max-tokens`, the plugin retries that same route once with a larger budget (at least 4096 tokens, capped at 8192) before moving to the next route; the 512 default avoids most first-attempt truncations on reasoning models.

There is **no number registry**: the plugin neither reads nor writes `~/.local/state/dsh-session-title-format/numbers.json`. A file left by an older build is kept untouched; deleting it is unnecessary.

See `docs/DETAIL.md` (Chinese) for the rules and limitations.

## Compatibility with older titles and logs

- Old numbered titles remain valid log data. When a session is titled again, the new title is unnumbered; no historical event is edited.
- After a manual rename, the provider is never called for that session, so the exact user title is kept.
- Builds before 0.1.1 wrote `source.kind = "dsh-session-title-format"` into `session/title-llm-request` events. DSH only accepts `dsh-session-title-llm` there, so those sessions refuse to load. `scripts/repair-session-logs.py` rewrites the source kind in every log under `~/.dsh/sessions` (keeping a `.orig-fix` copy), re-sorts rows by seq, and recreates a `job/registered` row dropped by a write race:

```bash
python3 scripts/repair-session-logs.py          # report only, exit 1 if repair needed
python3 scripts/repair-session-logs.py --apply  # rewrite the affected logs
```

Quit the app first; a running app keeps appending to the logs it has open.
