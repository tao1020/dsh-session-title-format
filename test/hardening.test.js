import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { failureLogPath } from '../failure-log.js'
import { redact, unsafeTitle } from '../privacy.js'

const routes = [
  { provider: 'primary', model: 'one' },
  { provider: 'fallback', model: 'two' },
]
const base = {
  targetWords: 6,
  targetCjkCharacters: 14,
  maxInputBytes: 4096,
  maxOutputTokens: 96,
  timeoutMs: 1000,
  routes,
}

function response(routeConfig, text, delay = 0) {
  return {
    config: { ...routeConfig },
    stream: async function* () {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay))
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  }
}

async function load(handler, configuration = base) {
  process.env.HOME = mkdtempSync(join(tmpdir(), 'title-hardening-'))
  const plugin = await import('../index.js')
  let provider
  const calls = []
  const events = []
  const warnings = []
  const ctx = {
    logger: { warn: message => warnings.push(message) },
    sessionTitle: { register(candidate) { provider = candidate } },
    llm: {
      prepareCall(routeConfig, signal) {
        calls.push(routeConfig.provider)
        return handler(routeConfig, signal)
      },
    },
  }
  plugin.apply(ctx, configuration)
  const originalGenerate = provider.generate
  provider.generate = input => originalGenerate({
    ...input,
    session: {
      ...input.session,
      append(type, data) { events.push({ type, data }) },
    },
  })
  return { provider, calls, events, warnings }
}

function request(text, currentTitle) {
  return {
    session: { id: '/Users/private/session' },
    route: routes[0],
    signal: new AbortController().signal,
    messages: [{ seq: 1, text }],
    ...currentTitle === undefined ? {} : { currentTitle },
  }
}

test('CLI values, folded headers and multiline YAML are masked without losing the next topic', () => {
  const sample = 'syntheticPrivateText'
  const pair = ['name', sample].join(':')
  for (const input of [
    `tool --password ${sample} --quiet`, `tool --api-key "two words ${sample}"`,
    `curl --user ${pair}`, `curl -u '${pair}'`, `cli --token=${sample}`,
    `password\0=${sample}`, `pa\u200bssword: ${sample}`,
    `authorization: Basic\n  ${sample}`, `Authorization: Bearer\r\n ${sample}`,
    `private_token: |\n  ${sample}\n  secondPrivateLine`,
    `  client_secret: >- # folded\r\n    ${sample}\r\n\r\n    secondPrivateLine`,
  ]) {
    const masked = redact(`${input}\n接着修复登录`)
    assert.ok(!masked.includes(sample) && !masked.includes('secondPrivateLine'))
    assert.match(masked, /接着修复登录$/u)
    assert.equal(unsafeTitle(input), true)
  }
  assert.equal(redact('git push -u origin fix'), 'git push -u origin fix')
  assert.equal(unsafeTitle('[task-manager]修复登录'), false)
})

test('folded cookies and Basic credentials are distinguished from ordinary English titles', () => {
  const sample = 'syntheticPrivateText'
  const value = Buffer.from(['user', sample].join(':')).toString('base64')
  const masked = redact(`Cookie: id=${sample}\n  continued=${sample}\nBasic ${value}\nNext topic`)
  assert.ok(!masked.includes(sample) && !masked.includes(value))
  assert.match(masked, /Next topic$/u)
  assert.equal(unsafeTitle('[login]Basic validation'), false)
  assert.equal(unsafeTitle('[login]Basic Latin'), false)
})

test('session route extensions never enter title events, and credential-like IDs are refused', async () => {
  const { provider, events, calls } = await load(route => response(route, '[auth]检查登录'), { ...base, routes: [] })
  const input = request('检查登录')
  const result = await provider.generate({ ...input, route: { ...routes[0], privateMetadata: 'extra' } })
  assert.deepEqual(result.model, routes[0])
  assert.deepEqual(events[0].data.route, routes[0])
  const sample = 'syntheticPrivateText'
  await assert.rejects(provider.generate({ ...input, route: { provider: 'p', model: `token=${sample}` } }),
    error => !error.message.includes(sample))
  assert.equal(calls.length, 1)
  assert.equal(events.length, 1)
  assert.ok(!readFileSync(failureLogPath(), 'utf8').includes(sample))
})

