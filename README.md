# Main-line session titles

**Before running a command, check whether it only reports or changes files.** The log repair command with `--apply` rewrites local session logs.

Repository: https://github.com/tao1020/dsh-session-title-format

A DeepSeek Harness bundle that replaces the shipped free-form session-title provider. Automatic titles put the distinguishing subject first, so you can skip the project label and still tell similar conversations apart:

```
[cdc]Kafka 同步 · 排查延迟
[billing]月账单 · 排查延迟
```

- `[cdc]` — one short project label (repository, product component, or workstream).
- `Kafka 同步` — the feature, symptom, target, or key ticket ID that identifies the work. If the project name is the only clue, it can also appear here.
- `排查延迟` — the current major phase, not a running log. A single clear phrase needs no separator. The plugin accepts older one-phrase titles without forcing a rewrite.

Titles carry **no number**. Earlier builds wrote a numeric prefix (`3-[cdc]…`); after this update the next automatic title drops it. Existing title events and session logs are never rewritten.

## How titles evolve

On each human prompt, keep the mission before the dot and reconsider the phase after it. For example, `[app]APP 建设 · 前端` can become `[app]APP 建设 · 后端` on one explicit request. The latest fresh message must support the proposed phase; synonyms without enough word overlap can delay a change.

- A detail, acknowledgement, or clarification inside the same project does not replace the main line. A sidebar redesign followed by “restore folding” stays `[global-pins]侧栏与本地搜索优化`.
- If the automatic title became narrower than the earliest request, the next generation can widen it back to the main line.
- A title the earliest request already covers is not narrowed to a detail that request happens to mention.
- Changing only the project label while keeping the task is rejected; a real move changes the task and still needs three supporting messages.
- A move to another project or workstream is accepted only after at least three new human messages actually support the new task. Three unrelated follow-ups, or three messages about the same local detail, do not open the gate.
- Rename a session manually to keep your own title. DSH stops automatic updates for that session.
- Installing the plugin does not batch-rename old sessions.

The model picks the wording; the formatter removes a stale list number, a second bracket pair, quotes, emphasis, and code fences. Full-width brackets are normalized, and plain content such as `404`, versions, or years is not treated as a list number. The final title stays within the service's 120-byte ceiling, cut at grapheme boundaries so combining marks, flags, and emoji are not split. Bidi controls and dangling separators are removed.

The title model sees a bounded selection of the earliest requests, representative middle turns, the newest turns, and the current title. Tool output and search indexes are not title inputs. Selected messages and the current title are redacted within a fixed bound before the model or request log sees them; common credentials, credential-bearing URLs, user-home paths, email addresses, control characters, and bidi controls are masked or removed. This is a best-effort heuristic, not a guarantee for arbitrary secret formats. Sensitive or oversized model output is refused and the next route is tried. Manual titles are returned unchanged without calling a model.

## Files

| File | Purpose |
| --- | --- |
| `index.js` | Provider registration, main-line prompt, model-output validation |
| `llm.js` | One auxiliary LLM call: route, deadline, stream assembly |
| `format.js` | Unnumbered title parsing and assembly, byte fitting |
| `context.js` | Bounded main-request/middle/recent input, injection framing |
| `stability.js` | Deterministic main-line protection and sustained-shift gate |
| `privacy.js` | Bounded, shared redaction and unsafe output detection |
| `settings.js` | Host RPC controller for the title-model settings page |
| `client.js` | Settings tab: filter and pick models, change priority, undo, and save |
| `cordis.patch.yml` | Disables the shipped provider, inserts this one |
| `test/` | `node --test` unit and simulated-regression tests |

## Install

Install the directory as a local bundle (`plugin_manager` `install_bundle`, or **Plugins** > **Add plugin**), then start a new session or send a message in an existing one. No extra dependencies are needed. Native title routing optionally uses the host’s public title helper. Uninstall or disable the bundle to return to the shipped free-form titles.

## Configuration

`targetWords`, `targetCjkCharacters`, `maxInputBytes`, `maxOutputTokens`, `timeoutMs`, and `reasoningEffort` live in `cordis.patch.yml`. Defaults: `maxOutputTokens: 512`, `timeoutMs: 15000`, `reasoningEffort: off`.

`reasoningEffort` is one of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. It is applied only when the resolved route's model advertises that effort; a model without reasoning metadata keeps the provider default.

**Settings → Title models** configures the model priority list. The picker is populated from the same model catalog as the session model selector. You can filter by provider or model name/ID, pin a model to the top, undo unsaved edits, and save. A read-only profile disables every mutation control; a save in progress locks them until it finishes. A failed save offers reload. Saved routes are persisted as `routes` in the plugin config:

```yaml
routes:
  - provider: dsh-opencode-go
    model: deepseek-v4.1-flash
  - provider: deepseek-account
    model: deepseek-flash
```

