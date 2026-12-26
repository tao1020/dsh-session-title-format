import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createSettingsController, SETTINGS_CHANNEL } from '../settings.js'

const owner = { principal: { kind: 'owner' } }
const other = { principal: { kind: 'viewer' } }

function controller(overrides = {}) {
  const writes = []
  const instance = createSettingsController({
    readRoutes: () => [{ provider: 'p1', model: 'm1' }],
    readReasoningEffort: () => 'off',
    writable: () => true,
    writeRoutes: async (routes, reasoningEffort) => { writes.push({ routes, reasoningEffort }) },
    ...overrides,
  })
  return { instance, writes }
}

test('get returns a detached route list and writability', async () => {
  const { instance } = controller()
  const result = await instance.handle('get', null, new AbortController().signal, owner)
  assert.equal(result.ok, true)
  assert.deepEqual(result.value, { routes: [{ provider: 'p1', model: 'm1' }], reasoningEffort: 'off', writable: true })
})

test('set validates and persists a normalized route list', async () => {
  const { instance, writes } = controller()
  const result = await instance.handle('set', {
    routes: [{ provider: ' p1 ', model: ' m1 ' }, { provider: 'p2', model: 'm2' }],
  }, new AbortController().signal, owner)
  assert.equal(result.ok, true)
  assert.deepEqual(result.value.routes, [{ provider: 'p1', model: 'm1' }, { provider: 'p2', model: 'm2' }])
  assert.deepEqual(writes, [{ routes: [{ provider: 'p1', model: 'm1' }, { provider: 'p2', model: 'm2' }], reasoningEffort: 'off' }])
})

test('set validates and persists the reasoning effort', async () => {
  const { instance, writes } = controller()
  const high = await instance.handle('set', { routes: [{ provider: 'p1', model: 'm1' }], reasoningEffort: 'high' }, new AbortController().signal, owner)
  assert.equal(high.ok, true)
  assert.equal(high.value.reasoningEffort, 'high')
  assert.equal(writes[0].reasoningEffort, 'high')

  const invalid = await instance.handle('set', { routes: [{ provider: 'p1', model: 'm1' }], reasoningEffort: 'turbo' }, new AbortController().signal, owner)
  assert.equal(invalid.ok, false)
  assert.match(invalid.error.message, /reasoningEffort must be one/)
  assert.equal(writes.length, 1)
})

test('set rejects invalid payloads and read-only profiles', async () => {
  const { instance, writes } = controller()
  const invalid = await instance.handle('set', { routes: [{ provider: 'p', model: 'm' }, { provider: 'p', model: 'm' }] }, new AbortController().signal, owner)
  assert.equal(invalid.ok, false)
  assert.match(invalid.error.message, /duplicate route/)
  const extra = await instance.handle('set', { routes: [], extra: true }, new AbortController().signal, owner)
  assert.equal(extra.ok, false)
  assert.match(extra.error.message, /Unexpected request field/)
  assert.equal(writes.length, 0)

  const readOnly = controller({ writable: () => false })
  const blocked = await readOnly.instance.handle('set', { routes: [] }, new AbortController().signal, owner)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.error.code, 'session-title-format/read-only')
  assert.equal(readOnly.writes.length, 0)
})

test('non-owner peers cannot read or change settings', async () => {
  const { instance, writes } = controller()
  for (const endpoint of ['get', 'set']) {
    const result = await instance.handle(endpoint, { routes: [] }, new AbortController().signal, other)
    assert.equal(result.ok, false)
    assert.equal(result.error.code, 'session-title-format/forbidden')
  }
  assert.equal(writes.length, 0)
})

test('unknown endpoints fail clearly', async () => {
  const { instance } = controller()
  const result = await instance.handle('delete', {}, new AbortController().signal, owner)
  assert.equal(result.ok, false)
  assert.equal(result.error.code, 'session-title-format/unknown-endpoint')
})

test('set refuses missing routes instead of clearing them and omitted effort keeps its value', async () => {
  const { instance, writes } = controller({ readReasoningEffort: () => 'high' })
  const missing = await instance.handle('set', {}, new AbortController().signal, owner)
  assert.equal(missing.ok, false)
  assert.match(missing.error.message, /routes explicitly/u)
  assert.equal(writes.length, 0)
  const kept = await instance.handle('set', { routes: [{ provider: 'p1', model: 'm1' }] }, new AbortController().signal, owner)
  assert.equal(kept.ok, true)
  assert.equal(kept.value.reasoningEffort, 'high')
})

test('set serializes concurrent writes and rejects a stale or aborted save', async () => {
  let release
  let routes = [{ provider: 'old', model: 'm' }]
  const writes = []
  const { instance } = controller({
    readRoutes: () => routes,
    writeRoutes: async (next, effort) => {
      writes.push(next)
      await new Promise(resolve => { release = resolve })
      routes = next
    },
  })
  const first = instance.handle('set', { routes: [{ provider: 'new', model: 'm' }] }, new AbortController().signal, owner)
  const second = await instance.handle('set', { routes: [] }, new AbortController().signal, owner)
  assert.equal(second.error.code, 'session-title-format/busy')
  release()
  assert.equal((await first).ok, true)
  assert.equal(writes.length, 1)

  const stale = await instance.handle('set', {
    routes: [], expected: JSON.stringify([[['stale', 'm']], 'off']),
  }, new AbortController().signal, owner)
  assert.equal(stale.ok, false)
  assert.match(stale.error.message, /changed in another window/u)
  assert.equal(writes.length, 1)

  const aborter = new AbortController()
  aborter.abort()
  const aborted = await instance.handle('set', { routes: [] }, aborter.signal, owner)
  assert.equal(aborted.error.code, 'session-title-format/aborted')
  assert.equal(writes.length, 1)
})

