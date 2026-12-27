/** Host RPC controller backing the title-model settings page. */

import { normalizeRoutes, REASONING_EFFORTS, DEFAULT_REASONING_EFFORT } from './llm.js'

/** Authenticated Connection RPC channel owned by this plugin. */
export const SETTINGS_CHANNEL = '/session-title-format'

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

function validateEffort(value) {
  if (value === undefined) return DEFAULT_REASONING_EFFORT
  if (typeof value !== 'string' || !REASONING_EFFORTS.includes(value)) {
    throw new Error(`reasoningEffort must be one of ${REASONING_EFFORTS.join(', ')}`)
  }
  return value
}

export function settingsSnapshot(routes, reasoningEffort, native) {
  return JSON.stringify([routes.map(({ provider, model }) => [provider, model]), reasoningEffort, ...native ? [true] : []])
}

export function checkSnapshot(expected, routes, effort, native) {
  if (expected !== undefined && expected !== settingsSnapshot(routes, effort, native)) {
    throw new Error('Title settings changed in another window. Reload before saving.')
  }
}

/**
 * Create the settings controller instance.
 * @param options - access to the effective routes, reasoning effort, persistence, and writability.
 * @param options.readRoutes - returns the configured routes in priority order.
 * @param options.readReasoningEffort - returns the configured reasoning effort.
 * @param options.writeRoutes - persists one validated route list and reasoning effort.
 * @param options.writable - whether this profile can persist configuration.
 * @returns a Connection RPC handler-compatible object.
 */
export function createSettingsController(options) {
  let saving = false
  const native = () => options.readNative?.() === true
  const effort = () => options.readReasoningEffort?.() ?? DEFAULT_REASONING_EFFORT
  return {
    async handle(endpoint, payload, _signal, peer) {
      if (peer?.principal?.kind !== 'owner') {
        return failure('session-title-format/forbidden', 'Only the DSH owner can change title model settings')
      }
      try {
        if (endpoint === 'get') {
          return {
            ok: true,
            value: {
              routes: options.readRoutes().map(route => ({ provider: route.provider, model: route.model })),
              reasoningEffort: effort(),
              writable: options.writable(),
              ...options.nativeAvailable?.() ? { nativeAvailable: true } : {},
              ...native() ? { useNativeTitleModel: true } : {},
            },
          }
        }
        if (endpoint === 'set') {
          if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('Expected an object request')
          }
          if (Object.keys(payload).some(key => !['routes', 'reasoningEffort', 'expected', 'useNativeTitleModel'].includes(key))) {
            throw new Error('Unexpected request field')
          }
          if (!Array.isArray(payload.routes)) throw new Error('Provide routes explicitly; use [] to follow the session')
          const routes = normalizeRoutes(payload.routes)
          const useNative = payload.useNativeTitleModel === true
          if (payload.useNativeTitleModel !== undefined && typeof payload.useNativeTitleModel !== 'boolean') {
            throw new Error('useNativeTitleModel must be a boolean')
          }
          if (native() && payload.useNativeTitleModel === undefined) throw new Error('Explicitly disable native title mode before switching')
          if (useNative && (!options.nativeAvailable?.() || routes.length)) throw new Error('Native title model unavailable or explicit routes present')
          if ((native() || useNative) && typeof payload.expected !== 'string') throw new Error('Reload title settings before changing native mode')
          const reasoningEffort = validateEffort(payload.reasoningEffort === undefined ? effort() : payload.reasoningEffort)
          if (!options.writable()) {
            return failure('session-title-format/read-only', 'Title model settings cannot be saved in this profile')
          }
          if (saving) return failure('session-title-format/busy', 'A title settings save is already in progress')
          if (_signal?.aborted) return failure('session-title-format/aborted', 'Save cancelled')
          checkSnapshot(payload.expected, options.readRoutes(), effort(), native())
          saving = true
          try {
            await options.writeRoutes(routes, reasoningEffort, payload.expected, _signal, useNative)
          } catch (error) {
            if (_signal?.aborted && error === _signal.reason) return failure('session-title-format/aborted', 'Save cancelled')
            throw error
          } finally {
            saving = false
          }
          return { ok: true, value: { routes, reasoningEffort, ...useNative ? { useNativeTitleModel: true } : {} } }
        }
        return failure('session-title-format/unknown-endpoint', `Unknown endpoint: ${String(endpoint)}`)
      } catch (error) {
        return failure(
          'session-title-format/invalid',
          error instanceof Error ? error.message : String(error),
        )
      }
    },
  }
}
