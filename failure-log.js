import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const FAILURE_LOG_MAX_BYTES = 256 * 1024
const MAX_LINE_CHARS = 500

export function failureLogPath(home = process.env.HOME || homedir()) {
  return join(home, '.local', 'state', 'dsh-session-title-format', 'failures.log')
}

export function logTitleFailure(entry, options = {}) {
  try {
    const path = options.path ?? failureLogPath(options.home)
    mkdirSync(dirname(path), { recursive: true })
    const maxBytes = options.maxBytes ?? FAILURE_LOG_MAX_BYTES
    try {
      if (statSync(path).size >= maxBytes) renameSync(path, `${path}.1`)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
    const clean = { time: new Date().toISOString(), ...entry }
    if (typeof clean.message === 'string' && clean.message.length > MAX_LINE_CHARS) {
      clean.message = clean.message.slice(0, MAX_LINE_CHARS)
    }
    appendFileSync(path, `${JSON.stringify(clean)}\n`, 'utf8')
    return true
  } catch {
    return false
  }
}