test('the host plugin registers the RPC and saves through configEditor', async () => {
  process.env.HOME = mkdtempSync(join(tmpdir(), 'title-settings-'))
  const plugin = await import('../index.js')
  const entry = { id: 'session-title-format' }
  const edits = []
  const editor = {
    async edit(receivedEntry, change) {
      assert.equal(receivedEntry, entry)
      edits.push(change({
        targetWords: 6,
        targetCjkCharacters: 14,
        maxInputBytes: 4096,
        maxOutputTokens: 96,
        timeoutMs: 60000,
        provider: 'legacy',
        model: 'legacy-model',
      }))
    },
  }
  let handler
  let disposed = false
  const ctx = {
    logger: { warn() {}, info() {} },
    sessionTitle: { register() {} },
    llm: { prepareCall() {} },
    fiber: { entry },
    get(name) {
      if (name === 'configEditor') return editor
      if (name === 'connection') {
        return {
          rpc: {
            handle(channel, received) {
              assert.equal(channel, SETTINGS_CHANNEL)
              handler = received
              return async () => { disposed = true }
            },
          },
        }
      }
      if (name === 'webServer') return {}
      return undefined
    },
    inject(names, callback) {
      assert.deepEqual(names, ['connection', 'webServer'])
      const uiCtx = {
        get: name => ctx.get(name),
        extend(extra) { return { ...uiCtx, ...extra } },
        effect(setup) { uiCtx.cleanup = setup() },
      }
      callback(uiCtx)
      ctx.cleanup = uiCtx.cleanup
    },
  }
  plugin.apply(ctx, {
    targetWords: 6,
    targetCjkCharacters: 14,
    maxInputBytes: 4096,
    maxOutputTokens: 96,
    timeoutMs: 60000,
  })
  assert.equal(typeof handler, 'function')

  const got = await handler('get', {}, new AbortController().signal, owner)
  assert.equal(got.ok, true)
  assert.deepEqual(got.value.routes, [])
  assert.equal(got.value.writable, true)

  const set = await handler('set', { routes: [{ provider: 'p1', model: 'm1' }] }, new AbortController().signal, owner)
  assert.equal(set.ok, true)
  assert.equal(edits.length, 1)
  assert.deepEqual(edits[0].routes, [{ provider: 'p1', model: 'm1' }])
  assert.equal(edits[0].targetWords, 6)
  assert.equal('provider' in edits[0], false)
  assert.equal('model' in edits[0], false)
  const after = await handler('get', {}, new AbortController().signal, owner)
  assert.deepEqual(after.value.routes, edits[0].routes)
  const draft = { routes: [], expected: JSON.stringify([[['p1', 'm1']], 'off']) }
  const changed = await handler('set', draft, new AbortController().signal, owner)
  assert.equal(changed.ok, false, 'the editor state has changed after the initial check')
  assert.match(changed.error.message, /changed in another window/)
  const queued = new AbortController()
  editor.edit = async (_, change) => {
    queued.abort()
    edits.push(change(edits[0]))
  }
  const stopped = await handler('set', draft, queued.signal, owner)
  assert.equal(stopped.ok, false)
  assert.equal(stopped.error.code, 'session-title-format/aborted')
  assert.equal(edits.length, 1)
  assert.deepEqual((await handler('get', {}, new AbortController().signal, owner)).value, after.value)
  assert.equal(typeof ctx.cleanup, 'function')
  await ctx.cleanup()
  assert.equal(disposed, true)
})

test('the client half registers the settings section and uses the model catalog', async () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  const calls = []
  const window = {
    __ModuleLoader__: {
      load(definition) { calls.push(definition) },
    },
  }
  new Function('window', source)(window)
  assert.equal(calls.length, 1)
  const definition = calls[0]
  assert.equal(definition.id, '@local/session-title-format')
  const fakeReact = {
    createElement: () => null,
    useState: value => [value, () => {}],
    useEffect: () => {},
  }
  const moduleExports = definition.factory(name => {
    assert.equal(name, 'react')
    return fakeReact
  })
  assert.deepEqual(moduleExports.inject, ['slots', 'locale', 'connection', 'remote', 'remote.models'])
  let registered
  const effects = []
  moduleExports.apply({
    locale: {
      register(namespace, dictionaries) {
        assert.equal(namespace, 'session-title-format')
        assert.equal(typeof dictionaries.zh.title, 'string')
        assert.equal(typeof dictionaries.en.title, 'string')
        return () => {}
      },
      bind() { return key => key },
    },
    connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
    remote: { models: { catalog: async () => ({ ok: true, value: { groups: [] } }) } },
    effect(setup) { effects.push(setup()) },
    slots: {
      inject(key, callback) { assert.equal(key, 'settings.section'); callback() },
      register(options, component) { registered = { options, component }; return () => {} },
    },
  })
  assert.equal(registered.options.name, 'settings.section')
  assert.equal(registered.options.id, 'session-title-format')
  assert.equal(registered.options.label(), 'title')
  assert.equal(typeof registered.component, 'function')
  assert.equal(typeof registered.options.inject().call, 'function')
  assert.equal(typeof registered.options.inject().loadCatalog, 'function')
  assert.equal(effects.length, 1)
})
