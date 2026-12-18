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
              reasoningEffort: options.readReasoningEffort?.() ?? DEFAULT_REASONING_EFFORT,
              writable: options.writable(),
            },
          }
        }
        if (endpoint === 'set') {
          if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('Expected an object request')
          }
          if (Object.keys(payload).some(key => key !== 'routes' && key !== 'reasoningEffort')) {
            throw new Error('Unexpected request field')
          }
          const routes = normalizeRoutes(payload.routes)
          const reasoningEffort = validateEffort(payload.reasoningEffort)
          if (!options.writable()) {
            return failure('session-title-format/read-only', 'Title model settings cannot be saved in this profile')
          }
          await options.writeRoutes(routes, reasoningEffort)
          return { ok: true, value: { routes, reasoningEffort } }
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
