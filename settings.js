/** Host RPC controller backing the title-model settings page. */

import { normalizeRoutes } from './llm.js'

/** Authenticated Connection RPC channel owned by this plugin. */
export const SETTINGS_CHANNEL = '/session-title-format'

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

/**
 * Create the settings controller for one active plugin instance.
 * @param options - access to the effective routes, persistence, and writability.
 * @param options.readRoutes - returns the configured routes in priority order.
 * @param options.writeRoutes - persists one validated route list.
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
              writable: options.writable(),
            },
          }
        }
        if (endpoint === 'set') {
          if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
            throw new Error('Expected an object request')
          }
          if (Object.keys(payload).some(key => key !== 'routes')) throw new Error('Unexpected request field')
          const routes = normalizeRoutes(payload.routes)
          if (!options.writable()) {
            return failure('session-title-format/read-only', 'Title model settings cannot be saved in this profile')
          }
          await options.writeRoutes(routes)
          return { ok: true, value: { routes } }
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
