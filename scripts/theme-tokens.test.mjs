import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const index = readFileSync('src/index.css', 'utf8')
const app = readFileSync('src/App.css', 'utf8')
const appTsx = readFileSync('src/App.tsx', 'utf8')
const main = readFileSync('src/main.tsx', 'utf8')

function block(selector) {
  const start = index.indexOf(`${selector} {`)
  assert.ok(start >= 0, `${selector} block is missing`)
  return index.slice(start, index.indexOf('\n}', start))
}

function tokens(css) {
  return Object.fromEntries([...css.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}

const light = tokens(block(':root'))
const dark = tokens(block("[data-theme='dark']"))

// Every colour token is defined in both themes, with the same names.
const required = [
  '--color-bg', '--color-surface', '--color-text', '--color-text-muted', '--color-border',
  '--color-accent', '--color-danger', '--color-success',
]
for (const name of required) {
  assert.ok(light[name], `${name} missing in the light theme`)
  assert.ok(dark[name], `${name} missing in the dark theme`)
}
for (const name of Object.keys(light).filter((n) => n.startsWith('--color-') || n === '--shadow-card')) {
  assert.ok(dark[name], `${name} is defined in light but missing in dark`)
}
for (const name of Object.keys(dark)) {
  assert.ok(light[name], `${name} is defined in dark but missing in light`)
}

// Typography, spacing and radii.
for (const name of ['--font-body', '--font-heading', '--radius-sm', '--radius-md']) {
  assert.ok(light[name], `${name} missing`)
}
for (let i = 1; i <= 6; i += 1) assert.ok(light[`--space-${i}`], `--space-${i} missing`)
assert.match(light['--font-body'], /Inter/)

// WCAG contrast.
function luminance(hex) {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
}
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const pairs = [
  ['--color-text', '--color-bg', 4.5],
  ['--color-text', '--color-surface', 4.5],
  ['--color-text-strong', '--color-surface', 4.5],
  ['--color-text-muted', '--color-bg', 4.5],
  ['--color-text-muted', '--color-surface', 4.5],
  ['--color-text-muted', '--color-code-bg', 4.5],
  ['--color-accent-text', '--color-accent-strong', 4.5],
  ['--color-accent-strong', '--color-accent-soft', 4.5],
  ['--color-accent-strong', '--color-surface', 4.5],
  ['--color-accent', '--color-surface', 3],
  ['--color-danger', '--color-surface', 4.5],
  ['--color-danger', '--color-danger-soft', 4.5],
  ['--color-success', '--color-surface', 4.5],
]
for (const [name, theme] of [['light', light], ['dark', dark]]) {
  for (const [fg, bg, min] of pairs) {
    const value = ratio(theme[fg], theme[bg])
    assert.ok(value >= min, `${name}: ${fg} on ${bg} is ${value.toFixed(2)}:1, needs ${min}:1`)
  }
}

// No colour is hard-coded in the screens, and the old variable names are gone.
assert.doesNotMatch(app, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, 'App.css has a hard-coded colour')
assert.doesNotMatch(app + index, /var\(--(bg|surface|text|text-strong|muted|border|accent|accent-strong|accent-soft|accent-border|danger|code-bg|shadow)\)/)

// Theme choice: system by default, a top bar toggle, remembered.
assert.match(main, /initTheme\(\)/)
assert.match(appTsx, /<ThemeToggle \/>/)
const theme = readFileSync('src/theme.ts', 'utf8')
assert.match(theme, /prefers-color-scheme: dark/)
assert.match(theme, /localStorage/)

// The toggle follows the applied theme, including a system change while it is mounted.
assert.match(appTsx, /useSyncExternalStore\(subscribeTheme, currentTheme\)/)
const ts = await import('typescript')
const compiled = ts.default.transpileModule(theme, { compilerOptions: { module: 'ESNext', target: 'ES2020' } }).outputText
let systemDark = false
let mediaListener = () => {}
const store = new Map()
globalThis.window = {
  matchMedia: () => ({
    get matches() { return systemDark },
    addEventListener: (_event, listener) => { mediaListener = listener },
  }),
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
}
globalThis.document = { documentElement: { dataset: {} } }
const themeModule = await import(`data:text/javascript,${encodeURIComponent(compiled)}`)
themeModule.initTheme()
let notified = 0
const unsubscribe = themeModule.subscribeTheme(() => { notified += 1 })
assert.equal(themeModule.currentTheme(), 'light')
systemDark = true
mediaListener()
assert.equal(themeModule.currentTheme(), 'dark')
assert.equal(notified, 1, 'a system theme change must notify subscribers')
themeModule.setTheme('light')
assert.equal(notified, 2, 'a chosen theme must notify subscribers')
systemDark = false
unsubscribe()
mediaListener()
assert.equal(notified, 2, 'unsubscribed listeners are not notified')
