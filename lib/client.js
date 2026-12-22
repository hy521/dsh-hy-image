// dsh-hy-image 浏览器半：设置卡片（lazy-CJS 工厂格式，宿主 client-modules 加载）
window.__ModuleLoader__.load({
  id: 'dsh-hy-image',
  factory(require) {
    const React = require('react')
    const NS = 'dsh-hy-image'
    const FIELDS = [
      ['baseURL', '接口地址 baseURL（以 /v1 结尾）', 'text'],
      ['apiKey', '接口 Key apiKey', 'password'],
      ['model', '生图模型', 'text'],
      ['timeoutMs', '超时（毫秒）', 'number'],
    ]

    function snapshotValues(scope, props) {
      try {
        const form = props && props.form
        if (form && typeof form.getSnapshot === 'function') { const snap = form.getSnapshot(); if (snap && snap.value) return snap.value }
        if (form && form.state) return form.state.value || form.state
        if (scope) {
          const snap = typeof scope.getSnapshot === 'function' ? scope.getSnapshot()
            : typeof scope.snapshot === 'function' ? scope.snapshot() : scope.snapshot
          if (snap) return snap.value || snap
        }
      } catch {}
      return {}
    }

    function Card(props) {
      const scope = props && props.scope
      const [vals, setVals] = React.useState(() => snapshotValues(scope, props))
      const [msg, setMsg] = React.useState('')
      const [upd, setUpd] = React.useState(null)
      const [busy, setBusy] = React.useState(false)

      React.useEffect(() => {
        fetch('/api/dsh-hy-image/update-status', { credentials: 'same-origin' })
          .then(r => r.json()).then(setUpd).catch(() => {})
      }, [])

      const save = async () => {
        setBusy(true); setMsg('')
        try {
          const form = props && props.form
          for (const [key] of FIELDS) {
            let v = vals[key]
            if (key === 'timeoutMs') v = Number(v) || 120000
            if (form && typeof form.set === 'function') {
              await form.set(key, v)
            } else if (scope && typeof scope.set === 'function') {
              await scope.set(key, v)
            } else {
              throw new Error('宿主未提供 configForms，无法保存；请改 cordis.patch.yml')
            }
          }
          if (scope && typeof scope.set === 'function' && !(props && props.form)) {
            await scope.set('autoUpdateCheck', vals.autoUpdateCheck !== false)
          }
          setMsg('已保存')
        } catch (e) { setMsg('保存失败：' + (e && e.message || e)) }
        setBusy(false)
      }

      const doUpdate = async () => {
        setBusy(true); setMsg('更新中（pnpm add github:hy521/dsh-hy-image）…')
        try {
          const r = await fetch('/api/dsh-hy-image/update', { method: 'POST', credentials: 'same-origin' })
          const d = await r.json()
          setMsg((d.hint || (d.ok ? '更新完成，请重启引擎' : '更新失败')) +
            (d.backup ? '\n配置备份：' + d.backup : '') +
            (d.output ? '\n' + String(d.output).slice(-1500) : ''))
          if (d.ok) setUpd(u => u && { ...u, updateAvailable: false })
        } catch (e) { setMsg('更新请求失败：' + (e && e.message || e)) }
        setBusy(false)
      }

      const row = (label, input) => React.createElement('label',
        { style: { display: 'block', margin: '10px 0', fontSize: 13 } }, label,
        React.createElement('div', null, input))
      const textInput = (key, type) => React.createElement('input', {
        type, value: vals[key] == null ? '' : vals[key],
        onChange: e => setVals(v => ({ ...v, [key]: e.target.value })),
        style: { width: '100%', boxSizing: 'border-box', padding: '6px 8px' },
      })

      return React.createElement('div', { style: { padding: 12 } },
        React.createElement('h3', { style: { margin: '4px 0' } }, '生图 dsh-hy-image'),
        React.createElement('div', { style: { fontSize: 12, opacity: 0.75 } },
          '当前版本 ' + ((upd && upd.current) || '0.2.1') +
          (upd && upd.latest ? '，最新 ' + upd.latest : '') +
          (upd && upd.updateAvailable ? '（有新版）' : '')),
        FIELDS.map(([key, label, type]) => React.createElement(React.Fragment, { key }, row(label, textInput(key, type)))),
        row('启动时检查更新', React.createElement('input', {
          type: 'checkbox', checked: vals.autoUpdateCheck !== false,
          onChange: e => setVals(v => ({ ...v, autoUpdateCheck: e.target.checked })),
        })),
        React.createElement('div', { style: { display: 'flex', gap: 8, marginTop: 12 } },
          React.createElement('button', { onClick: save, disabled: busy }, '保存'),
          upd && upd.updateAvailable
            ? React.createElement('button', { onClick: doUpdate, disabled: busy }, '更新到 ' + upd.latest)
            : null),
        msg ? React.createElement('pre', { style: { whiteSpace: 'pre-wrap', fontSize: 12 } }, msg) : null)
    }

    return {
      inject: ['slots', 'configForms'],
      apply(ctx) {
        let form = null
        try { form = ctx.configForms && ctx.configForms.get(NS) } catch {}
        const register = () => ctx.slots.register(
          { name: 'settings.section', id: NS, order: 60, label: () => '生图 hy-image', inject: () => ({ form }) },
          (props) => React.createElement(Card, { ...props, form }))
        if (ctx.slots && typeof ctx.slots.inject === 'function') ctx.slots.inject('settings.section', register)
        else register()
      },
    }
  },
})
