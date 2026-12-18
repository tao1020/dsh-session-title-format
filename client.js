window.__ModuleLoader__.load({
  id: '@local/session-title-format',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useState } = React

    const NS = 'session-title-format'
    const CHANNEL = '/session-title-format'
    const EFFORTS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

    const zh = {
      title: '标题模型',
      description: '设置自动生成会话标题时使用的模型。按优先级从高到低依次尝试，前一个模型不可用或请求失败时会自动回退到下一个。',
      priority: '优先级',
      empty: '尚未配置模型，当前使用会话所选的模型生成标题。',
      addModel: '添加模型',
      selectPlaceholder: '选择一个模型…',
      noModels: '没有可选模型，请先在「模型」设置中配置模型提供商。',
      noMoreModels: '所有可选模型都已添加。',
      save: '保存',
      saving: '保存中…',
      saved: '已保存，后续标题生成会按新顺序尝试。',
      reset: '恢复为跟随会话模型',
      resetHint: '清空模型列表并保存后，标题将使用每个会话自己选择的模型。',
      remove: '移除',
      moveUp: '上移',
      moveDown: '下移',
      unavailable: '当前不可用',
      readOnly: '当前 profile 不支持在这里保存配置。',
      loading: '加载中…',
      retry: '重试',
      loadError: '加载设置失败',
      saveError: '保存失败',
      catalogError: '加载模型列表失败',
      currentModel: '使用当前会话模型',
      reasoningEffort: '推理档位',
      reasoningEffortHint: '仅在模型支持该档位时生效；模型没有推理元数据时使用 provider 默认。',
    }

    const en = {
      title: 'Title models',
      description: 'Choose the models used to generate session titles. Models are tried in priority order; if one is unavailable or fails, the next one is used automatically.',
      priority: 'Priority',
      empty: 'No models configured. Titles currently use the model selected by each session.',
      addModel: 'Add model',
      selectPlaceholder: 'Select a model…',
      noModels: 'No models are available. Configure a model provider in Models settings first.',
      noMoreModels: 'All available models are already added.',
      save: 'Save',
      saving: 'Saving…',
      saved: 'Saved. Future titles will try the new order.',
      reset: 'Use session model instead',
      resetHint: 'Saving an empty list makes titles use the model each session selects.',
      remove: 'Remove',
      moveUp: 'Move up',
      moveDown: 'Move down',
      unavailable: 'Unavailable now',
      readOnly: 'This profile cannot save the configuration here.',
      loading: 'Loading…',
      retry: 'Retry',
      loadError: 'Failed to load settings',
      saveError: 'Failed to save',
      catalogError: 'Failed to load the model list',
      currentModel: 'Uses the current session model',
      reasoningEffort: 'Reasoning effort',
      reasoningEffortHint: 'Applied only when the model advertises this effort; a model without reasoning metadata keeps the provider default.',
    }

    const STYLES = `
.stf-page{max-width:760px;padding:24px;box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:14px;line-height:1.55}
.stf-head h2{font-size:23px;line-height:1.25;margin:0 0 8px;font-weight:650}
.stf-desc{color:var(--dsw-alias-label-secondary);margin:0 0 18px}
.stf-card{border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);padding:16px;margin-bottom:14px}
.stf-card h3{margin:0 0 10px;font-size:14px;font-weight:600}
.stf-muted{color:var(--dsw-alias-label-secondary);margin:0}
.stf-rows{display:flex;flex-direction:column}
.stf-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.stf-row:last-child{border-bottom:none}
.stf-priority{flex:none;min-width:80px;color:var(--dsw-alias-label-secondary);font-size:12px}
.stf-info{flex:1;min-width:0}
.stf-model{overflow-wrap:anywhere}
.stf-provider{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:2px;overflow-wrap:anywhere}
.stf-badge{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary);font-size:12px;vertical-align:middle}
.stf-row-actions{display:flex;gap:6px;flex:none}
.stf-add{display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap}
.stf-add-label{font-weight:500}
.stf-select{min-width:260px;flex:1;padding:7px 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit}
.stf-btn{padding:6px 12px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}
.stf-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.stf-btn:disabled{opacity:.5;cursor:not-allowed}
.stf-btn.primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.stf-btn.small{padding:3px 8px;font-size:12px}
.stf-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px}
.stf-notice{margin-top:12px;color:var(--dsw-alias-state-success-primary)}
.stf-error{margin-top:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.stf-warn{margin-top:12px;color:var(--dsw-alias-state-warn-primary);overflow-wrap:anywhere}
.stf-hint{margin-top:8px;color:var(--dsw-alias-label-secondary);font-size:12px}
`

    function modelText(group, model) {
      return model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id
    }

    function TitleModelsSection(props) {
      const t = props.t || props.tr || (key => key)
      const { call, loadCatalog } = props
      const [phase, setPhase] = useState('loading')
      const [error, setError] = useState(null)
      const [catalog, setCatalog] = useState(null)
      const [catalogError, setCatalogError] = useState(null)
      const [saved, setSaved] = useState([])
      const [draft, setDraft] = useState([])
      const [writable, setWritable] = useState(false)
      const [pick, setPick] = useState('')
      const [saving, setSaving] = useState(false)
      const [saveError, setSaveError] = useState(null)
      const [notice, setNotice] = useState(false)
      const [savedEffort, setSavedEffort] = useState('off')
      const [draftEffort, setDraftEffort] = useState('off')

      async function load() {
        setPhase('loading')
        setError(null)
        setCatalogError(null)
        setSaveError(null)
        setNotice(false)
        try {
          const [config, nextCatalog] = await Promise.all([
            call('get', {}),
            loadCatalog().catch(err => {
              setCatalogError(err instanceof Error ? err.message : String(err))
              return null
            }),
          ])
          const routes = Array.isArray(config?.routes) ? config.routes : []
          setSaved(routes)
          setDraft(routes.map(route => ({ provider: route.provider, model: route.model })))
          setWritable(Boolean(config?.writable))
          const effort = typeof config?.reasoningEffort === 'string' ? config.reasoningEffort : 'off'
          setSavedEffort(effort)
          setDraftEffort(effort)
          setCatalog(nextCatalog)
          setPhase('ready')
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err))
          setPhase('error')
        }
      }

      useEffect(() => {
        void load()
      }, [])

      const groups = Array.isArray(catalog?.groups) ? catalog.groups : []
      const used = new Set(draft.map(route => `${route.provider}\u0000${route.model}`))
      const selectableGroups = groups
        .map(group => ({
          id: group.id,
          name: group.name || group.id,
          models: (Array.isArray(group.models) ? group.models : []).filter(model => !used.has(`${group.id}\u0000${model.id}`)),
        }))
        .filter(group => group.models.length > 0)

      function describeRoute(route) {
        const group = groups.find(entry => entry.id === route.provider)
        const model = group && Array.isArray(group.models) ? group.models.find(entry => entry.id === route.model) : undefined
        if (model === undefined || group === undefined) {
          return { providerName: route.provider, modelName: route.model, available: false }
        }
        return { providerName: group.name || group.id, modelName: modelText(group, model), available: true }
      }

      function move(index, delta) {
        const target = index + delta
        if (target < 0 || target >= draft.length) return
        const next = [...draft]
        const [item] = next.splice(index, 1)
        next.splice(target, 0, item)
        setDraft(next)
        setNotice(false)
      }

      function removeAt(index) {
        setDraft(draft.filter((_, position) => position !== index))
        setNotice(false)
      }

      function addPicked(value) {
        setPick('')
        if (!value) return
        let pair
        try {
          pair = JSON.parse(value)
        } catch {
          return
        }
        if (!Array.isArray(pair) || pair.length !== 2) return
        const [provider, model] = pair
        const key = `${provider}\u0000${model}`
        if (draft.some(route => `${route.provider}\u0000${route.model}` === key)) return
        setDraft([...draft, { provider, model }])
        setNotice(false)
      }

      async function save() {
        setSaving(true)
        setSaveError(null)
        setNotice(false)
        try {
          const result = await call('set', { routes: draft, reasoningEffort: draftEffort })
          const routes = Array.isArray(result?.routes) ? result.routes : draft
          setSaved(routes.map(route => ({ provider: route.provider, model: route.model })))
          setDraft(routes.map(route => ({ provider: route.provider, model: route.model })))
          const effort = typeof result?.reasoningEffort === 'string' ? result.reasoningEffort : draftEffort
          setSavedEffort(effort)
          setDraftEffort(effort)
          setNotice(true)
        } catch (err) {
          setSaveError(err instanceof Error ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const dirty = JSON.stringify(saved) !== JSON.stringify(draft) || savedEffort !== draftEffort

      return h(
        'section',
        { 'aria-label': t('title'), className: 'stf-page' },
        h('style', null, STYLES),
        h(
          'header',
          { className: 'stf-head' },
          h('h2', null, t('title')),
          h('p', { className: 'stf-desc' }, t('description')),
        ),
        phase === 'loading'
          ? h('p', { className: 'stf-muted' }, t('loading'))
          : phase === 'error'
            ? h(
                'div',
                { className: 'stf-card' },
                h('p', { role: 'alert', className: 'stf-error' }, `${t('loadError')}: ${error || ''}`),
                h('div', { className: 'stf-actions' }, h('button', { type: 'button', className: 'stf-btn', onClick: () => void load() }, t('retry'))),
              )
            : h(
                React.Fragment,
                null,
                catalogError
                  ? h('div', { role: 'alert', className: 'stf-warn' }, `${t('catalogError')}: ${catalogError}`)
                  : null,
                !writable ? h('div', { role: 'status', className: 'stf-warn' }, t('readOnly')) : null,
                h(
                  'div',
                  { className: 'stf-card' },
                  h('h3', null, t('priority')),
                  draft.length === 0
                    ? h('p', { className: 'stf-muted' }, t('empty'))
                    : h(
                        'div',
                        { className: 'stf-rows' },
                        draft.map((route, index) => {
                          const info = describeRoute(route)
                          return h(
                            'div',
                            { key: `${route.provider}\u0000${route.model}`, className: 'stf-row' },
                            h('div', { className: 'stf-priority' }, `${t('priority')} ${index + 1}`),
                            h(
                              'div',
                              { className: 'stf-info' },
                              h(
                                'div',
                                { className: 'stf-model' },
                                info.modelName,
                                info.available
                                  ? null
                                  : h('span', { className: 'stf-badge' }, t('unavailable')),
                              ),
                              h('div', { className: 'stf-provider' }, info.providerName),
                            ),
                            h(
                              'div',
                              { className: 'stf-row-actions' },
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'stf-btn small',
                                  'aria-label': t('moveUp'),
                                  title: t('moveUp'),
                                  disabled: index === 0,
                                  onClick: () => move(index, -1),
                                },
                                '↑',
                              ),
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'stf-btn small',
                                  'aria-label': t('moveDown'),
                                  title: t('moveDown'),
                                  disabled: index === draft.length - 1,
                                  onClick: () => move(index, 1),
                                },
                                '↓',
                              ),
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'stf-btn small',
                                  'aria-label': t('remove'),
                                  title: t('remove'),
                                  onClick: () => removeAt(index),
                                },
                                t('remove'),
                              ),
                            ),
                          )
                        }),
                      ),
                  h(
                    'div',
                    { className: 'stf-add' },
                    h('label', { className: 'stf-add-label', htmlFor: 'stf-add-model' }, t('addModel')),
                    groups.length === 0
                      ? h('p', { className: 'stf-muted' }, t('noModels'))
                      : selectableGroups.length === 0
                        ? h('p', { className: 'stf-muted' }, t('noMoreModels'))
                        : h(
                            'select',
                            {
                              id: 'stf-add-model',
                              className: 'stf-select',
                              value: pick,
                              disabled: !writable || saving,
                              onChange: event => addPicked(event.target.value),
                            },
                            h('option', { value: '' }, t('selectPlaceholder')),
                            selectableGroups.map(group =>
                              h(
                                'optgroup',
                                { key: group.id, label: group.name },
                                group.models.map(model =>
                                  h(
                                    'option',
                                    { key: model.id, value: JSON.stringify([group.id, model.id]) },
                                    modelText(group, model),
                                  ),
                                ),
                              ),
                            ),
                          ),
                  ),
                  h(
                    'div',
                    { className: 'stf-add' },
                    h('label', { className: 'stf-add-label', htmlFor: 'stf-reasoning-effort' }, t('reasoningEffort')),
                    h(
                      'select',
                      {
                        id: 'stf-reasoning-effort',
                        className: 'stf-select',
                        value: draftEffort,
                        disabled: !writable || saving,
                        onChange: event => { setDraftEffort(event.target.value); setNotice(false) },
                      },
                      EFFORTS.map(effort => h('option', { key: effort, value: effort }, effort)),
                    ),
                    h('p', { className: 'stf-hint' }, t('reasoningEffortHint')),
                  ),
                  h(
                    'div',
                    { className: 'stf-actions' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'stf-btn',
                        disabled: !writable || saving || draft.length === 0,
                        onClick: () => {
                          setDraft([])
                          setNotice(false)
                          setSaveError(null)
                        },
                      },
                      t('reset'),
                    ),
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'stf-btn primary',
                        disabled: !writable || saving || !dirty,
                        onClick: () => void save(),
                      },
                      saving ? t('saving') : t('save'),
                    ),
                  ),
                  h('p', { className: 'stf-hint' }, t('resetHint')),
                ),
                saveError ? h('p', { role: 'alert', className: 'stf-error' }, `${t('saveError')}: ${saveError}`) : null,
                notice ? h('p', { role: 'status', className: 'stf-notice' }, t('saved')) : null,
              ),
      )
    }

    const inject = ['slots', 'locale', 'connection', 'remote', 'remote.models']

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'session-title-format: dictionaries')
      const t = ctx.locale.bind(NS)
      const call = async (endpoint, payload) => {
        const result = await ctx.connection.rpc.call(CHANNEL, endpoint, payload)
        if (!result || result.ok !== true) {
          throw new Error(result?.error?.message || 'Request failed')
        }
        return result.value
      }
      const loadCatalog = async () => {
        const result = await ctx.remote.models.catalog()
        if (!result || result.ok !== true) {
          throw new Error(result?.error?.message || 'Failed to load models')
        }
        return result.value
      }
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          {
            name: 'settings.section',
            id: 'session-title-format',
            order: 12,
            label: () => t('title'),
            locale: NS,
            inject: () => ({ call, loadCatalog, tr: t }),
          },
          TitleModelsSection,
        ),
      )
    }

    return { inject, apply }
  },
})
