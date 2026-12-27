import { appendFileSync, closeSync, constants, fchmodSync, fstatSync, mkdirSync, openSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { redact } from './privacy.js'

export const FAILURE_LOG_MAX_BYTES = 256 * 1024
const MAX_FIELD_CHARS = 500

export function failureLogPath(home = process.env.HOME || homedir()) {
  return join(home, '.local', 'state', 'dsh-session-title-format', 'failures.log')
}

function openPrivate(path) {
  const { O_APPEND, O_CREAT, O_WRONLY, O_NOFOLLOW, O_NONBLOCK } = constants
  const fd = openSync(path, O_APPEND | O_CREAT | O_WRONLY | O_NOFOLLOW | O_NONBLOCK, 0o600)
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('Unsafe failure log destination')
    if ((stat.mode & 0o777) !== 0o600) fchmodSync(fd, 0o600)
    return fd
  } catch (error) {
    closeSync(fd)
    throw error
  }
}

function failureRecord(entry) {
  const clean = { time: new Date().toISOString() }
  for (const key of ['event', 'sessionId', 'provider', 'model', 'reasoningEffort', 'code', 'message']) {
    if (typeof entry[key] === 'string') clean[key] = redact(entry[key]).slice(0, MAX_FIELD_CHARS)
  }
  if (Number.isSafeInteger(entry.maxTokens)) clean.maxTokens = entry.maxTokens
  if (Array.isArray(entry.attempts)) clean.attempts = entry.attempts.slice(0, 20).map(item => redact(item).slice(0, 256))
  return clean
}

export function logTitleFailure(entry, options = {}) {
  try {
    const path = options.path ?? failureLogPath(options.home)
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
    let fd = openPrivate(path)
    try {
      if (fstatSync(fd).size >= (options.maxBytes ?? FAILURE_LOG_MAX_BYTES)) {
        renameSync(path, `${path}.1`)
        const previous = fd
        fd = openPrivate(path)
        closeSync(previous)
      }
      appendFileSync(fd, `${JSON.stringify(failureRecord(entry))}\n`, 'utf8')
    } finally {
      closeSync(fd)
    }
    return true
  } catch {
    return false
  }
}
