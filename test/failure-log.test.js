import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { failureLogPath, logTitleFailure } from '../failure-log.js'

test('failure log path lives under the state directory', () => {
  assert.equal(failureLogPath('/home/x'), '/home/x/.local/state/dsh-session-title-format/failures.log')
})

test('a failure entry is appended as one bounded JSON line', () => {
  const home = mkdtempSync(join(tmpdir(), 'title-failure-'))
  assert.equal(logTitleFailure({
    event: 'route-failed',
    sessionId: 's1',
    provider: 'p',
    model: 'm',
    message: 'x'.repeat(900),
  }, { home }), true)
  const lines = readFileSync(failureLogPath(home), 'utf8').trim().split('\n')
  assert.equal(lines.length, 1)
  const entry = JSON.parse(lines[0])
  assert.equal(entry.event, 'route-failed')
  assert.equal(entry.sessionId, 's1')
  assert.equal(entry.message.length, 500)
  assert.equal(typeof entry.time, 'string')
})

test('a full log rotates to .1 before appending', () => {
  const home = mkdtempSync(join(tmpdir(), 'title-failure-'))
  const path = failureLogPath(home)
  logTitleFailure({ event: 'first' }, { home })
  assert.equal(logTitleFailure({ event: 'second' }, { home, maxBytes: 1 }), true)
  assert.equal(statSync(`${path}.1`).size > 0, true)
  const current = readFileSync(path, 'utf8').trim().split('\n')
  assert.equal(current.length, 1)
  assert.equal(JSON.parse(current[0]).event, 'second')
})

test('an unwritable destination does not throw', () => {
  const dir = mkdtempSync(join(tmpdir(), 'title-failure-'))
  const file = join(dir, 'as-file')
  writeFileSync(file, 'x')
  assert.equal(logTitleFailure({ event: 'x' }, { path: join(file, 'failures.log') }), false)
})
