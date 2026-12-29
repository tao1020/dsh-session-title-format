/**
 * Deterministic protection of an accepted main-line title.
 *
 * Prompt instructions alone cannot stop a model from narrowing a broad title to
 * the newest local request. These helpers decide, from the conversation itself,
 * whether a proposed title may replace the current one. A detail inside the same
 * project never replaces the main line; the earliest main request may recover or
 * widen it, and a sustained move to another project needs several new messages
 * that actually support the new task.
 */

import { PLACEHOLDER_COMPONENT, TASK_SEPARATOR, parseTitleParts } from './format.js'
import { boundedText } from './privacy.js'

/** A move to another project needs this many new messages that support the new task. */
export const MIN_SUPPORTING_FRESH_MESSAGES_FOR_SHIFT = 3
/** Fraction of a candidate's terms a message must contain to support it. */
export const SUPPORT_COVERAGE = 0.5
/** Term overlap at or above this ratio means the task did not really change. */
const SAME_TASK_OVERLAP = 0.8
/** A recovery may add only terms the earliest main request actually supports. */
const ADDED_TERM_COVERAGE = 0.8

const CJK_RUN = /[\u3400-\u9fff]+/gu
const LATIN_WORD = /[a-z0-9]+/gu

/**
 * Extract comparable terms: CJK runs become character bigrams (single-character
 * runs stay as one term), and Latin words of at least two characters are kept.
 * This needs no dictionary, so it works for mixed Chinese/English messages.
 * @param text - any message or task wording.
 * @returns the distinct terms.
 */
export function extractTerms(text) {
  const terms = new Set()
  const lower = boundedText(text).toLowerCase()
  for (const run of lower.match(CJK_RUN) ?? []) {
    const chars = Array.from(run)
    if (chars.length === 1) {
      terms.add(chars[0])
      continue
    }
    for (let index = 0; index < chars.length - 1; index += 1) {
      terms.add(`${chars[index]}${chars[index + 1]}`)
    }
  }
  for (const word of lower.match(LATIN_WORD) ?? []) {
    if (word.length >= 2) terms.add(word)
  }
  return terms
}

/** Whether one message covers enough of the task's terms to support it. */
function supports(taskTerms, text) {
  if (taskTerms.size === 0) return false
  const present = extractTerms(text)
  let matched = 0
  for (const term of taskTerms) {
    if (present.has(term)) matched += 1
  }
  return matched / taskTerms.size >= SUPPORT_COVERAGE
}

/** Neither the visual separator nor plain spacing adds detail to the task. */
function taskWidth(task) {
  return Array.from(task.replaceAll(TASK_SEPARATOR, '').replaceAll(' ', '')).length
}

/** Whether the proposed task is broader than the current one, not a narrower detail. */
function isWidening(currentTask, candidateTask) {
  const currentTerms = extractTerms(currentTask)
  const candidateTerms = extractTerms(candidateTask)
  return taskWidth(candidateTask) > taskWidth(currentTask)
    && candidateTerms.size >= currentTerms.size
}

/** Whether every term the candidate adds beyond the current task is backed by the main request. */
function addedTermsSupported(previousTask, candidateTask, mainRequestTexts) {
  const previousTerms = extractTerms(previousTask)
  const added = [...extractTerms(candidateTask)].filter(term => !previousTerms.has(term))
  if (added.length === 0) return true
  const mainTerms = new Set()
  for (const text of mainRequestTexts) {
    for (const term of extractTerms(text)) mainTerms.add(term)
  }
  const covered = added.filter(term => mainTerms.has(term)).length
  return covered / added.length >= ADDED_TERM_COVERAGE
}

/**
 * Whether the candidate keeps nearly all of the current task and only appends
 * details. A genuine recovery replaces a narrower task instead of extending it.
 */
function isExtension(previousTask, candidateTask) {
  const previousTerms = extractTerms(previousTask)
  const candidateTerms = extractTerms(candidateTask)
  if (previousTerms.size === 0) return false
  let shared = 0
  for (const term of previousTerms) {
    if (candidateTerms.has(term)) shared += 1
  }
  return shared / previousTerms.size >= SAME_TASK_OVERLAP
}

/** Whether two task wordings describe essentially the same task. */
function sharesTask(currentTask, candidateTask) {
  const currentTerms = extractTerms(currentTask)
  const candidateTerms = extractTerms(candidateTask)
  if (currentTerms.size === 0 || candidateTerms.size === 0) return currentTask === candidateTask
  let shared = 0
  for (const term of currentTerms) {
    if (candidateTerms.has(term)) shared += 1
  }
  return shared / Math.max(currentTerms.size, candidateTerms.size) >= SAME_TASK_OVERLAP
}

/**
 * Whether the earliest main request still supports the proposed task wording.
 * Such a proposal is a recovery or widening of the main line, not a local detail.
 */
export function mainRequestSupports(task, mainRequestTexts) {
  const terms = extractTerms(task)
  return mainRequestTexts.some(text => supports(terms, text))
}

