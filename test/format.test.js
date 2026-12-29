import assert from 'node:assert/strict'
import test from 'node:test'
import { formatTitleFromText, parseTitleParts, MAX_TITLE_BYTES } from '../format.js'

test('drops a stale number and keeps the wording', () => {
  assert.equal(formatTitleFromText('3-[cdc]测试kafkachangefeed'), '[cdc]测试kafkachangefeed')
  assert.equal(formatTitleFromText('99 - [clinic] 修复登录'), '[clinic]修复登录')
})

test('accepts a bare phrase and uses the placeholder component', () => {
  assert.equal(formatTitleFromText('fix kafka changefeed lag'), '[其他]fix kafka changefeed lag')
})

test('strips emphasis, quotes, and trailing newlines', () => {
  assert.equal(formatTitleFromText('**“2-[premium]调整计费”**\nand a second line'), '[premium]调整计费')
  assert.equal(formatTitleFromText('```\n1-[essential]扩容测试\n```'), '[essential]扩容测试')
})

test('drops surplus brackets', () => {
  assert.equal(formatTitleFromText('5-[cdc][clinic]测试变更流'), '[cdc]测试变更流')
})

test('focus and goal have a single readable separator without changing names or code', () => {
  for (const raw of ['Kafka 同步 · 排查延迟', 'Kafka 同步｜排查延迟', 'Kafka 同步 | 排查延迟', 'Kafka 同步 · ｜ | 排查延迟']) {
    const title = formatTitleFromText(`3-【cdc】${raw}`)
    assert.equal(title, '[cdc]Kafka 同步 · 排查延迟')
    assert.equal(formatTitleFromText(title), title)
  }
  assert.equal(formatTitleFromText('[电影]让·雷诺 · 整理作品'), '[电影]让·雷诺 · 整理作品')
  assert.equal(formatTitleFromText('[parser]A|B · fix matching'), '[parser]A|B · fix matching')
})

test('missing or clipped title parts never leave an orphan separator', () => {
  assert.equal(formatTitleFromText('[auth] · 登录回调'), '[auth]登录回调')
  assert.equal(formatTitleFromText('[auth]登录回调 · '), '[auth]登录回调')
  assert.equal(formatTitleFromText('[auth]｜ · |'), undefined)
  const focus = '字'.repeat(37)
  assert.equal(formatTitleFromText(`[api]${focus} · 测试`), `[api]${focus}`)
  const long = 'a'.repeat(46)
  assert.equal(formatTitleFromText(`[api]${long} · test`), `[api]${long}`)
})

test('returns undefined when the model produced no words', () => {
  assert.equal(formatTitleFromText(''), undefined)
  assert.equal(formatTitleFromText('   \n\n - [ ] '), undefined)
})

test('fits the service byte ceiling without cutting the project', () => {
  const title = formatTitleFromText(`2-[cdc]${'测'.repeat(80)}`)
  assert.ok(Buffer.byteLength(title, 'utf8') <= MAX_TITLE_BYTES)
  assert.ok(title.startsWith('[cdc]测'))
})

test('parses numbered and unnumbered titles for the main-line comparison', () => {
  assert.deepEqual(parseTitleParts('7-[cdc]测试变更流'), { component: 'cdc', task: '测试变更流' })
  assert.deepEqual(parseTitleParts('[cdc]测试变更流'), { component: 'cdc', task: '测试变更流' })
  assert.deepEqual(parseTitleParts('fix kafka lag'), { component: '其他', task: 'fix kafka lag' })
})

test('normalizes full-width brackets and preserves 404, versions, and bare status wording', () => {
  assert.equal(formatTitleFromText('［clinic］修复登录'), '[clinic]修复登录')
  assert.equal(formatTitleFromText('【clinic】修复登录'), '[clinic]修复登录')
  assert.equal(formatTitleFromText('修复 404 页面'), '[其他]修复 404 页面')
  assert.equal(formatTitleFromText('升级 404 路由'), '[其他]升级 404 路由')
  assert.equal(formatTitleFromText('3.14 版本兼容'), '[其他]3.14 版本兼容')
  assert.equal(formatTitleFromText('1. 检查回归'), '[其他]检查回归')
  assert.equal(formatTitleFromText('3-[api]修复404'), '[api]修复404')
})

test('120 bytes are cut at grapheme boundaries without splitting combining marks or emoji', () => {
  const combining = 'e\u0301'
  const family = '👨‍👩‍👧‍👦'
  const flag = '🇨🇳'
  for (const unit of [combining, family, flag]) {
    const title = formatTitleFromText(`[接口]${'a'.repeat(30)}${unit.repeat(50)}`)
    assert.ok(Buffer.byteLength(title, 'utf8') <= MAX_TITLE_BYTES)
    assert.ok(!title.includes('\ufffd'))
    const tail = title.slice(title.indexOf('a'.repeat(30)) + 30)
    assert.equal(tail.length % unit.length, 0)
  }
})

test('bidi controls cannot survive title cleanup and oversized output is bounded', () => {
  const title = formatTitleFromText('[cdc]\u202e隐藏\u2066任务\u2069\u200b')
  assert.ok(!/[\p{Bidi_Control}\u200b]/u.test(title))
  const huge = `[cdc]${'x'.repeat(200000)}`
  assert.ok(Buffer.byteLength(formatTitleFromText(huge), 'utf8') <= MAX_TITLE_BYTES)
})
