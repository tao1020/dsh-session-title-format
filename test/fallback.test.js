import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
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
async function loadScriptedPlugin(behaviour, configuration = baseConfig) {
  process.env.HOME = mkdtempSync(join(tmpdir(), 'title-fallback-'))
  const plugin = await import('../index.js')
  const calls = []
  const events = []
  let provider
  const ctx = {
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
