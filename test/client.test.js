import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
const groups = [{
  id: 'p1', name: 'Provider One', models: [
    { id: 'alpha', name: 'Alpha One' },
    { id: 'beta', name: 'Beta' },
  ],
}, {
  id: 'p2', name: 'Provider Two', models: [{ id: 'gamma', name: 'Gamma' }, { id: 'delta', name: 'Delta' }],
}]

function flatten(children) {
  return children.flatMap(child => Array.isArray(child) ? flatten(child) : child == null || child === false ? [] : [child])
}

function text(node) {
  return typeof node === 'string' || typeof node === 'number' ? String(node) : node?.children?.map(text).join('') ?? ''
}

async function mount({ nativeAvailable, useNativeTitleModel, writable = true, routes = [{ provider: 'p1', model: 'alpha' }], deferred } = {}) {
  let definition
  new Function('window', source)({ __ModuleLoader__: { load(value) { definition = value } } })
  const hooks = []
  let cursor = 0
  let root
  let dirty = true
  let effects = []
  let effectsDone = false
  let component
  let props
  const setCalls = []
  let resolveSave
  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, p, ...children) { return { type, props: p ?? {}, children: flatten(children) } },
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
      return [hooks[index], next => {
        hooks[index] = typeof next === 'function' ? next(hooks[index]) : next
        dirty = true
      }]
    },
    useEffect(fn) { if (!effectsDone) effects.push(fn) },
  }
  const moduleExports = definition.factory(name => {
    assert.equal(name, 'react')
    return React
  })
  const render = () => {
    cursor = 0
    root = component(props)
    dirty = false
  }
  const flush = async () => {
    for (let round = 0; round < 12; round += 1) {
      await new Promise(resolve => setImmediate(resolve))
      if (dirty || !root) render()
    }
    if (effects.length > 0) {
      const initial = effects
      effects = []
      for (const effect of initial) effect()
      effectsDone = true
      for (let round = 0; round < 12; round += 1) {
        await new Promise(resolve => setImmediate(resolve))
        if (dirty) render()
      }
    }
  }
  moduleExports.apply({
    locale: { register: () => () => {}, bind: () => key => key },
    connection: { rpc: { call: async (channel, endpoint, payload) => {
      if (endpoint === 'get') {
        return { ok: true, value: { routes, reasoningEffort: 'off', writable, nativeAvailable, useNativeTitleModel } }
      }
      setCalls.push({ channel, endpoint, payload })
      if (deferred) return new Promise(resolve => { resolveSave = resolve })
      return { ok: true, value: { routes: payload.routes, reasoningEffort: payload.reasoningEffort } }
    } } },
    remote: { models: { catalog: async () => ({ ok: true, value: { groups } }) } },
    effect: () => {},
    slots: {
      inject: (_key, callback) => callback(),
      register: (_options, value) => { component = value; return () => {} },
    },
  })
  const registeredProps = { call: async (...args) => {
    const result = await (async () => {
      if (args[0] === 'set') {
        setCalls.push({ channel: '/session-title-format', endpoint: 'set', payload: args[1] })
        if (deferred) return new Promise(resolve => { resolveSave = resolve })
        return { ok: true, value: { routes: args[1].routes, reasoningEffort: args[1].reasoningEffort, useNativeTitleModel: args[1].useNativeTitleModel } }
      }
      return { ok: true, value: { routes, reasoningEffort: 'off', writable, nativeAvailable, useNativeTitleModel } }
    })()
    if (!result?.ok) throw new Error(result?.error?.message || 'Request failed')
    return result.value
  }, loadCatalog: async () => ({ groups }) }
  props = registeredProps
  render()
  await flush()
  const nodes = (predicate) => {
    const result = []
    const visit = node => {
      if (Array.isArray(node)) return node.forEach(visit)
      if (!node || typeof node !== 'object') return
      if (predicate(node)) result.push(node)
      visit(node.children)
    }
    visit(root)
    return result
  }
  return {
    nodes,
    flush,
    setCalls,
    get resolveSave() { return resolveSave },
    rerender: () => { render(); return flush() },
  }
}

