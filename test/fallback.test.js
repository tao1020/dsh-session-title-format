import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const baseConfig = {
  targetWords: 6,
  targetCjkCharacters: 14,
  maxInputBytes: 4096,
  maxOutputTokens: 96,
  timeoutMs: 1000,
}

const routes = [
  { provider: 'primary', model: 'model-one' },
  { provider: 'fallback', model: 'model-two' },
]

function request(texts, currentTitle) {
  return {
    session: {
      id: 'session-fallback',
      header: { id: 'session-fallback', cwd: '/w', createdAt: 1 },
      append() {},
    },
    messages: texts.map((text, index) => ({ seq: index + 1, text })),
    route: { provider: 'session-route', model: 'session-model' },
    signal: new AbortController().signal,
    ...currentTitle === undefined ? {} : { currentTitle },
  }
}

/**
 * Load the real plugin against scripted per-route behaviour.
 * behaviour(provider, model) returns either text, or `{ fail: message }`,
 * `{ finish: reason }`, or throws from prepareCall.
 */
async function loadScriptedPlugin(behaviour, configuration = baseConfig, fiber) {
  process.env.HOME = mkdtempSync(join(tmpdir(), 'title-fallback-'))
  const plugin = await import('../index.js')
  const calls = []
  const events = []
  let provider
  const ctx = {
    fiber,
    logger: { warn() {}, info() {} },
    sessionTitle: { register(candidate) { provider = candidate } },
    llm: {
      prepareCall(routeConfig) {
        const key = `${routeConfig.provider}/${routeConfig.model}`
        calls.push({ provider: routeConfig.provider, model: routeConfig.model, maxTokens: routeConfig.maxTokens })
        const outcome = behaviour(routeConfig.provider, routeConfig.model)
        if (outcome && outcome.throwPrepare) return Promise.reject(new Error(outcome.throwPrepare))
        return Promise.resolve({
          config: routeConfig,
          stream: async function* stream() {
            calls[calls.length - 1].streamed = true
            if (outcome && outcome.fail) {
              yield { type: 'finish', reason: { kind: 'error', failure: { message: outcome.fail, code: 'TRANSPORT' } } }
              return
            }
            if (outcome && outcome.finish) {
              yield { type: 'finish', reason: outcome.finish }
              return
            }
            const text = typeof outcome === 'string' ? outcome : `[fallback]${key}`
            yield { type: 'block-start', index: 0, blockType: 'text' }
            yield { type: 'text-delta', index: 0, text }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        })
      },
    },
  }
  ctx.sessionTitle.register = candidate => {
    provider = {
      ...candidate,
      generate(input) {
        const originalSession = input.session
        input = {
          ...input,
          session: {
            ...originalSession,
            append(type, data) {
              events.push({ type, data })
              originalSession.append?.(type, data)
            },
          },
        }
        return candidate.generate(input)
      },
    }
  }
  plugin.apply(ctx, configuration)
  return { provider, calls, events }
}

test('unloading the Cordis activation cancels preparation before logging, streaming or fallback', async () => {
  const lifetime = new AbortController()
  const { provider, calls, events } = await loadScriptedPlugin(() => {
    lifetime.abort()
    return { fail: 'unloaded' }
  }, { ...baseConfig, routes }, { signal: lifetime.signal })
  const input = request(['测试插件重新加载'])
  await assert.rejects(provider.generate(input), /title request aborted/)
  assert.equal(input.signal.aborted, false)
  assert.deepEqual(calls.map(call => call.provider), ['primary'])
  assert.equal(calls[0].streamed, undefined)
  assert.deepEqual(events, [])
  await assert.rejects(provider.generate(input), /title request aborted/)
  assert.equal(calls.length, 1)
})

test('a failing priority route falls back to the next configured model', async () => {
  const { provider, calls, events } = await loadScriptedPlugin(
    providerName => (providerName === 'primary' ? { fail: 'DeepSeek Messages transport failed' } : '[cdc]测试标题'),
    { ...baseConfig, routes },
  )
  const result = await provider.generate(request(['测试 changefeed 同步']))

  assert.equal(result.title, '[cdc]测试标题')
  assert.deepEqual(result.model, routes[1])
  assert.deepEqual(calls.map(call => `${call.provider}/${call.model}`), ['primary/model-one', 'fallback/model-two'])
  const requests = events.filter(event => event.type === 'session/title-llm-request')
  // The request is logged once; retries and fallback attempts reuse that record.
  assert.deepEqual(requests.map(event => event.data.route), [routes[0]])
  assert.deepEqual(calls.map(call => `${call.provider}/${call.model}`), ['primary/model-one', 'fallback/model-two'])
})

test('a route whose title output is unusable falls back as well', async () => {
  const { provider } = await loadScriptedPlugin(
    providerName => (providerName === 'primary' ? { finish: { kind: 'max-tokens' } } : '[cdc]使用回退模型'),
    { ...baseConfig, routes },
  )
  const result = await provider.generate(request(['测试 changefeed 同步']))
  assert.equal(result.title, '[cdc]使用回退模型')
  assert.deepEqual(result.model, routes[1])
})

test('an exception from prepareCall on the first route falls back', async () => {
  const { provider } = await loadScriptedPlugin(
    providerName => (providerName === 'primary' ? { throwPrepare: 'provider unavailable' } : '[cdc]第二个路由'),
    { ...baseConfig, routes },
  )
  const result = await provider.generate(request(['测试 changefeed 同步']))
  assert.equal(result.title, '[cdc]第二个路由')
})

test('all routes failing reports every attempt', async () => {
  const { provider, calls } = await loadScriptedPlugin(() => ({ fail: 'upstream down' }), {
    ...baseConfig,
    routes,
  })
  await assert.rejects(
    () => provider.generate(request(['测试 changefeed 同步'])),
    error => /all title model routes failed/.test(error.message)
      && /primary\/model-one: upstream down/.test(error.message)
      && /fallback\/model-two: upstream down/.test(error.message),
  )
  assert.equal(calls.length, 2)
})

test('configured routes replace the session route for every attempt', async () => {
  const { provider, calls } = await loadScriptedPlugin((providerName, modelName) => `[cdc]${providerName}${modelName}`, {
    ...baseConfig,
    routes,
  })
  const result = await provider.generate(request(['测试 changefeed 同步']))
  assert.equal(result.title, '[cdc]primarymodel-one')
  assert.deepEqual(calls, [{ provider: 'primary', model: 'model-one', maxTokens: 96, streamed: true }])
  assert.equal(calls.some(call => call.provider === 'session-route'), false)
})

test('without configured routes the session route is still used', async () => {
  const { provider, calls } = await loadScriptedPlugin(() => '[cdc]会话模型')
  const result = await provider.generate(request(['测试 changefeed 同步']))
  assert.equal(result.title, '[cdc]会话模型')
  assert.deepEqual(result.model, { provider: 'session-route', model: 'session-model' })
  assert.deepEqual(calls, [{ provider: 'session-route', model: 'session-model', maxTokens: 96, streamed: true }])
})

test('keeping the main line after a successful route does not try later routes', async () => {
  let providerName
  const { provider, calls } = await loadScriptedPlugin((providerKey) => {
    providerName = providerKey
    return '[global-pins]折叠功能'
  }, {
    ...baseConfig,
    routes,
  })
  const result = await provider.generate(request(
    ['重做全局置顶插件，优化侧栏和本地搜索', '折叠功能怎么没了？'],
    {
      title: '[global-pins]侧栏与本地搜索优化',
      messageSeqs: [1],
      source: { kind: 'provider', provider: 'session-title-format' },
    },
  ))
  assert.equal(result.title, '[global-pins]侧栏与本地搜索优化')
  assert.equal(providerName, 'primary')
  assert.equal(calls.length, 1)
})

test('invalid configured routes fail at apply time', async () => {
  await assert.rejects(
    () => loadScriptedPlugin(() => '[cdc]标题', { ...baseConfig, routes: [{ provider: 'p', model: '' }] }),
    /requires non-empty provider and model/,
  )
})

test('a max-tokens truncation retries the same route with a larger output budget', async () => {
  let primaryCalls = 0
  const { provider, calls, events } = await loadScriptedPlugin(
    (providerName) => {
      if (providerName !== 'primary') return '[cdc]不应回退'
      primaryCalls += 1
      return primaryCalls === 1 ? { finish: { kind: 'max-tokens' } } : '[cdc]重试成功'
    },
    { ...baseConfig, routes },
  )
  const result = await provider.generate(request(['测试 changefeed 同步']))
  assert.equal(result.title, '[cdc]重试成功')
  assert.deepEqual(result.model, routes[0])
  assert.deepEqual(calls.map(call => `${call.provider}/${call.model}:${call.maxTokens}`), [
    'primary/model-one:96',
    'primary/model-one:4096',
  ])
  const requests = events.filter(event => event.type === 'session/title-llm-request')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].data.maxTokens, 96)
})

