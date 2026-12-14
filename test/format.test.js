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