test('secret-bearing provider errors are redacted in warnings, failures.log, and fallback error text', async () => {
  const secret = 'leak-998877'
  const { provider, warnings, events } = await load(routeConfig =>
    routeConfig.provider === 'primary'
      ? Promise.reject(new Error(`password=${secret} https://private.example/path Authorization: Bearer abcdef`))
      : Promise.resolve(response(routeConfig, '[auth]恢复正常')))
  const result = await provider.generate(request(`密码=${secret} 修复登录`))
  assert.equal(result.title, '[auth]恢复正常')
  assert.ok(!JSON.stringify(warnings).includes(secret))
  assert.ok(!JSON.stringify(warnings).includes('private.example'))
  assert.ok(!JSON.stringify(events).includes(secret))
  const log = readFileSync(failureLogPath(), 'utf8')
  assert.ok(log.includes('<redacted>'))
  assert.ok(!log.includes(secret) && !log.includes('private.example') && !log.includes('abcdef'))
  assert.match(log, /"sessionId":"<redacted>\/session"/u)
  assert.ok(log.includes('"provider":"primary"'))
  // Only provider/model metadata is logged for the redacted session id.
  assert.ok(!log.includes('"sessionId":"/Users/private/session"'))
})

test('a sensitive model title is refused and the next route supplies a safe title', async () => {
  const secret = 'sk-' + 'test'.repeat(3)
  const { provider, warnings, events } = await load(routeConfig =>
    Promise.resolve(response(routeConfig, routeConfig.provider === 'primary'
      ? `[auth]${secret}`
      : '[auth]安全标题')))
  const result = await provider.generate(request('修复登录'))
  assert.equal(result.title, '[auth]安全标题')
  assert.deepEqual(result.model, routes[1])
  assert.ok(!JSON.stringify(warnings).includes(secret))
  assert.ok(!JSON.stringify(events).includes(secret))
  assert.ok(!readFileSync(failureLogPath(), 'utf8').includes(secret))
})

test('manual sensitive titles and legacy numbered titles retain their original behavior', async () => {
  const { provider, calls } = await load(routeConfig => Promise.resolve(response(routeConfig, '[unused]不会调用')))
  const manual = await provider.generate(request('修复登录', {
    title: '[用户]token=manual-secret', source: { kind: 'user' }, messageSeqs: [1],
  }))
  assert.equal(manual.title, '[用户]token=manual-secret')
  assert.equal(calls.length, 0)

  const legacy = await provider.generate(request('修复登录', {
    title: '5-[auth]修复登录', source: { kind: 'provider', provider: 'session-title-format' }, messageSeqs: [1],
  }))
  assert.ok(legacy.title === '[auth]修复登录')
})

test('a prepareCall that never settles times out and falls back without waiting for the first route', async () => {
  const { provider, events } = await load(routeConfig =>
    routeConfig.provider === 'primary'
      ? new Promise(() => {})
      : Promise.resolve(response(routeConfig, '[fallback]准备超时后回退')), { ...base, timeoutMs: 25 })
  const result = await provider.generate(request('修复登录'))
  assert.equal(result.title, '[fallback]准备超时后回退')
  assert.deepEqual(events.map(event => event.data.route), [routes[1]])
})

test('a stream that settles after the deadline cannot replace the fast fallback title', async () => {
  const { provider, events } = await load(routeConfig =>
    routeConfig.provider === 'primary'
      ? Promise.resolve(response(routeConfig, '[late]迟到', 90))
      : Promise.resolve(response(routeConfig, '[fallback]按时回退')), { ...base, timeoutMs: 20 })
  const result = await provider.generate(request('修复登录'))
  assert.equal(result.title, '[fallback]按时回退')
  assert.deepEqual(events.map(event => event.data.route), [routes[0]])
  await new Promise(resolve => setTimeout(resolve, 100))
})

test('an old automatic title containing a credential is omitted from the model input', async () => {
  const secret = 'old-445566'
  const { provider, events } = await load(routeConfig =>
    Promise.resolve(response(routeConfig, '[auth]新的安全标题')))
  const result = await provider.generate(request('整理认证说明', {
    title: `[auth]旧标题 password=${secret}`, source: { kind: 'provider', provider: 'session-title-format' }, messageSeqs: [1],
  }))
  assert.equal(result.title, '[auth]新的安全标题')
  assert.ok(!JSON.stringify(events).includes(secret))
  assert.equal(events[0].data.messages[0].content[0].text.includes('currentTitle'), false)
})
