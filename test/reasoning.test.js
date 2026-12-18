import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

const config = {
  targetWords: 6,
  targetCjkCharacters: 14,
  maxInputBytes: 4096,
  maxOutputTokens: 512,
  timeoutMs: 1000,
  reasoningEffort: 'high',
}

async function loadWithModel(modelMetadata) {
  process.env.HOME = mkdtempSync(join(tmpdir(), 'title-reasoning-'))
  const plugin = await import('../index.js')
  let provider
  const calls = []
  const ctx = {
    logger: { warn() {}, info() {} },
    sessionTitle: { register(candidate) { provider = candidate } },
    llm: {
      prepareCall(routeConfig, _signal, adjust) {
        const adjusted = adjust({ provider: routeConfig.provider, model: routeConfig.model }, modelMetadata)
        calls.push(adjusted)
        return Promise.resolve({
          config: { ...routeConfig, ...adjusted },
          stream: async function* stream() {
            yield { type: 'text-delta', index: 0, text: '[cdc]配置推理档位' }
            yield { type: 'finish', reason: { kind: 'stop' } }
          },
        })
      },
    },
  }
  plugin.apply(ctx, config)
  const request = {
    session: { id: 's1', header: { id: 's1', cwd: '/w', createdAt: 1 }, append() {} },
    messages: [{ seq: 1, text: '测试 changefeed 同步' }],
    route: { provider: 'fake', model: 'fake-model' },
    signal: new AbortController().signal,
  }
  return { provider, calls, request }
}

test('configured reasoning effort is passed when the model supports it', async () => {
  const { provider, calls, request } = await loadWithModel({
    reasoning: { efforts: [{ id: 'off' }, { id: 'high' }] },
  })
  const result = await provider.generate(request)
  assert.equal(result.title, '[cdc]配置推理档位')
  assert.equal(calls[0].reasoningEffort, 'high')
})

test('an unsupported configured effort keeps the provider default', async () => {
  const { provider, calls, request } = await loadWithModel({
    reasoning: { efforts: [{ id: 'off' }, { id: 'low' }] },
  })
  await provider.generate(request)
  assert.equal('reasoningEffort' in calls[0], false)
})

test('a model without reasoning metadata receives no effort override', async () => {
  const { provider, calls, request } = await loadWithModel({})
  await provider.generate(request)
  assert.equal('reasoningEffort' in calls[0], false)
})
