import assert from 'node:assert/strict'
import { buildMapsIndex, buildTablesIndex, filterTablesIndex } from '../packages/latte-core/dist/index.js'
import { functionPathsFromRoutes, recordsLink, resolveProductRoute } from '../src/product/runtime.mjs'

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

// Maps index (Latte#153): system maps stay, rows link to the editor, same search and source filter.
const mapRows = buildMapsIndex([
  table('orders', { label: 'Orders' }, { version: 3 }),
  table('maps_tables', { label: 'Maps' }, { system: true, source: 'pane' }),
  table('Bad-Name', { label: 'Bad' }),
])
assert.deepEqual(mapRows.map((row) => [row.table, row.system, row.path]), [['maps_tables', true, '/maps/pane/maps_tables'], ['orders', false, '/maps/app/orders']])
assert.deepEqual(filterTablesIndex(mapRows, 'pane/', '').map((row) => row.table), ['maps_tables'])
assert.deepEqual(filterTablesIndex(mapRows, '', 'app').map((row) => row.table), ['orders'])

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
const fp = functionPathsFromRoutes(routes)
const link = (menu, fns) => recordsLink({ functionPaths: fp, enabledFunctions: fns, menu })?.path ?? null
assert.equal(link([], on), '/records')
assert.equal(link([], new Set()), null)
assert.equal(link([], null), null)
assert.equal(link([{ path: '/records', children: [] }], on), null)
assert.equal(link([{ path: '/x', children: [{ path: '/records' }] }], on), null)
assert.equal(link([{ path: '/x', children: [] }], on), '/records')

console.log('tables index ok')
