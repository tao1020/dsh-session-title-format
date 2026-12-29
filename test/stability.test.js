import assert from 'node:assert/strict'
import test from 'node:test'

import {
  MIN_SUPPORTING_FRESH_MESSAGES_FOR_SHIFT,
  countSupportingFreshMessages,
  extractTerms,
  freshMessages,
  mainRequestSupports,
  shouldKeepCurrentTitle,
} from '../stability.js'

const providerId = 'session-title-format'

function snapshot(title, seqs, source = { kind: 'provider', provider: providerId }) {
  return { title, messageSeqs: seqs, source, eventSeq: 10, updatedAt: 1 }
}

function conversation(count, text = index => `第${index}轮：继续同一项工作`) {
  return Array.from({ length: count }, (_, index) => ({ seq: index + 1, text: text(index + 1) }))
}

const mainRequest = ['重做全局置顶插件，优化侧栏和本地搜索']
const foldFollowUps = [
  '工作区的折叠功能怎么没了？',
  '折叠功能需要恢复',
  '恢复折叠功能的开关',
]
const cdcFollowUps = [
  '现在开始测 changefeed 同步',
  'changefeed 同步延迟有点高',
  '继续看 changefeed 同步',
]

test('CJK runs become bigrams and Latin words become whole terms', () => {
  assert.deepEqual([...extractTerms('测试kafka changefeed')].sort(), [
    'changefeed', 'kafka', '测试',
  ])
  assert.deepEqual([...extractTerms('优化')], ['优化'])
})

test('a paraphrased early request supports the main-line wording, an unrelated detail does not', () => {
  assert.equal(mainRequestSupports('侧栏与本地搜索优化', mainRequest), true)
  assert.equal(mainRequestSupports('恢复折叠功能', mainRequest), false)
  assert.equal(mainRequestSupports('侧栏与本地搜索优化', []), false)
})

test('fresh messages are the human messages after the title watermark', () => {
  const messages = conversation(5)
  assert.deepEqual(freshMessages(messages, snapshot('[pins]工作', [2])).map(message => message.seq), [3, 4, 5])
  assert.deepEqual(freshMessages(messages, snapshot('[pins]工作', [5])), [])
  assert.equal(freshMessages(messages, snapshot('[pins]工作', [])).length, 5)
})

test('only messages that support the proposed task count toward a shift', () => {
  const fold = conversation(foldFollowUps.length, index => foldFollowUps[index - 1])
  assert.equal(countSupportingFreshMessages('恢复折叠功能', fold, snapshot('[pins]工作', [])), 3)

  const unrelated = conversation(3, index => [`今天天气怎么样`, '部署脚本在哪', 'CI 怎么又红了'][index - 1])
  assert.equal(countSupportingFreshMessages('恢复折叠功能', unrelated, snapshot('[pins]工作', [])), 0)
})

test('an absent title is always replaceable', () => {
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: undefined,
    candidate: '[pins]新标题',
    messages: conversation(2),
    mainRequestTexts: mainRequest,
    providerId,
  }), false)
})

test('a user rename is always kept', () => {
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('我的标题', [], { kind: 'user' }),
    candidate: '[pins]新标题',
    messages: conversation(2),
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('a fallback, another provider, placeholder, or unparsable title is never protected', () => {
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('恢复折叠功能', [1], { kind: 'fallback' }),
    candidate: '[pins]侧栏与本地搜索优化',
    messages: conversation(2),
    mainRequestTexts: mainRequest,
    providerId,
  }), false)
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('Sidebar search optimization', [1], { kind: 'provider', provider: 'shipped-provider' }),
    candidate: '[pins]侧栏与本地搜索优化',
    messages: conversation(2),
    mainRequestTexts: mainRequest,
    providerId,
  }), false)
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('3-[其他]整理设置页', [1]),
    candidate: '[pins]整理设置页',
    messages: conversation(2),
    mainRequestTexts: mainRequest,
    providerId,
  }), false)
})

test('three same-topic local follow-ups do not replace the main line', () => {
  const current = snapshot('[pins]侧栏与本地搜索优化', [1])
  const messages = [
    ...conversation(1),
    ...foldFollowUps.map((text, index) => ({ seq: index + 2, text })),
  ]
  assert.equal(countSupportingFreshMessages('恢复折叠功能', messages, current),
    MIN_SUPPORTING_FRESH_MESSAGES_FOR_SHIFT)
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: current,
    candidate: '[pins]恢复折叠功能',
    messages,
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('a main request that already covers the current title does not license a narrower title', () => {
  const mainRequestWithFold = ['重做全局置顶插件：恢复折叠功能，并优化侧栏和本地搜索']
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('[pins]侧栏与本地搜索优化', [1]),
    candidate: '[pins]恢复折叠功能',
    messages: conversation(2),
    mainRequestTexts: mainRequestWithFold,
    providerId,
  }), true)
})