/**
 * Human messages that arrived after the current title's source messages.
 * The plugin reports the current title's original seqs when it keeps that title,
 * so this window grows across turns until the title actually changes.
 */
export function freshMessages(messages, currentTitle) {
  const seqs = currentTitle?.messageSeqs ?? []
  let watermark = -1
  for (const seq of seqs) if (Number.isSafeInteger(seq) && seq > watermark) watermark = seq
  const seen = new Set()
  return messages.filter(({ seq }) => {
    if (!Number.isSafeInteger(seq) || seq <= watermark || seen.has(seq)) return false
    seen.add(seq)
    return true
  })
}

/**
 * Count fresh messages that actually support the proposed task wording.
 * Counting messages alone is not evidence of a shift: three unrelated
 * follow-ups must not open the gate.
 */
export function countSupportingFreshMessages(task, messages, currentTitle) {
  const terms = extractTerms(task)
  return freshMessages(messages, currentTitle).filter(message => supports(terms, message.text)).length
}

/**
 * Decide whether the proposed title must be discarded in favor of the current one.
 * A user rename is always kept, a fallback, unparsable, placeholder, or another
 * provider's title is never protected, and a numeric prefix is ignored when parsing.
 *
 * Same project: a fresh phase may follow an unchanged mission. For legacy
 * single phrases, a change is also accepted when the earliest main request
 * supports the proposed task and it widens a title the main request does not
 * already support, or widens a supported title. Narrowing a supported main
 * line, or any task the main request does not support, stays a local detail.
 * Another project: a rename that keeps the task is rejected, a drifted title
 * may still be recovered to a wider main-request-supported task, and any other
 * move needs at least three fresh human messages that support the new task.
 * @param options - current snapshot, proposed title, full message list, main-request texts, this provider's id.
 * @returns true when the current title must be kept.
 */
export function shouldKeepCurrentTitle({ currentTitle, candidate, messages, mainRequestTexts, providerId }) {
  if (currentTitle === undefined) return false
  if (currentTitle.source.kind === 'user') return true
  if (currentTitle.source.kind !== 'provider') return false
  // A title from another provider uses that provider's shape; convert it.
  if (providerId !== undefined && currentTitle.source.provider !== providerId) return false
  const previous = parseTitleParts(currentTitle.title)
  const next = parseTitleParts(candidate)
  if (previous === undefined || next === undefined) return false
  // A placeholder project is not a stable anchor; let a real one replace it.
  if (previous.component === PLACEHOLDER_COMPONENT) return false
  // Keep a real project when the model could not name a replacement project.
  if (next.component === PLACEHOLDER_COMPONENT) return true

  const candidateSupported = mainRequestSupports(next.task, mainRequestTexts)
  const currentSupported = mainRequestSupports(previous.task, mainRequestTexts)

  if (previous.component === next.component) {
    // The accepted title is the durable anchor, even after a restart or project shift.
    const [mission, phase] = previous.task.split(TASK_SEPARATOR)
    const [nextMission, nextPhase, extra] = next.task.split(TASK_SEPARATOR)
    if (extra !== undefined) return true
    // Legacy titles sometimes joined the first phase directly to the mission.
    const prefix = nextMission.replaceAll(' ', '')
    const legacy = mission.replaceAll(' ', '')
    const splitLegacy = !phase && legacy.startsWith(prefix) && prefix.length >= 3
      && /^(?:前端|后端|联调|测试|部署|frontend|backend|testing|deployment)$/iu.test(legacy.slice(prefix.length))
      && mainRequestSupports(nextMission, mainRequestTexts)
      && mainRequestSupports(legacy.slice(prefix.length), mainRequestTexts)
    if ((mission === nextMission || splitLegacy) && nextPhase) {
      if (phase === nextPhase) return true
      // Do not recycle evidence from an older turn on a later acknowledgement.
      const latest = messages.at(-1)
      return !latest || !freshMessages([latest], currentTitle).length
        || !supports(extractTerms(nextPhase), latest.text)
    }
    if (phase) return true
    if (!candidateSupported) return true
    // A title the main request does not cover may be pulled back to the main line.
    if (!currentSupported) return false
    // When the main request already covers the current title, only a wider task
    // whose added terms the earliest request actually supports is a recovery.
    // Slowly appending each new local detail to the same title is not a recovery.
    if (!isWidening(previous.task, next.task)) return true
    // Slowly appending details to the same title is not a recovery when the
    // earliest request never mentioned those details.
    if (isExtension(previous.task, next.task) && !addedTermsSupported(previous.task, next.task, mainRequestTexts)) return true
    return false
  }

  // Changing only the project label, while keeping the task, is not a shift.
  if (sharesTask(previous.task, next.task)) return true
  // A drifted title may be corrected to a wider main-request-supported task.
  if (!currentSupported && candidateSupported && isWidening(previous.task, next.task)) return false
  return countSupportingFreshMessages(next.task, messages, currentTitle) < MIN_SUPPORTING_FRESH_MESSAGES_FOR_SHIFT
}
