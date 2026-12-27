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
      empty: '保存后使用会话所选的模型生成标题。',
      native: '使用 DSH 原生会话标题模型和推理档位',
      nativeHint: '保存后，DSH 可能把会话内容发给其他提供商，并产生费用。如果会话标题偏好设置缺失或已停用，DSH 会使用共享辅助模型策略（包括自动选择）。',
      nativeMissing: '原生标题服务不可用，已暂停生成标题。取消勾选并保存可改用会话模型。',
      addModel: '添加模型',
      filter: '按提供商、模型名称或 ID 筛选',
      noMatch: '没有匹配的可添加模型，请换个关键词。',
      limit: '最多添加 20 个模型。请先移除一个再添加。',
      first: '置顶',
      undo: '撤销未保存的修改',
      dirty: '有未保存的修改',
      reload: '放弃修改并重新加载',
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
      unconfirmed: '没有收到匹配的保存结果。草稿已保留，请重新加载后核对。',
      catalogError: '加载模型列表失败',
      currentModel: '使用当前会话模型',
      reasoningEffort: '推理档位',
      reasoningEffortHint: '仅在模型支持该档位时生效；模型没有推理元数据时使用 provider 默认。',
    }

    const en = {
      title: 'Title models',
      description: 'Choose the models used to generate session titles. Models are tried in priority order; if one is unavailable or fails, the next one is used automatically.',
      priority: 'Priority',
      empty: 'Saving uses the model selected by each session.',
      native: 'Use the DSH session title model and reasoning effort',
      nativeHint: 'DSH may send conversation content to another provider and incur charges. If the title preference row is missing or disabled, DSH uses the shared auxiliary policy, including Automatic.',
      nativeMissing: 'Native title service unavailable. Title generation is paused. Uncheck and save to use the session model.',
      addModel: 'Add model',
      filter: 'Filter by provider, model name or ID',
      noMatch: 'No available models match. Try a different search.',
      limit: 'Limit of 20 models reached. Remove one to add another.',
      first: 'Move to top',
      undo: 'Discard changes',
      dirty: 'Unsaved changes',
      reload: 'Discard changes and reload',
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
      unconfirmed: 'The save response did not match. Your draft is preserved. Reload to verify.',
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
.stf-rows{padding:0;margin:0;list-style:none}
.stf-row:first-child .stf-priority{color:var(--dsw-alias-brand-primary);font-weight:650}
.stf-row{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.stf-row:last-child{border-bottom:none}
.stf-priority{flex:none;min-width:80px;color:var(--dsw-alias-label-secondary);font-size:12px}
.stf-info{flex:1;min-width:0}
.stf-model{overflow-wrap:anywhere}
.stf-provider{color:var(--dsw-alias-label-secondary);font-size:12px;margin-top:2px;overflow-wrap:anywhere}
.stf-badge{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:999px;border:1px solid var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary);font-size:12px;vertical-align:middle}
.stf-row-actions{display:flex;gap:6px;flex-wrap:wrap;max-width:100%}
.stf-add{display:flex;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap}
.stf-add-label{font-weight:500}
.stf-select{box-sizing:border-box;min-width:0;max-width:100%;flex:1 1 16rem;padding:7px 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit}
.stf-page{container-type:inline-size}
.stf-page :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
@container (max-width:32rem){.stf-row{flex-wrap:wrap}.stf-row-actions{flex-basis:100%}}
@media (pointer:coarse){.stf-page :is(button,select,input){min-block-size:48px;min-inline-size:48px;font-size:1rem}}
.stf-btn{padding:6px 12px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}
.stf-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.stf-btn:disabled{opacity:.5;cursor:not-allowed}
.stf-btn.primary{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.stf-btn.small{padding:3px 8px;font-size:12px}
.stf-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:16px}
.stf-notice{margin-top:12px;color:var(--dsw-alias-state-success-primary)}
.stf-error{margin-top:12px;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}
.stf-warn{margin-top:12px;color:var(--dsw-alias-state-warn-primary);overflow-wrap:anywhere}
.stf-native{display:inline-flex;align-items:center;min-block-size:44px;gap:.65rem;cursor:pointer}
.stf-native:has(:disabled){opacity:.65;cursor:not-allowed}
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
      const [query, setQuery] = useState('')
      const [saving, setSaving] = useState(false)
      const [saveError, setSaveError] = useState(null)
      const [notice, setNotice] = useState(false)
      const [available, setAvailable] = useState(false)
      const [savedNative, setSavedNative] = useState(false)
      const [native, setNative] = useState(false)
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
          if (!Array.isArray(config?.routes)) throw new Error(t('loadError'))
          const routes = config.routes
          setAvailable(config.nativeAvailable === true)
          setSavedNative(config.useNativeTitleModel === true)
          setNative(config.useNativeTitleModel === true)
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

      const locked = !writable || saving
      const full = draft.length >= 20
      const terms = query.trim().toLowerCase().split(/\s+/u)
      const groups = Array.isArray(catalog?.groups) ? catalog.groups : []
      const used = new Set(draft.map(route => `${route.provider}\u0000${route.model}`))
      const selectableGroups = groups
        .map(group => ({
          id: group.id,
          name: group.name || group.id,
          models: (Array.isArray(group.models) ? group.models : []).filter(model => {
            const text = [group.id, group.name, model.id, model.name].join(' ').toLowerCase()
            return !used.has(`${group.id}\u0000${model.id}`) && terms.every(term => text.includes(term))
          }),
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
        if (!value || locked || full) return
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
        setNative(false)
        setDraft([...draft, { provider, model }])
        setNotice(false)
      }

      async function save() {
        if (locked || !dirty) return
        setSaving(true)
        setSaveError(null)
        setNotice(false)
        try {
          const expected = JSON.stringify([saved.map(({ provider, model }) => [provider, model]), savedEffort, ...savedNative ? [true] : []])
          const result = await call('set', { routes: draft, reasoningEffort: draftEffort, expected,
            ...native || savedNative ? { useNativeTitleModel: native } : {},
          })
          if ((result?.useNativeTitleModel === true) !== native || result?.reasoningEffort !== draftEffort || !Array.isArray(result.routes) ||
            result.routes.length !== draft.length || draft.some(({ provider, model }, index) =>
              result.routes[index]?.provider !== provider || result.routes[index]?.model !== model)) {
            throw new Error(t('unconfirmed'))
          }
          setSavedNative(native)
          setSaved(draft)
          setSavedEffort(draftEffort)
          setNotice(true)
        } catch (err) {
          setSaveError(err instanceof Error ? err.message : String(err))
        } finally {
          setSaving(false)
        }
      }

      const dirty = savedNative !== native || JSON.stringify(saved) !== JSON.stringify(draft) || savedEffort !== draftEffort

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
                  h('h3', null, `${t('priority')} · ${draft.length}/20`),
                  draft.length === 0
                    ? h(React.Fragment, null,
                        (available || savedNative) && h('label', { className: 'stf-native' },
                          h('input', {
                            id: 'stf-native', type: 'checkbox', checked: native, disabled: locked || (!available && !native),
                            'aria-describedby': 'stf-native-hint',
                            onChange: event => { setNative(event.target.checked); setNotice(false) },
                          }), t('native')),
                        (available || savedNative) && h('p', { id: 'stf-native-hint', className: 'stf-hint' }, t(available ? 'nativeHint' : 'nativeMissing')),
                        !native && h('p', { className: 'stf-muted' }, t('empty')))
                    : h(
                        'ol',
                        { className: 'stf-rows', role: 'list' },
                        draft.map((route, index) => {
                          const info = describeRoute(route)
                          return h(
                            'li',
                            { key: `${route.provider}\u0000${route.model}`, className: 'stf-row' },
                            h('div', { className: 'stf-priority' }, `${t('priority')} ${index + 1}`),
                            h(
                              'div',
                              { className: 'stf-info' },
                              h(
                                'div',
                                { className: 'stf-model' },
                                info.modelName,
                                info.available || catalogError
                                  ? null
                                  : h('span', { className: 'stf-badge' }, t('unavailable')),
                              ),
                              h('div', { className: 'stf-provider' }, info.providerName),
                            ),
                            h(
                              'div',
                              { className: 'stf-row-actions' },
                              h('button', {
                                type: 'button', className: 'stf-btn small', disabled: locked || index === 0,
                                'aria-label': `${t('first')} ${route.provider}/${route.model}`,
                                onClick: () => move(index, -index),
                              }, t('first')),
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'stf-btn small',
                                  'aria-label': `${t('moveUp')} ${route.provider}/${route.model}`,
                                  title: t('moveUp'),
                                  disabled: locked || index === 0,
                                  onClick: () => move(index, -1),
                                },
                                '↑',
                              ),
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'stf-btn small',
                                  'aria-label': `${t('moveDown')} ${route.provider}/${route.model}`,
                                  title: t('moveDown'),
                                  disabled: locked || index === draft.length - 1,
                                  onClick: () => move(index, 1),
                                },
                                '↓',
                              ),
                              h(
                                'button',
                                {
                                  type: 'button',
                                  className: 'stf-btn small',
                                  'aria-label': `${t('remove')} ${route.provider}/${route.model}`,
                                  disabled: locked,
                                  title: t('remove'),
                                  onClick: () => removeAt(index),
                                },
                                t('remove'),
                              ),
                            ),
                          )
                        }),
                      ),
                  groups.length > 0 && !full && h('search', { className: 'stf-add' },
                    h('label', { htmlFor: 'stf-search' }, t('filter')),
                    h('input', {
                      id: 'stf-search', type: 'search', className: 'stf-select', value: query,
                      autoComplete: 'off', autoCorrect: 'off', autoCapitalize: 'none', spellCheck: false,
                      disabled: locked, maxLength: 128, onChange: event => setQuery(event.target.value),
                    }),
                  ),
                  !catalogError && h(
                    'div',
                    { className: 'stf-add' },
                    !full && selectableGroups.length > 0 && h('label', { className: 'stf-add-label', htmlFor: 'stf-add-model' }, t('addModel')),
                    full ? h('p', { className: 'stf-muted' }, t('limit')) : groups.length === 0
                      ? h('p', { className: 'stf-muted' }, t('noModels'))
                      : selectableGroups.length === 0
                        ? h('p', { className: 'stf-muted', role: 'status' }, t(query.trim() ? 'noMatch' : 'noMoreModels'))
                        : h(
                            'select',
                            {
                              id: 'stf-add-model',
                              className: 'stf-select',
                              value: '',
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
                        'aria-describedby': 'stf-effort-hint',
                        className: 'stf-select',
                        value: draftEffort,
                        disabled: locked || native,
                        onChange: event => { setDraftEffort(event.target.value); setNotice(false) },
                      },
                      EFFORTS.map(effort => h('option', { key: effort, value: effort }, effort)),
                    ),
                    h('p', { className: 'stf-hint', id: 'stf-effort-hint' }, t('reasoningEffortHint')),
                  ),
                  h(
                    'div',
                    { className: 'stf-actions' },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: 'stf-btn',
                        disabled: locked || (draft.length === 0 && !native),
                        onClick: () => {
                          setNative(false)
                          setDraft([])
                          setNotice(false)
                          setSaveError(null)
                        },
                      },
                      t('reset'),
                    ),
                    h('button', {
                      type: 'button', className: 'stf-btn', disabled: locked || !dirty,
                      onClick: () => {
                        setNative(savedNative)
                        setDraft(saved)
                        setDraftEffort(savedEffort)
                        setNotice(false)
                        setSaveError(null)
                      },
                    }, t('undo')),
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
                    dirty && !saving && h('span', { className: 'stf-muted', role: 'status' }, t('dirty')),
                  ),
                  !native && h('p', { className: 'stf-hint' }, t('resetHint')),
                ),
                saveError ? h('p', { role: 'alert', className: 'stf-error' }, `${t('saveError')}: ${saveError}`) : null,
                saveError && h('button', { type: 'button', className: 'stf-btn', disabled: locked, onClick: () => void load() }, t('reload')),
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
