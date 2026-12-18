import assert from 'node:assert/strict'
import { buildTablesIndex, filterTablesIndex } from '../packages/latte-core/dist/index.js'
import { functionPathsFromRoutes, resolveProductRoute, visibleNavigation } from '../src/product/runtime.mjs'

// All tables page (Latte#110): rows from the maps' tables, counts are read per row by the page.
const table = (name, ui, over = {}) => ({
  source: 'app', table: name, description: null, system: false, version: 1, ui, ...over,
})

const rows = buildTablesIndex([
  table('orders', { label: 'Orders', help: 'Every order.' }, { version: 7, description: 'ignored' }),
  table('customers', { label: 'Customers' }, { description: 'People who buy.' }),
  table('zebra', null),
  table('maps_tables', { label: 'Maps' }, { system: true }),
  table('Bad-Name', { label: 'Bad' }),
  table('blank', { label: '  ', help: '  ' }, { description: '  ' }),
])

// System maps and unsafe names are left out; sorted by label; fallbacks for label and description.
assert.deepEqual(rows.map((row) => row.table), ['blank', 'customers', 'orders', 'zebra'])
assert.equal(rows[0].label, 'blank')
assert.equal(rows[0].description, null)
assert.equal(rows[1].description, 'People who buy.')
assert.equal(rows[2].description, 'Every order.')
assert.equal(rows[2].version, 7)
assert.equal(rows[2].path, '/records/app/orders')
assert.equal(rows[3].label, 'zebra')

// Search over label and source/table; source filter.
const other = buildTablesIndex([table('orders', { label: 'Orders' }), table('audit', { label: 'Audit' }, { source: 'pane' })])
assert.deepEqual(filterTablesIndex(other, '', '').map((row) => row.table), ['audit', 'orders'])
assert.deepEqual(filterTablesIndex(other, '  ORD ', '').map((row) => row.table), ['orders'])
assert.deepEqual(filterTablesIndex(other, 'pane/', '').map((row) => row.table), ['audit'])
assert.deepEqual(filterTablesIndex(other, '', 'pane').map((row) => row.table), ['audit'])
assert.deepEqual(filterTablesIndex(other, 'ord', 'pane'), [])

// The route has no parameters, so the records function opens it from a maps menu item.
const routes = [
  { id: 'records-index', path: '/records', function: 'records' },
  { id: 'records', path: '/records/:source/:table', function: 'records' },
]
assert.deepEqual(functionPathsFromRoutes(routes), { records: '/records' })
const on = new Set(['records'])
assert.equal(resolveProductRoute(routes, '/records', 'user', on).route.id, 'records-index')
assert.equal(resolveProductRoute(routes, '/records/app/orders', 'user', on).route.id, 'records')
assert.equal(resolveProductRoute(routes, '/records', 'user', new Set()).status, 'not_found')

// Fixed Records entry (Latte#146): one entry with records on, none when off, none when the menu has it.
const nav = [{ id: 'records', path: '/records', function: 'records' }, { id: 'maps', path: '/maps', roles: ['admin'] }]
const as = (role) => (roles) => roles.includes(role)
const ids = (menu, fns, role = 'admin') => visibleNavigation(nav, { hasRole: as(role), enabledFunctions: fns, menu }).map((i) => i.id)
assert.deepEqual(ids([], on), ['records', 'maps'])
assert.deepEqual(ids([], new Set()), ['maps'])
assert.deepEqual(ids([], null), ['maps'])
assert.deepEqual(ids([{ path: '/records', children: [] }], on), ['maps'])
assert.deepEqual(ids([{ path: '/x', children: [{ path: '/records' }] }], on), ['maps'])
assert.deepEqual(ids([{ path: '/x', children: [] }], on, 'user'), ['records'])

console.log('tables index ok')