test('renaming only the project while keeping the task is not a shift', () => {
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('[global-pins]侧栏与本地搜索优化', [1]),
    candidate: '[其他]侧栏与本地搜索优化',
    messages: conversation(4),
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('a placeholder project cannot replace a real project', () => {
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('[global-pins]侧栏与本地搜索优化', [1]),
    candidate: '[其他]测试changefeed同步',
    messages: [
      ...conversation(1),
      ...['现在开始测 changefeed 同步', 'changefeed 同步延迟有点高', '继续看 changefeed 同步']
        .map((text, index) => ({ seq: index + 2, text })),
    ],
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('three unrelated follow-ups do not open the gate either', () => {
  const unrelated = ['今天天气怎么样', '部署脚本在哪', 'CI 怎么又红了']
  const messages = [
    ...conversation(1),
    ...unrelated.map((text, index) => ({ seq: index + 2, text })),
  ]
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('[pins]侧栏与本地搜索优化', [1]),
    candidate: '[cdc]测试changefeed同步',
    messages,
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('a main-request-supported task recovers the main line inside the same project', () => {
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('1-[pins]恢复折叠功能', [1]),
    candidate: '[pins]侧栏与本地搜索优化',
    messages: conversation(2),
    mainRequestTexts: mainRequest,
    providerId,
  }), false)
})

test('a wider main-request-supported title is still recovered', () => {
  const mainRequestWithFold = ['重做全局置顶插件：恢复折叠功能，并优化侧栏和本地搜索']
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: snapshot('[pins]恢复折叠功能', [1]),
    candidate: '[pins]侧栏与本地搜索优化',
    messages: conversation(2),
    mainRequestTexts: mainRequestWithFold,
    providerId,
  }), false)
})

test('a sustained move to another project needs three supporting fresh messages', () => {
  const current = snapshot('[pins]侧栏与本地搜索优化', [1])
  const supported = [
    ...conversation(1),
    ...cdcFollowUps.map((text, index) => ({ seq: index + 2, text })),
  ]
  assert.equal(countSupportingFreshMessages('测试changefeed同步', supported, current),
    MIN_SUPPORTING_FRESH_MESSAGES_FOR_SHIFT)
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: current,
    candidate: '[cdc]测试changefeed同步',
    messages: supported,
    mainRequestTexts: mainRequest,
    providerId,
  }), false)

  const twoOnly = supported.slice(0, 3)
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: current,
    candidate: '[cdc]测试changefeed同步',
    messages: twoOnly,
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('slowly appending unsupported details inside the same project keeps the main line', () => {
  const current = snapshot('[global-pins]侧栏与本地搜索优化', [10])
  const messages = conversation(12, index => (index >= 10 ? `继续补一个筛选功能` : `第${index}轮：继续工作`))
  assert.equal(shouldKeepCurrentTitle({
    currentTitle: current,
    candidate: '[global-pins]侧栏与本地搜索优化并加筛选',
    messages,
    mainRequestTexts: mainRequest,
    providerId,
  }), true)
})

test('a safe large watermark and duplicate source seqs do not overflow or double-count', () => {
  const seqs = Array.from({ length: 200000 }, (_, index) => index + 1)
  const messages = [{ seq: 200001, text: '新消息' }, { seq: 200001, text: '重复条目' }, { seq: 200002, text: '下一条' }]
  assert.deepEqual(freshMessages(messages, snapshot('[pins]工作', seqs)).map(message => message.seq), [200001, 200002])
  assert.deepEqual(freshMessages(messages, snapshot('[pins]工作', [200001])).map(message => message.seq), [200002])
  assert.doesNotThrow(() => extractTerms('测试'.repeat(200000)))
})

test('a new phase needs only one fresh request but cannot rewrite the mission', () => {
  const keep = (candidate, text, title = '[app]APP 建设 · 前端', seq = 2) => shouldKeepCurrentTitle({
    currentTitle: snapshot(title, [1]), candidate, providerId,
    messages: [{ seq: 1, text: 'APP 建设，先做前端' }, { seq, text }],
    mainRequestTexts: ['APP 建设，先做前端'],
  })
  assert.equal(keep('[app]APP 建设 · 后端', '前端好了，现在做后端'), false)
  assert.equal(keep('[app]APP 建设 · 后端', '转到后端', '[app]APP 建设'), false)
  assert.equal(keep('[app]APP 建设 · 后端', '开始后端', '[app]APP建设前端'), false)
  assert.equal(keep('[app]APP · 后端', '开始后端', '[app]APP 建设'), true)
  assert.equal(keep('[app]APP 建设 · 后端', '继续'), true)
  assert.equal(keep('[app]APP 建设 · 后端', '后端', undefined, 1), true)
  assert.equal(keep('[app]后端 · 接口', '写后端接口'), true)
  assert.equal(keep('[app]APP 建设', '继续'), true)
  assert.equal(keep('[app]APP 建设 · 后端 · 接口', '后端接口'), true)
})