const byId = (ui, id) => ui.nodes(node => node.props.id === id)
const byText = (ui, label) => ui.nodes(node => node.type === 'button' && text(node) === label)

test('the settings view locks every mutation control in a read-only profile', async () => {
  const ui = await mount({ writable: false, routes: [{ provider: 'p1', model: 'alpha' }] })
  assert.ok(text(ui.nodes(node => node.type === 'section')[0]).includes('readOnly'))
  const buttons = ui.nodes(node => node.type === 'button')
  assert.ok(buttons.length >= 5)
  assert.ok(buttons.every(button => button.props.disabled === true))
  const searches = byId(ui, 'stf-search')
  assert.equal(searches.length, 1)
  assert.equal(searches[0].props.disabled, true)
  assert.equal(byId(ui, 'stf-add-model')[0].props.disabled, true)
  assert.equal(byId(ui, 'stf-reasoning-effort')[0].props.disabled, true)
})

test('search filters the catalog, pin moves to first, undo restores, save submits snapshot', async () => {
  const ui = await mount({ routes: [{ provider: 'p1', model: 'alpha' }, { provider: 'p2', model: 'gamma' }] })
  const search = byId(ui, 'stf-search')[0]
  search.props.onChange({ target: { value: 'beta' } })
  await ui.flush()
  let select = byId(ui, 'stf-add-model')[0]
  const values = []
  const collect = node => {
    if (Array.isArray(node)) return node.forEach(collect)
    if (!node || typeof node !== 'object') return
    if (node.type === 'option') values.push(node.props.value)
    collect(node.children)
  }
  collect(select.children)
  assert.ok(values.includes(JSON.stringify(['p1', 'beta'])))
  assert.ok(!values.includes(JSON.stringify(['p1', 'alpha'])))
  select.props.onChange({ target: { value: JSON.stringify(['p1', 'beta']) } })
  await ui.flush()
  byId(ui, 'stf-search')[0].props.onChange({ target: { value: '' } })
  await ui.flush()
  select = byId(ui, 'stf-add-model')[0]
  assert.equal(select.props.value, '')
  const remaining = []
  const collectRemaining = node => {
    if (Array.isArray(node)) return node.forEach(collectRemaining)
    if (!node || typeof node !== 'object') return
    if (node.type === 'option') remaining.push(node.props.value)
    collectRemaining(node.children)
  }
  collectRemaining(select.children)
  assert.ok(remaining.includes(JSON.stringify(['p2', 'delta'])))
  assert.ok(!remaining.includes(JSON.stringify(['p1', 'beta'])))
  const pin = ui.nodes(node => node.type === 'button' && node.props['aria-label'] === 'first p1/beta')[0]
  assert.ok(pin)
  pin.props.onClick()
  await ui.flush()
  const models = ui.nodes(node => node.props.className === 'stf-model').map(text)
  assert.deepEqual(models, ['Beta (beta)', 'Alpha One (alpha)', 'Gamma (gamma)'])

  byText(ui, 'undo')[0].props.onClick()
  await ui.flush()
  const afterUndo = ui.nodes(node => node.props.className === 'stf-model').map(text)
  assert.deepEqual(afterUndo, ['Alpha One (alpha)', 'Gamma (gamma)'])
  assert.equal(byText(ui, 'save')[0].props.disabled, true)

  ui.nodes(node => node.type === 'button' && node.props['aria-label'] === 'first p2/gamma')[0].props.onClick()
  await ui.flush()
  byId(ui, 'stf-reasoning-effort')[0].props.onChange({ target: { value: 'high' } })
  await ui.flush()
  await byText(ui, 'save')[0].props.onClick()
  await ui.flush()
  assert.equal(ui.setCalls.length, 1)
  const payload = ui.setCalls[0].payload
  assert.deepEqual(payload.routes, [{ provider: 'p2', model: 'gamma' }, { provider: 'p1', model: 'alpha' }])
  assert.equal(payload.reasoningEffort, 'high')
  assert.equal(payload.expected, JSON.stringify([[['p1', 'alpha'], ['p2', 'gamma']], 'off']))
  assert.ok(text(ui.nodes(node => node.type === 'section')[0]).includes('saved'))
})

