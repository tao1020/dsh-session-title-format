/** Deterministically construct unnumbered `[<component>]<task>` session titles. */
import { boundedText } from './privacy.js'

export const MAX_TITLE_BYTES = 120
export const PLACEHOLDER_COMPONENT = '其他'
export const TASK_SEPARATOR = ' · '
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const EDGE_QUOTES = /^[`"'“”‘’「」『』*]+|[`"'“”‘’「」『』*]+$/gu
const LEGACY_NUMBER = /^\d+\s*[-–—:：.、]?\s*(?=\[)/u
const LIST_NUMBER = /^\d{1,2}\s*[-–—:：、]|^\d{1,2}\.\s+/u
const BRACKET = /\[([^\[\]]+)\]/u
const LEADING_SEPARATORS = /^[\s\-–—:：,，;；、.。)）·｜|]+/u
const TRAILING_SEPARATORS = /[\s\-–—:：,，;；、·｜|]+$/u

/** Never split a combining sequence, flag or family emoji at either boundary. */
function fit(text, limit, bytes) {
  let result = ''
  for (const { segment } of graphemes.segment(text)) {
    bytes -= Buffer.byteLength(segment)
    if (bytes < 0 || limit-- === 0) break
    result += segment
  }
  return result.trim()
}

function firstMeaningfulLine(output) {
  const line = boundedText(output).split(/[\r\n\u2028\u2029]/u)
    .map(item => item.trim()).find(item => item && !item.startsWith('```')) ?? ''
  let text = line.replace(/[\p{Cc}\s]+/gu, ' ').replace(/[【［]/gu, '[').replace(/[】］]/gu, ']')
  for (let round = 0; round < 3; round += 1) {
    const next = text.replace(EDGE_QUOTES, '').trim()
    if (next === text) break
    text = next
  }
  return text
}

/** Bare numbers can be status codes or versions; only strip clear list markers. */
export function parseTitleParts(output) {
  const line = firstMeaningfulLine(output).replace(LEGACY_NUMBER, '').replace(LIST_NUMBER, '').trim()
  const bracket = BRACKET.exec(line)
  const component = fit(bracket?.[1].trim() ?? '', 24, 96) || PLACEHOLDER_COMPONENT
  const rest = bracket?.index === 0
    ? line.slice(bracket[0].length).replace(/^(?:\s*\[[^\[\]]+\])+/u, '')
    : line.replace(BRACKET, ' ')
  // Accept common model variants without splitting names like 让·雷诺 or code like A|B.
  const cleaned = rest.replace(/[[\]{}]/gu, '').replaceAll('｜', TASK_SEPARATOR)
    .replace(/\s+/gu, ' ').replace(LEADING_SEPARATORS, '').replace(/ (?:[·|] )+/gu, TASK_SEPARATOR)
  const task = fit(cleaned, 48, MAX_TITLE_BYTES - Buffer.byteLength(component) - 2).replace(TRAILING_SEPARATORS, '')
  return task ? { component, task } : undefined
}

export function formatTitleFromText(output) {
  const parts = parseTitleParts(output)
  return parts && `[${parts.component}]${parts.task}`
}
