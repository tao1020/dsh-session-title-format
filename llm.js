/** One auxiliary model call for a session title, without depending on bundled packages. */

import { randomUUID } from 'node:crypto'
import { redact, unsafeTitle } from './privacy.js'

/** Largest delay `setTimeout` accepts; larger values fire immediately. */
const MAX_TIMER_DELAY_MS = 2147483647

/** Maximum number of priority model routes a user may configure. */
export const MAX_MODEL_ROUTES = 20

/** Default reasoning effort when the configuration omits it. */
export const DEFAULT_REASONING_EFFORT = 'off'

/** Reasoning effort levels a route may be configured with. */
export const REASONING_EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** Reject a value that is not a positive integer. */
function assertPositiveInteger(field, value) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`session-title-format: ${field} must be a positive integer`)
  }
  return value
}

/**
 * Validate and detach an ordered list of model routes.
 * @param raw - configured route list.
 * @returns fresh `{ provider, model }` entries in priority order.
 */
export function normalizeRoutes(raw) {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error('session-title-format: routes must be an array')
  if (raw.length > MAX_MODEL_ROUTES) {
    throw new Error(`session-title-format: routes must contain at most ${MAX_MODEL_ROUTES} entries`)
  }
  const seen = new Set()
  return raw.map((entry, index) => {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`session-title-format: routes[${index}] must be an object with provider and model`)
    }
    const provider = typeof entry.provider === 'string' ? entry.provider.trim() : ''
    const model = typeof entry.model === 'string' ? entry.model.trim() : ''
    if (provider.length === 0 || model.length === 0) {
      throw new Error(`session-title-format: routes[${index}] requires non-empty provider and model strings`)
    }
    const key = `${provider}\u0000${model}`
    if (seen.has(key)) throw new Error(`session-title-format: duplicate route ${redact(`${provider}/${model}`)}`)
    seen.add(key)
    return { provider, model }
  })
}

/**
 * Validate and detach the execution controls of the plugin configuration.
 * @param config - raw Cordis plugin configuration.
 * @returns the four positive-integer bounds, the ordered route list, and the reasoning effort.
 */
export function resolveExecutionConfig(config) {
  const value = config ?? {}
  const timeoutMs = assertPositiveInteger('timeoutMs', value.timeoutMs)
  if (timeoutMs > MAX_TIMER_DELAY_MS) {
    throw new Error(`session-title-format: timeoutMs must not exceed ${MAX_TIMER_DELAY_MS}`)
  }
  const routes = normalizeRoutes(value.routes)
  const hasProvider = value.provider !== undefined
  if (hasProvider !== (value.model !== undefined)) {
    throw new Error('session-title-format: provider and model must be supplied together')
  }
  if (hasProvider && (typeof value.provider !== 'string' || value.provider.trim().length === 0 || typeof value.model !== 'string' || value.model.trim().length === 0)) {
    throw new Error('session-title-format: provider and model overrides must be non-empty strings')
  }
  if (routes.length === 0 && hasProvider) {
    routes.push({ provider: value.provider.trim(), model: value.model.trim() })
  }
  const reasoningEffort = value.reasoningEffort === undefined ? DEFAULT_REASONING_EFFORT : value.reasoningEffort
  if (typeof reasoningEffort !== 'string' || !REASONING_EFFORTS.includes(reasoningEffort)) {
    throw new Error(`session-title-format: reasoningEffort must be one of ${REASONING_EFFORTS.join(', ')}`)
  }
  return {
    maxInputBytes: assertPositiveInteger('maxInputBytes', value.maxInputBytes),
    maxOutputTokens: assertPositiveInteger('maxOutputTokens', value.maxOutputTokens),
    timeoutMs,
    routes,
    ...(routes.length === 0 && value.useNativeTitleModel === true ? { useNativeTitleModel: true } : {}),
    reasoningEffort,
  }
}

/**
 * Pick the configured reasoning effort only when the route's model advertises it.
 * A model without reasoning metadata keeps the provider default; a model that
 * lists efforts without the configured one also keeps its own default rather
 * than guessing, so a configured `off` never becomes a higher effort.
 * @param effort - configured effort id.
 * @param model - model metadata supplied to the LLM prepareCall callback.
 * @returns the effort id to request, or undefined to keep the provider default.
 */
export function selectReasoningEffort(effort, model) {
  const efforts = model?.reasoning?.efforts
  if (!Array.isArray(efforts) || efforts.length === 0) return undefined
  const match = efforts.find(item => item?.id === effort)
  return match?.id
}

/** Build one identified user message holding the title input. */
function userMessage(text) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    // The Harness session format only admits the built-in plugin source kind for
    // session/title-llm-request payloads; anything else makes the session unloadable.
    source: { kind: 'dsh-session-title-llm' },
  }
}

