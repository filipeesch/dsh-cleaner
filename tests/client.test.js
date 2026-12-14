import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function loadClientModule() {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  let loaded
  const fakeReact = {
    createElement() { return null },
    Fragment: Symbol('Fragment'),
    useEffect() {},
    useRef() { return { current: null } },
    useState() { return [null, () => {}] },
  }
  const window = {
    __ModuleLoader__: {
      load(entry) { loaded = entry },
    },
  }
  // The browser module table supplies React; the test only checks the module
  // registration and dictionary surface, not React rendering.
  new Function('window', source)(window)
  assert.ok(loaded, 'the client module registers with the module loader')
  assert.equal(loaded.id, 'dsh-cleaner')
  const module = loaded.factory((id) => {
    if (id === 'react') return fakeReact
    throw new Error(`unexpected browser module ${id}`)
  })
  return module
}

function makeFakeClientContext() {
  const dictionaries = []
  const registrations = []
  const ctx = {
    effect(callback) {
      return callback()
    },
    locale: {
      register(namespace, values) {
        dictionaries.push({ namespace, values })
        return () => {}
      },
      bind() {
        return (key) => key
      },
    },
    slots: {
      inject(_name, callback) {
        callback()
        return () => {}
      },
      register(options, component) {
        registrations.push({ options, component })
        return () => {}
      },
    },
  }
  return { ctx, dictionaries, registrations }
}

test('the client module registers both Cleaner slots and locale dictionaries', async () => {
  const module = await loadClientModule()
  assert.deepEqual(module.inject, ['locale', 'slots'])
  const { ctx, dictionaries, registrations } = makeFakeClientContext()
  module.apply(ctx)

  assert.equal(dictionaries.length, 1)
  assert.equal(dictionaries[0].namespace, 'dshCleaner')
  const { zh, en, pt } = dictionaries[0].values
  assert.ok(zh && en && pt, 'the dictionary provides both baseline locales and Portuguese')
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort(), 'all Chinese keys match English')
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort(), 'all Portuguese keys match English')

  const section = registrations.find(entry => entry.options.name === 'settings.section')
  const icon = registrations.find(entry => entry.options.name === 'settings.section.icon')
  assert.ok(section, 'the settings section is registered')
  assert.equal(section.options.id, 'dsh-cleaner')
  assert.equal(typeof section.options.label, 'function')
  assert.ok(section.options.locale, 'the page receives the locale seat')
  assert.equal(typeof section.component, 'function')
  assert.ok(icon, 'the navigation icon is registered')
  assert.equal(icon.options.id, 'dsh-cleaner')
  assert.equal(typeof icon.component, 'function')

  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const usedKeys = new Set([...source.matchAll(/\bt\('([^']+)'/g)].map(match => match[1]))
  assert.equal(usedKeys.size > 20, true)
  for (const key of usedKeys) {
    assert.equal(Object.hasOwn(en, key), true, `missing English dictionary key ${key}`)
    assert.equal(Object.hasOwn(pt, key), true, `missing Portuguese dictionary key ${key}`)
    assert.equal(Object.hasOwn(zh, key), true, `missing Chinese dictionary key ${key}`)
  }
})