The title request tries routes in order. If a route is unavailable, its call fails, it times out, its stream uses tools, exceeds output bounds, or its title is unusable or sensitive, the next route is tried automatically. The request deadline is enforced independently of provider cooperation: a stalled `prepareCall`, stalled stream, or stalled cleanup cannot hold the title flow until that provider answers, and a late answer cannot replace a fallback result. When the list is empty (the default), the title request uses the current session's model route. The legacy single `provider`/`model` configuration pair is still accepted and behaves like a one-entry list; saving from the settings page writes `routes` and removes those two fields.

**Optional DSH routing (0.4.0-rc.1):** With an empty priority list, check **Use the DSH session title model and reasoning effort** and save to opt in (`useNativeTitleModel: true`). This authorizes DSH’s session-title policy, including Automatic, to send the sampled conversation to another provider and incur charges. Configure the task in plugin settings and the shared default under Models. The native task controls effort instead of the plugin selector. Reset and save to follow the session again. Adding a custom route clears the opt-in; configured routes and legacy pairs always win. If the title preference row (`auxiliary-model-session-title`) is missing or disabled, DSH uses its shared auxiliary policy, which may select a different provider. This differs from losing the auxiliary service itself: if the service or binding is unavailable, native generation pauses rather than switching to the session model. Uncheck the option and save to resume with the session model. Native resolution and call errors never trigger plugin fallback.

DSH allows one title provider. The bundle patch disables the default first-prompt generator (`session-title-llm`) and the experimental generator (`optional-session-title-all-prompts`) if present. Later patches must not enable another generator. The plugin does not change the host’s auxiliary preferences.

The first prepared request in a generation logs a `session/title-llm-request` event. Retries and fallback routes do not duplicate it. The event includes redacted input and the provider/model identity, not private route extensions. The plugin filters common credential flags, folded headers and indented YAML secrets. This is a heuristic: never put secrets in titles. Failed routes and the exhausted summary go to `~/.local/state/dsh-session-title-format/failures.log` (bounded fields, redacted, rotates at 256 KB, mode `0600`; symlinks and multiply linked files are refused).

Settings saves include an optimistic snapshot: a missing `routes` field is rejected instead of clearing the list, omitted reasoning effort keeps its current value, and concurrent saves return busy. The editor checks the snapshot and cancellation again before changing the config. Only the new plugin activation binds the native task, never the editor callback. Cancellation cannot undo a committed change. An incomplete or mismatched response keeps the draft for verification.

Reasoning models may spend the entire small `maxOutputTokens` budget on reasoning and stop before writing a title. When a route ends with `max-tokens`, the plugin retries that same route once with a larger budget (at least 4096 tokens, capped at 8192) before moving to the next route; the 512 default avoids most first-attempt truncations on reasoning models.

There is **no number registry**: the plugin neither reads nor writes `~/.local/state/dsh-session-title-format/numbers.json`. A file left by an older build is kept untouched; deleting it is unnecessary.

See `docs/DETAIL.md` (Chinese) for the rules and limitations.

## Compatibility with DSH 0.4.0-alpha.2

The supported engine range remains `^0.3.0-rc.4 || ^0.4.0-alpha.1`; no DSH version was hard-coded or forced. The runtime is checked against the installed 0.4.0-alpha.2 package: `ctx.llm.prepareCall(config, signal, configure)` still returns a single-use freeze-safe stream call, `session/title-llm-request` still requires source kind `dsh-session-title-llm`, and `ctx.remote.models.catalog()` remains the settings catalog API. The dotted `remote.models` injection key is retained for compatibility because 0.4.0-alpha.2 still accepts it while property access remains `ctx.remote.models`; the built-in client uses `remote:models`, which is an alpha.1 Cordis key rename, not a required change to this plugin's provider contract. No host package or profile configuration is modified.

## Compatibility with older titles and logs

- Old numbered titles remain valid log data. When a session is titled again, the new title is unnumbered; no historical event is edited.
- After a manual rename, the provider is never called for that session, so the exact user title is kept.
- Builds before 0.1.1 wrote `source.kind = "dsh-session-title-format"` into `session/title-llm-request` events. DSH only accepts `dsh-session-title-llm` there, so those sessions refuse to load. `scripts/repair-session-logs.py` rewrites the source kind in every log under `~/.dsh/sessions` (keeping a `.orig-fix` copy), re-sorts rows by seq, and recreates a `job/registered` row dropped by a write race:

Quit the app first. Check the report without changing files (exit 1 means a repair is needed):

```bash
python3 scripts/repair-session-logs.py
```

Only after checking the report, rewrite affected logs. Restore the `.orig-fix` copies to undo the repair while DSH is closed.

```bash
python3 scripts/repair-session-logs.py --apply
```