/** A provider may ignore cancellation, including inside iterator.return(). */
async function withDeadline(parent, timeoutMs, run) {
  parent.throwIfAborted()
  const controller = new AbortController()
  const signal = AbortSignal.any([parent, controller.signal])
  const timer = setTimeout(() => controller.abort(new Error('session-title-format: title request timed out')), timeoutMs)
  const { promise, reject } = Promise.withResolvers()
  const abort = () => reject(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  try {
    return await Promise.race([promise, run(signal)])
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
    controller.abort()
  }
}

/** Turn one stream failure chunk into a thrown error. */
function throwOnFailure(finish) {
  if (finish.kind === 'error' || finish.kind === 'aborted') {
    const error = new Error(finish.failure.message)
    error.code = finish.failure.code
    throw error
  }
}

/** Assemble text blocks and the terminal finish reason from raw chunks. */
export async function assembleChunks(stream, signal = new AbortController().signal) {
  const partials = new Map()
  const order = []
  let finish
  let remaining = 16384
  let bytes = 0
  for await (const chunk of stream) {
    signal.throwIfAborted()
    if (--remaining < 0) throw new Error('session-title-format: too many stream chunks')
    if (chunk.type === 'tool-call-delta' || chunk.blockType?.startsWith('tool-') || chunk.block?.type?.startsWith('tool-') || chunk.reason?.kind === 'tool-calls') {
      throw new Error('session-title-format: tool calls are not allowed')
    }
    if (chunk.type === 'text-delta' || chunk.block?.type === 'text') {
      const text = chunk.type === 'text-delta' ? chunk.text : chunk.block.text
      if (typeof text !== 'string' || text.length > 16384 || (bytes += Buffer.byteLength(text)) > 16384) {
        throw new Error('session-title-format: title text exceeds stream limit')
      }
    }
    switch (chunk.type) {
      case 'block-start': {
        if (!partials.has(chunk.index)) {
          order.push(chunk.index)
          partials.set(chunk.index, { blockType: chunk.blockType, text: '' })
        }
        break
      }
      case 'text-delta': {
        let partial = partials.get(chunk.index)
        if (partial === undefined) {
          order.push(chunk.index)
          partial = { blockType: 'text', text: '' }
          partials.set(chunk.index, partial)
        }
        if (partial.blockType === 'text') partial.text += chunk.text
        break
      }
      case 'block-end': {
        if (chunk.block.type !== 'text') break
        const partial = partials.get(chunk.index)
        if (!partial) order.push(chunk.index)
        if (partial?.text && partial.text !== chunk.block.text) throw new Error('session-title-format: inconsistent text block')
        partials.set(chunk.index, { blockType: 'text', text: chunk.block.text })
        break
      }
      case 'finish': {
        finish = chunk.reason
        break
      }
      default: break
    }
    if (finish) break
  }
  if (finish === undefined) throw new Error('session-title-format: title stream ended without a finish reason')
  throwOnFailure(finish)
  const blocks = order
    .map(index => partials.get(index))
    .filter(partial => partial !== undefined && partial.blockType === 'text')
    .map(partial => ({ type: 'text', text: partial.text }))
  return { blocks, finish }
}

/**
 * Execute one auxiliary title request on a specific route.
 * The request event is written only when `prepared.logRequest` is true; retries
 * and fallback attempts reuse the first event instead of duplicating the full
 * system prompt and message input in the session log.
 * @param ctx - context exposing the LLM and session services.
 * @param config - validated execution controls.
 * @param request - service-owned session, route, messages, and cancellation.
 * @param titleProvider - registered provider identity recorded with the request.
 * @param prepared - system prompt, framed input, source message seqs, and optional exact route.
 * @returns assembled text blocks, the terminal finish, and the exact route used.
 */
export async function executeTitleRequest(ctx, config, request, titleProvider, prepared) {
  request.signal.throwIfAborted()
  if (prepared.messageSeqs.length === 0) throw new Error('session-title-format: at least one source message is required')
  const inputBytes = Buffer.byteLength(prepared.input, 'utf8')
  if (inputBytes > config.maxInputBytes) {
    throw new Error(`session-title-format: input is ${inputBytes} bytes, exceeding maxInputBytes ${config.maxInputBytes}`)
  }
  return withDeadline(request.signal, config.timeoutMs, async signal => {
    const selected = await prepared.resolveSlot?.(signal)
    signal.throwIfAborted()
    prepared.checkAvailable?.()
    if (prepared.resolveSlot && (!selected?.route || typeof selected.configure !== 'function')) {
      throw new Error('session-title-format: invalid native title selection')
    }
    const source = selected?.route ?? prepared.route ?? request.route
    if (source === undefined) {
      throw new Error('session-title-format: no model route is available; choose a model in settings or use a session with a selected model')
    }
    // The session route can carry host-only metadata. Persist only the exact model identity.
    const [route] = normalizeRoutes([source])
    if (unsafeTitle(route.provider) || unsafeTitle(route.model)) {
      throw new Error('session-title-format: sensitive or oversized model identity')
    }
    return runCall(ctx, config, request, titleProvider, prepared, route, [userMessage(prepared.input)], signal, selected?.configure)
  })
}

async function runCall(ctx, config, request, titleProvider, prepared, route, messages, signal, configure) {
  const maxTokens = prepared.maxTokens ?? config.maxOutputTokens
  const call = await ctx.llm.prepareCall({ ...route, maxTokens }, signal, configure ?? ((controls, model) => {
    const effort = selectReasoningEffort(config.reasoningEffort, model)
    return effort === undefined ? controls : { ...controls, reasoningEffort: effort }
  }))
  signal.throwIfAborted()
  prepared.checkAvailable?.()
  const options = {
    ...call.config,
    messages,
    system: prepared.system,
    sessionId: request.session.id,
    purpose: 'session-title',
    signal,
  }
  if (prepared.logRequest !== false) {
    request.session.append('session/title-llm-request', {
      titleProvider,
      messageSeqs: [...prepared.messageSeqs],
      route,
      system: prepared.system,
      messages,
      maxTokens,
      ...call.config.reasoningEffort === undefined ? {} : { reasoningEffort: call.config.reasoningEffort },
    })
    prepared.onRequestLogged?.()
  }
  signal.throwIfAborted()
  const { blocks, finish } = await assembleChunks(call.stream(options), signal)
  return { blocks, finish, model: route }
}