test('a missing or mismatched save acknowledgement preserves the unsaved draft', async () => {
  for (const value of [{}, { routes: [], reasoningEffort: 'low' }, { routes: [{ provider: 'p1', model: 'alpha' }], reasoningEffort: 'off' }]) {
    const ui = await mount({ deferred: true })
    byId(ui, 'stf-reasoning-effort')[0].props.onChange({ target: { value: 'low' } })
    await ui.flush()
    byText(ui, 'save')[0].props.onClick()
    ui.resolveSave({ ok: true, value })
    await ui.flush()
    assert.match(text(ui.nodes(node => node.type === 'section')[0]), /saveError/)
    assert.equal(byId(ui, 'stf-reasoning-effort')[0].props.value, 'low')
    assert.equal(byText(ui, 'save')[0].props.disabled, false)
  }
})

test('all controls are locked while save is pending and released on failure for retry or reload', async () => {
  const ui = await mount({ routes: [{ provider: 'p1', model: 'alpha' }], deferred: true })
  byId(ui, 'stf-reasoning-effort')[0].props.onChange({ target: { value: 'low' } })
  await ui.flush()
  byText(ui, 'save')[0].props.onClick()
  await ui.flush()
  assert.equal(ui.setCalls.length, 1)
  const during = ui.nodes(node => node.type === 'button')
  assert.ok(during.every(button => button.props.disabled === true))
  assert.equal(byId(ui, 'stf-search')[0].props.disabled, true)
  assert.ok(text(ui.nodes(node => node.type === 'section')[0]).includes('saving'))
  ui.resolveSave({ ok: false, error: { message: 'Title settings changed in another window. Reload before saving.' } })
  await ui.flush()
  assert.ok(text(ui.nodes(node => node.type === 'section')[0]).includes('saveError'))
  assert.ok(text(ui.nodes(node => node.type === 'section')[0]).includes('changed in another window'))
  assert.ok(byText(ui, 'reload').length === 1)
})

test('an unavailable native slot stays checked and can be disabled', async () => {
  const ui = await mount({ routes: [], useNativeTitleModel: true })
  const checkbox = byId(ui, 'stf-native')[0].props
  assert.equal(checkbox.checked, true)
  assert.equal(checkbox.disabled, false)
  assert.equal(text(byId(ui, checkbox['aria-describedby'])[0]), 'nativeMissing')
  checkbox.onChange({ target: { checked: false } })
  await ui.flush()
  byText(ui, 'save')[0].props.onClick()
  await ui.flush()
  assert.equal(ui.setCalls[0].payload.useNativeTitleModel, false)
})

test('native titles require opt-in, show the disclosure, lock effort and support reset', async () => {
  assert.equal(byId(await mount({ routes: [] }), 'stf-native').length, 0)
  assert.equal(byId(await mount({ nativeAvailable: true }), 'stf-native').length, 0)
  const options = { routes: [], nativeAvailable: true }
  assert.equal(byId(await mount({ ...options, writable: false }), 'stf-native')[0].props.disabled, true)
  const ui = await mount(options)
  const checkbox = () => byId(ui, 'stf-native')[0].props
  assert.equal(checkbox().checked, false)
  assert.equal(text(byId(ui, checkbox()['aria-describedby'])[0]), 'nativeHint')
  checkbox().onChange({ target: { checked: true } })
  await ui.flush()
  assert.equal(byId(ui, 'stf-reasoning-effort')[0].props.disabled, true)
  byText(ui, 'save')[0].props.onClick()
  await ui.flush()
  assert.equal(ui.setCalls[0].payload.useNativeTitleModel, true)
  byText(ui, 'reset')[0].props.onClick()
  await ui.flush()
  assert.equal(checkbox().checked, false)
  byText(ui, 'save')[0].props.onClick()
  await ui.flush()
  assert.equal(ui.setCalls[1].payload.useNativeTitleModel, false)
  assert.equal(ui.setCalls[1].payload.expected, JSON.stringify([[], 'off', true]))
})