test('exhausted routes append a bounded failure record to the local state log', async () => {
  const { provider, events } = await loadScriptedPlugin(() => ({ fail: 'upstream down' }), {
    ...baseConfig,
    routes,
  })
  await assert.rejects(() => provider.generate(request(['测试 changefeed 同步'])))
  const { readFileSync } = await import('node:fs')
  const path = join(process.env.HOME, '.local', 'state', 'dsh-session-title-format', 'failures.log')
  const lines = readFileSync(path, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.ok(lines.some(entry => entry.event === 'route-failed' && entry.provider === 'primary' && /upstream down/.test(entry.message)))
  const summary = lines.find(entry => entry.event === 'all-routes-failed')
  assert.ok(summary)
  assert.deepEqual(summary.attempts, ['primary/model-one', 'fallback/model-two'])
  assert.ok(events.some(event => event.type === 'session/title-llm-request'))
})

// A synthetic installation exports only the public binder. No live host or model calls.
test('the bundle disables both mutually exclusive host generators', () => {
  const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
  for (const id of ['session-title-llm', 'optional-session-title-all-prompts']) {
    assert.ok(patch.includes(`- id: ${id}\n  disabled: true`))
  }
})

async function nativeFixture(config = {}, service = true) {
  const { mkdirSync, writeFileSync } = await import('node:fs')
  const home = process.env.HOME = mkdtempSync(join(tmpdir(), 'title-native-'))
  const dir = join(home, 'node_modules', '@deepseek-ai', 'dsh-session-title-llm')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.js'), 'exports.bindSessionTitleModel = (ctx, page) => ctx.bind(page)')
  const state = { calls: [], events: [], bindings: 0, resolutions: 0, config: { ...baseConfig, ...config } }
  const services = state.services = {
    profileContext: { installAnchor: join(home, 'package.json') },
    auxiliaryModel: service ? {} : undefined,
    configEditor: { edit(_, change) {
      state.beforeChange?.()
      const next = change(state.config)
      if (state.writeFailed) throw new Error('write failed')
      state.config = next
      state.activate()
    } },
    connection: { rpc: { handle(_, handler) { state.rpc = (method, payload) => handler(method, payload, undefined, { principal: { kind: 'owner' } }) } } },
  }
  const ctx = {
    fiber: { entry: {} }, get: name => services[name], inject: (_, fn) => fn(ctx),
    sessionTitle: { register(provider) { assert.equal(state.provider, undefined); state.provider = provider } },
    bind(page) {
      assert.equal(page, 'bundle')
      if (state.conflict) throw new Error('conflicting declaration')
      state.bindings++
      return { resolve(primary, signal) {
        state.resolutions++
        if (!services.auxiliaryModel) return { route: primary, configure: c => c }
        assert.equal(primary.provider, 'session-route')
        assert.equal(signal.aborted, false)
        if (state.resolve) return state.resolve(signal)
        return { route: { provider: 'native', model: 'chosen', extra: true }, configure: c => ({ ...c, reasoningEffort: 'minimal' }) }
      } }
    },
    llm: { prepareCall(route, signal, configure) {
      state.onPrepare?.()
      state.calls.push(route.provider)
      return { config: configure(route, {}), async *stream() {
        if (state.retry && state.calls.length === 1) { yield { type: 'finish', reason: { kind: 'max-tokens' } }; return }
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: '[test]标题测试' }
        yield { type: 'finish', reason: { kind: 'stop' } }
      } }
    } },
  }
  const { apply } = await import('../index.js')
  state.activate = () => {
    state.provider = undefined
    apply(ctx, state.config)
  }
  state.activate()
  state.generate = () => {
    const input = request(['标题测试'])
    input.session.append = (_, event) => state.events.push(event)
    return state.provider.generate(input)
  }
  return state
}

