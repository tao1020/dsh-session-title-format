/** Bound work before regexes or Unicode expansion. Never log matched values. */
const SCAN_LIMIT = 8192
const MASK = '<redacted>'
const secretName = /(?:[\w-]{0,64}(?:token|password|passwd|secret|api[_ -]?key|access[_ -]?key(?:id)?|secret[_ -]?key|signature)|密码|密钥|令牌)/u
const blockStart = new RegExp(String.raw`(?:${secretName.source}|authorization|(?:set-)?cookie)["']?\s*[:=：]\s*[|>][1-9+-]{0,2}\s*(?:#.*)?$`, 'iu')

// Mask indented YAML scalars, not the next unindented user request.
function maskBlocks(text) {
  if (!/[|>]/u.test(text)) return text
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const match = blockStart.exec(line)
    if (!match) continue
    const indent = line.length - line.trimStart().length
    lines[i] = line.slice(0, match.index) + MASK
    while (i + 1 < lines.length) {
      const next = lines[i + 1]
      if (next.trim() && next.length - next.trimStart().length <= indent) break
      lines[++i] = ''
    }
  }
  return lines.join('\n')
}

const patterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/giu,
  /--(?:password|passwd|token|api[-_]key|secret|user|proxy-user|access[-_]token)(?:\s+|=)[^\n]+/giu,
  /(?:^|\s)-u(?:[ \t]+|=)?["']?[^\s:]+:[^\n]+/gu,
  /(?:https?|ftp|ssh|postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?):\/\/[^\s<>"']+/giu,
  /(?:authorization|(?:set-)?cookie)["']?\s*[:=：]\s*(?:(?:basic|bearer)[ \t]*\n[ \t]*)?[^\n]+(?:\n[ \t]+[^\n]*)*/giu,
  /\bbearer\s+[\w.+/=~-]+/giu,
  new RegExp(String.raw`${secretName.source}["']?\s*[:=：]\s*(?:"(?:\\.|[^"\\])*(?:"|$)|'[^']*(?:'|$)|[^\s,;]+)`, 'giu'),
  /(?<![a-zA-Z0-9_])(?:sk-|gh[pousr]_|github_pat_|glpat-|xox[baprs]-)[\w-]{6,}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+/gu,
  /[\w.%+-]{1,128}@[\w.-]+\.[a-z]{2,}/giu,
  /(?:\/Users\/|\/home\/|[a-z]:[\\/]Users[\\/])[^\s/\\]+/giu,
]

export function boundedText(text) {
  return String(text ?? '').slice(0, SCAN_LIMIT).toWellFormed().replace(/\p{Bidi_Control}|[\u200b\ufeff]/gu, '')
}

export function redact(text) {
  let value = maskBlocks(boundedText(text).replace(/\r\n?|\u2028|\u2029/gu, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/gu, ''))
  for (const pattern of patterns) value = value.replace(pattern, MASK)
  // A standalone Basic value encodes user:password. Do not reject ordinary English titles.
  value = value.replace(/\bbasic\s+([a-z0-9+/]+={0,2})/giu, (match, token) =>
    token.endsWith('=') || Buffer.from(token, 'base64').includes(0x3a) ? MASK : match)
  return value.replace(/[\p{Cc}\s]+/gu, ' ').trim()
}

export function unsafeTitle(text) {
  return text.length > SCAN_LIMIT || redact(text).includes(MASK)
}
