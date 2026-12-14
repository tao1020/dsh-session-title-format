import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const config = {
  targetWords: 6,
  targetCjkCharacters: 14,
  maxInputBytes: 4096,
  maxOutputTokens: 96,
  timeoutMs: 1000,
}

/** Capture the registered provider against a fake context. */
async function loadProvider(configuration = config) {
  const home = mkdtempSync(join(tmpdir(), 'title-home-'))
  process.env.HOME = home
  const plugin = await import('../index.js')
  let provider
  const ctx = {
    logger: { warn() {}, info() {} },
    sessionTitle: { register(candidate) { provider = candidate } },
    llm: {
      prepareCall() {
        return Promise.resolve({
          config: { provider: 'fake', model: 'fake-model' },
          stream: async function* stream() {
            yield { type: 'block-start', index: 0, blockType: 'text' }
            yield { type: 'text-delta', index: 0, text: '[cdc]测试kafka' }
            yield { type: 'block-end', index: 0, block: { type: 'text', text: '[cdc]测试kafka' } }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        })
      },
    },
  }
  plugin.apply(ctx, configuration)
  return { provider, plugin, home }
}

function request(header) {
  return {
    session: {
      id: header.id,
      header,
      append() {},
    },
    messages: [{ seq: 3, text: '帮我测一下 kafka changefeed' }],
    route: { provider: 'fake', model: 'fake-model' },
    signal: new AbortController().signal,
  }
}

test('the plugin registers one all-prompts provider', async () => {
  const { provider, plugin } = await loadProvider()
  assert.equal(plugin.name, 'session-title-format')
  assert.deepEqual(plugin.inject, ['llm', 'sessionTitle'])
  assert.equal(provider.automatic, 'all-prompts')
  assert.equal(provider.id, 'session-title-format')
})

test('titles carry no number and stay stable across calls', async () => {
  const { provider } = await loadProvider()
  const first = await provider.generate(request({ id: 's1', cwd: '/w', createdAt: 1 }))
  assert.equal(first.title, '[cdc]测试kafka')
  const again = await provider.generate(request({ id: 's1', cwd: '/w', createdAt: 1 }))
  assert.equal(again.title, '[cdc]测试kafka')
})

test('subagent sessions are titled the same way', async () => {
  const { provider } = await loadProvider()
  const subagent = await provider.generate(request({ id: 's2', cwd: '/w', createdAt: 2, origin: 'subagent' }))
  assert.equal(subagent.title, '[cdc]测试kafka')
})

test('no number registry is read or written', async () => {
  const { provider, home } = await loadProvider()
  await provider.generate(request({ id: 's3', cwd: '/w', createdAt: 3 }))
  assert.equal(existsSync(join(home, '.local', 'state', 'dsh-session-title-format', 'numbers.json')), false)
})

test('invalid configuration fails at apply time with a clear message', async () => {
  await assert.rejects(() => loadProvider({ ...config, timeoutMs: 0 }), /timeoutMs must be a positive integer/)
})