test('native routing never supersedes default, explicit or legacy routes', async () => {
  for (const [config, expected] of [
    [{}, 'session-route'], [{ useNativeTitleModel: 'true' }, 'session-route'],
    [{ useNativeTitleModel: true, routes }, 'primary'],
    [{ useNativeTitleModel: true, ...routes[1] }, 'fallback'],
  ]) {
    const state = await nativeFixture(config)
    await state.generate()
    assert.deepEqual(state.calls, [expected])
    assert.equal(state.bindings, 0)
  }
})

test('owner opt-in and reset protect concurrent changes and retry one native selection', async () => {
  const state = await nativeFixture()
  const expected = JSON.stringify([[], 'off'])
  const payload = { expected, routes: [], useNativeTitleModel: true }
  assert.equal((await state.rpc('set', { ...payload, routes })).ok, false)
  state.writeFailed = true
  assert.match((await state.rpc('set', payload)).error.message, /write failed/)
  assert.equal(state.bindings, 0)
  assert.equal(state.config.useNativeTitleModel, undefined)
  state.writeFailed = false
  assert.equal((await state.rpc('set', payload)).ok, true)
  assert.equal(state.config.useNativeTitleModel, true)
  assert.equal(state.bindings, 1)
  assert.equal((await state.rpc('set', { routes: [], expected, useNativeTitleModel: false })).ok, false)
  assert.equal((await state.rpc('set', { routes: [], expected: JSON.stringify([[], 'off', true]) })).ok, false)
  state.retry = true
  await state.generate()
  assert.equal(state.resolutions, 1)
  assert.deepEqual(state.calls, ['native', 'native'])
  assert.equal(state.events.length, 1)
  assert.equal(state.events[0].reasoningEffort, 'minimal')
  assert.deepEqual(state.events[0].route, { provider: 'native', model: 'chosen' })
  assert.equal((await state.rpc('set', { routes: [], useNativeTitleModel: false, expected: JSON.stringify([[], 'off', true]) })).ok, true)
  await state.generate()
  assert.equal(state.calls.at(-1), 'session-route')
  assert.equal(state.config.useNativeTitleModel, undefined)
})

