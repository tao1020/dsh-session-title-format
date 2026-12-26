import assert from 'node:assert/strict'
import { chmodSync, existsSync, linkSync, mkdtempSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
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

test('new, existing, rotated logs are private and symlinks and hard links are refused', () => {
  const home = mkdtempSync(join(tmpdir(), 'title-private-'))
  const path = failureLogPath(home)
  assert.equal(logTitleFailure({ event: 'first' }, { home }), true)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  chmodSync(path, 0o644)
  assert.equal(logTitleFailure({ event: 'second' }, { home, maxBytes: 1 }), true)
  assert.equal(statSync(path).mode & 0o777, 0o600)
  assert.equal(statSync(`${path}.1`).mode & 0o777, 0o600)

  const target = join(home, 'target')
  writeFileSync(target, 'untouched')
  const link = join(home, 'link.log')
  symlinkSync(target, link)
  assert.equal(logTitleFailure({ event: 'denied' }, { path: link }), false)
  const hardLink = join(home, 'hard-link.log')
  linkSync(target, hardLink)
  const initialMode = statSync(target).mode
  assert.equal(logTitleFailure({ event: 'denied' }, { path: hardLink }), false)
  assert.equal(statSync(target).mode, initialMode)
  assert.equal(readFileSync(target, 'utf8'), 'untouched')
})

test('runtime secrets, URLs, paths, bidi, and long fields are redacted and bounded', () => {
  const home = mkdtempSync(join(tmpdir(), 'title-secret-'))
  const secret = ['synthetic', 'log', 'value'].join('-')
  assert.equal(logTitleFailure({
    event: 'route-failed',
    sessionId: '/Users/private/session id',
    provider: 'p',
    model: 'm',
    message: `password=${secret} Authorization: Bearer abcdef https://host/path\u202e ${'长'.repeat(900)}`,
    ignored: `not-written-${secret}`,
    attempts: Array.from({ length: 30 }, (_, index) => `token=${secret}-${index}`),
  }, { home }), true)
  const raw = readFileSync(failureLogPath(home), 'utf8')
  for (const value of [secret, 'abcdef', 'https://host/path', '/Users/private', '\u202e', 'ignored']) {
    assert.ok(!raw.includes(value))
  }
  const entry = JSON.parse(raw.trim())
  assert.equal(entry.message.includes('<redacted>'), true)
  assert.ok(entry.message.length <= 500)
  assert.equal(entry.attempts.length, 20)
  assert.ok(entry.attempts.every(item => item.length <= 256))
  assert.equal(existsSync(failureLogPath(home)), true)
})