test('native failures and late discovery never dispatch to the session provider', async () => {
  const state = await nativeFixture({ useNativeTitleModel: true, timeoutMs: 20 })
  state.resolve = () => { throw new Error('lookup failed') }
  await assert.rejects(state.generate(), /lookup failed/)
  state.resolve = () => ({})
  await assert.rejects(state.generate(), /invalid native/)
  let finish
  state.resolve = () => new Promise(resolve => { finish = resolve })
  await assert.rejects(state.generate(), /timed out/)
  finish({ route: routes[0], configure: c => c })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(state.calls, [])
  assert.deepEqual(state.events, [])
})

for (const scenario of ['missing', 'removed', 'conflict', 'missing helper', 'during selection']) {
  test('native service unavailable: ' + scenario + ' blocks dispatch but permits reset', async () => {
    const state = await nativeFixture({ useNativeTitleModel: true }, scenario !== 'missing')
    if (scenario === 'removed') state.services.auxiliaryModel = undefined
    if (scenario === 'missing helper') {
      state.services.profileContext = undefined
      state.activate()
    }
    if (scenario === 'conflict') {
      state.conflict = true
      state.activate()
    }
    if (scenario === 'during selection') state.resolve = () => {
      state.services.auxiliaryModel = undefined
      return { route: routes[0], configure: c => c }
    }
    await assert.rejects(state.generate(), /unavailable/)
    assert.deepEqual(state.calls, [])
    assert.deepEqual(state.events, [])
    const { value } = await state.rpc('get')
    assert.equal(value.useNativeTitleModel, true)
    assert.ok(!value.nativeAvailable)
    assert.equal((await state.rpc('set', { routes: [], useNativeTitleModel: false, expected: JSON.stringify([[], 'off', true]) })).ok, true)
    await state.generate()
    assert.deepEqual(state.calls, ['session-route'])
  })
}

test('a queued legacy save cannot overwrite a concurrently enabled native route', async () => {
  const state = await nativeFixture()
  state.beforeChange = () => { state.config.useNativeTitleModel = true }
  const result = await state.rpc('set', { routes: [] })
  assert.equal(result.ok, false)
  assert.equal(state.config.useNativeTitleModel, true)
})

test('queued opt-in rechecks service availability without binding', async () => {
  const state = await nativeFixture({}, false)
  assert.ok(!(await state.rpc('get')).value.nativeAvailable)
  state.services.auxiliaryModel = {}
  assert.equal((await state.rpc('get')).value.nativeAvailable, true)
  state.beforeChange = () => { state.services.auxiliaryModel = undefined }
  assert.equal((await state.rpc('set', { routes: [], useNativeTitleModel: true, expected: JSON.stringify([[], 'off']) })).ok, false)
  assert.equal(state.bindings, 0)
  assert.equal(state.config.useNativeTitleModel, undefined)
})

test('service loss while preparing a native request stops before logging or streaming', async () => {
  const state = await nativeFixture({ useNativeTitleModel: true })
  state.onPrepare = () => { state.services.auxiliaryModel = undefined }
  await assert.rejects(state.generate(), /unavailable/)
  assert.deepEqual(state.calls, ['native'])
  assert.deepEqual(state.events, [])
})
