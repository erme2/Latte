import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AxiosError } from 'axios'
import {
  buildRecordView,
  createCrudService,
  createPaneClient,
  CrudValidationError,
  recordFieldValue,
  pageRange,
  pageWindow,
  recordFormBody,
} from '../packages/latte-core/dist/index.js'
import { resolveProductRoute } from '../src/product/runtime.mjs'

// Generic list and edit views (Latte#81): drawn from a table's map, over Pane's /crud route.
const map = JSON.parse(readFileSync('scripts/fixtures/data-products-table-map.json', 'utf8')).data.attributes
const view = buildRecordView(map)

assert.equal(view.title, 'Products')
assert.equal(view.primaryKey, 'id')
// Configured columns, minus unknown names; a hidden field can still be a configured column.
assert.deepEqual(view.columns.map((column) => column.name), ['name', 'price', 'secret_note'])
assert.equal(view.columns[0].label, 'Product name')
assert.deepEqual(view.sort, { name: 'created_at', order: 'desc' })
// Hidden and computed fields are not editable; the primary key is read-only.
assert.deepEqual(view.fields.map((field) => field.name), ['id', 'name', 'price', 'contact', 'notes', 'available', 'tags', 'created_at'])
const inputs = Object.fromEntries(view.fields.map((field) => [field.name, field.input]))
assert.deepEqual(inputs, { id: 'number', name: 'text', price: 'number', contact: 'email', notes: 'textarea', available: 'checkbox', tags: 'json', created_at: 'date' })
assert.equal(view.fields.find((field) => field.name === 'id').readOnly, true)
assert.equal(view.fields.find((field) => field.name === 'name').help, 'Up to 12 characters')

// Without a configured list: the first visible fields, no passwords, no sort.
const bare = buildRecordView({
  ...map,
  ui: null,
  fields: [
    ...map.fields.slice(0, 2),
    { ...map.fields[1], name: 'pass', type: 'password' },
    { ...map.fields[1], name: 'Bad-Name' },
  ],
})
assert.equal(bare.title, 'products')
assert.deepEqual(bare.columns.map((column) => column.name), ['id', 'name'])
assert.equal(bare.sort, null)
assert.deepEqual(bare.fields.map((field) => field.name), ['id', 'name', 'pass'])
assert.equal(bare.fields[2].input, 'password')
assert.equal(buildRecordView({ ...map, fields: [map.fields[1]] }).primaryKey, null)

// Editing a row as Pane returns it: dates arrive as objects, JSON as strings, arrays as arrays.
const field = (input, wire = null) => ({ name: 'f', label: 'F', help: null, input, wire, readOnly: false })
assert.equal(recordFieldValue(field('date'), { f: { date: '2021-01-01 00:00:00.000000', timezone_type: 3, timezone: 'UTC' } }), '2021-01-01')
assert.equal(recordFieldValue(field('date'), { f: '2021-02-03' }), '2021-02-03')
assert.equal(recordFieldValue(field('date'), { f: null }), '')
assert.equal(recordFieldValue(field('json', 'json'), { f: { some: 'JSON' } }), '{\n  "some": "JSON"\n}')
// A decoded JSON string (even a number- or object-looking one) round-trips unchanged.
for (const stored of ['hello', '123', '{"x":1}']) {
  const shown = recordFieldValue(field('json', 'json'), { f: stored })
  assert.equal(shown, JSON.stringify(stored, null, 2))
  assert.equal(recordFormBody([field('json', 'json')], { f: shown }).body.f, JSON.stringify(stored))
}
assert.equal(recordFieldValue(field('json', 'array'), { f: ['a'] }), '[\n  "a"\n]')
// Pane's `json` rule needs a string and its `array` type an array.
assert.deepEqual(recordFormBody([field('json', 'json')], { f: '{"some": "JSON"}' }).body, { f: '{"some":"JSON"}' })
assert.deepEqual(recordFormBody([field('json', 'array')], { f: '["a"]' }).body, { f: ['a'] })
assert.equal(recordFormBody([field('json', 'array')], { f: '{}' }).errors.f, 'Enter a JSON array.')
assert.equal(recordFormBody([field('json', 'json')], { f: '{' }).errors.f, 'Enter valid JSON.')
assert.ok(['array', 'json'].includes(view.fields.find((item) => item.name === 'tags').wire))

// Status columns are chips: by the field's widget, or a field named `status` without one (Latte#98).
const chipOf = (fields) => buildRecordView({ ...map, ui: null, fields }).columns.map((column) => column.chip)
const base = map.fields[1]
assert.deepEqual(chipOf([{ ...base, name: 'status' }, { ...base, name: 'name' }]), [true, false])
assert.deepEqual(chipOf([{ ...base, name: 'state', ui: { widget: 'chip' } }, { ...base, name: 'status', ui: { widget: 'text' } }]), [true, false])

// Numbered pages: first, last, the current page and its neighbours, a gap where pages are left out.
assert.deepEqual(pageWindow(1, 1), [1])
assert.deepEqual(pageWindow(1, 4), [1, 2, 3, 4])
assert.deepEqual(pageWindow(1, 9), [1, 2, 'gap', 9])
assert.deepEqual(pageWindow(5, 9), [1, 'gap', 4, 5, 6, 'gap', 9])
assert.deepEqual(pageWindow(9, 9), [1, 'gap', 8, 9])
assert.deepEqual(pageWindow(3, 9), [1, 2, 3, 4, 'gap', 9])
assert.deepEqual(pageWindow(99, 3), [1, 2, 3])
assert.deepEqual(pageRange(1, 25, 25, 42), { from: 1, to: 25 })
assert.deepEqual(pageRange(2, 25, 17, 42), { from: 26, to: 42 })
assert.deepEqual(pageRange(2, 25, 25, null), { from: 26, to: 50 })
assert.deepEqual(pageRange(1, 25, 0, 0), { from: 0, to: 0 })

// The list: numbered pages with Previous and Next, row opens the record, designed states.
const list = readFileSync('src/product/records/RecordList.tsx', 'utf8')
assert.match(list, /pageWindow\(page, pages\)/)
assert.match(list, /aria-current=\{item === page \? 'page' : undefined\}/)
assert.match(list, />Previous<\/button>/)
assert.match(list, />Next<\/button>/)
assert.match(list, /onClick=\{open\}/)
assert.match(list, />Open<\/button>/)
// Phones hide the Open column, so the first cell must be a button for keyboard users.
assert.match(list, /className="record-link"/)
assert.match(list, /record-skeleton/)
assert.match(list, /Could not load \{noun\}\. Try again\./)
assert.match(list, /No \{noun\} yet/)
assert.doesNotMatch(list, /Load more/)
// The search row (Latte#99): labelled field, clear button, pause or submit, paging restarts, empty state.
assert.match(list, /<label htmlFor="record-search-input">/)
assert.match(list, /role="search"/)
assert.match(list, /Clear search/)
assert.match(list, /No records match your search\./)
assert.match(list, /setPage\(1\); setQuery\(next\)/)
assert.match(list, /event\.key === 'Escape'/)
const css = readFileSync('src/App.css', 'utf8')
assert.match(css, /@media \(max-width: 720px\) \{\s+\.record-optional/)

// The edit form (Latte#100): sections from the map's groups, Save and Cancel, confirm on unsaved changes, back button on phones.
const names = map.fields.map((item) => item.name)
const grouped = buildRecordView({ ...map, ui: { ...map.ui, groups: [
  { label: ' Basics ', fields: [names[2], names[1], 'missing'] },
  { label: 'Other', fields: [names[1], names[3]].filter(Boolean) },
] } })
const groupedNames = grouped.fields.map((item) => `${item.group}:${item.name}`)
assert.deepEqual(groupedNames.filter((item) => item.startsWith('Basics:')), [`Basics:${names[2]}`, `Basics:${names[1]}`])
assert.ok(!groupedNames.includes(`Other:${names[1]}`), 'a field stays in its first group')
// Ungrouped fields come first, then the groups in order.
const ungroupedCount = grouped.fields.filter((item) => item.group === null).length
assert.ok(grouped.fields.slice(0, ungroupedCount).every((item) => item.group === null))
assert.ok(view.fields.every((item) => item.group === null))
const form = readFileSync('src/product/records/Records.tsx', 'utf8')

// The form to the records design (Latte#112): layout, widths, widgets, required and read-only fields.
const byName = (items) => Object.fromEntries(items.fields.map((item) => [item.name, item]))
const designed = byName(buildRecordView({
  ...map,
  ui: { ...map.ui, groups: [
    { label: 'Details', description: ' About the product ', layout: 'horizontal', fields: ['name', 'price'] },
    { label: 'Stock', layout: 'sideways', fields: ['available'] },
  ] },
  fields: map.fields.map((item) => {
    const ui = { ...item.ui }
    if (item.name === 'name') ui.width = 'half'
    if (item.name === 'price') ui.width = 'third'
    if (item.name === 'contact') ui.width = 'huge'
    if (item.name === 'notes') { ui.widget = 'select'; ui.options = [{ value: 'a', label: 'Alpha' }, { value: 2 }, { value: {} }, null] }
    if (item.name === 'available') ui.widget = 'toggle'
    return { ...item, ui }
  }),
}))
assert.deepEqual([designed.name.width, designed.price.width, designed.contact.width, designed.notes.width], ['half', 'third', 'full', 'full'])
assert.equal(designed.notes.widget, 'select')
assert.deepEqual(designed.notes.options, [{ value: 'a', label: 'Alpha' }, { value: '2', label: '2' }])
assert.equal(designed.available.widget, 'toggle')
assert.equal(designed.available.input, 'checkbox')
// A select or radio without options falls back to the plain input.
assert.equal(byName(buildRecordView({ ...map, fields: map.fields.map((item) => (item.name === 'notes' ? { ...item, ui: { widget: 'radio' } } : item)) })).notes.widget, null)
// Required: not nullable, not the key, not computed. Read-only: the key and computed fields.
assert.deepEqual(['name', 'price', 'id', 'created_at'].map((key) => designed[key].required), [true, false, false, false])
assert.deepEqual(['id', 'created_at', 'name'].map((key) => designed[key].readOnly), [true, true, false])
assert.equal(designed.created_at.computed, true)
assert.equal(recordFormBody(Object.values(designed), { name: 'Tea', created_at: 'x', id: '1' }).body.created_at, undefined)
const designedView = buildRecordView({ ...map, ui: { groups: [
  { label: 'Details', description: ' About the product ', layout: 'horizontal', fields: ['name'] },
  { label: 'Stock', layout: 'sideways', fields: ['available'] },
  { label: 'Details', description: 'dup', fields: [] },
] } })
assert.deepEqual(designedView.groups, {
  Details: { description: 'About the product', layout: 'horizontal' },
  Stock: { description: null, layout: 'vertical' },
})
assert.deepEqual(view.groups, {})
assert.match(form, /data-layout=\{settings\?\.layout \?\? 'vertical'\}/)
assert.match(form, /data-width=\{field\.width\}/)
assert.match(form, /aria-label="Breadcrumb"/)
assert.match(form, /Record #\{mode\.key\}/)
assert.match(form, />Delete<\/button>/)
assert.match(form, /Delete this record\?/)
assert.match(form, /crud\.remove\(table, mode\.key\)/)
assert.match(css, /\.record-section\[data-layout='horizontal'\] \{ grid-template-columns: 160px/)
assert.match(css, /\.record-field\[data-width='half'\]/)
assert.match(form, /<fieldset className="record-section"/)
assert.match(form, /<legend>\{section\.title\}<\/legend>/)
assert.match(form, /Discard your unsaved changes\?/)
assert.match(form, /querySelector<HTMLElement>\('\[aria-invalid="true"\]'\)\?\.focus\(\)/)
assert.match(form, /createPortal\(/)
assert.match(form, /disabled=\{busy\} onClick=\{leave\}/)
assert.match(form, /if \(busy\) return/)
assert.match(form, />Save changes<\/button>|\{editing \? 'Save changes'/)
assert.match(form, />Cancel<\/button>/)
assert.match(readFileSync('src/App.tsx', 'utf8'), /id="topbar-back"/)
assert.match(css, /\.topbar:has\(\.topbar-back:not\(:empty\)\) \.menu-button \{ display: none; \}/)

// The records route needs the records function and takes the source and table from the path.
const routes = [{ id: 'records', path: '/records/:source/:table', function: 'records' }]
assert.deepEqual(resolveProductRoute(routes, '/records/app/products', 'admin', new Set(['records'])).params, { source: 'app', table: 'products' })
assert.equal(resolveProductRoute(routes, '/records/app/products', 'admin', new Set()).status, 'not_found')
const manifest = readFileSync('src/product/manifest.tsx', 'utf8')
assert.match(manifest, /path: '\/records\/:source\/:table',\s+component: Records,\s+function: 'records'/)

const config = {
  paneBaseUrl: 'https://pane.example.test',
  expectedApplicationId: '01900000-0000-7000-8000-000000000042',
  expectedOrigin: 'https://latte.test',
}
const pane = createPaneClient(config)
const calls = []
let reply = null
pane.defaults.adapter = async (request) => {
  calls.push({ params: request.params, method: request.method, url: request.url, baseURL: request.baseURL, data: request.data })
  const response = { headers: {}, config: request, statusText: '', ...reply }
  const accepted = request.validateStatus ?? ((status) => status >= 200 && status < 300)
  if (!accepted(response.status)) {
    throw new AxiosError('failed', 'ERR_BAD_REQUEST', request, null, response)
  }
  return response
}
const crud = createCrudService(pane, config)

reply = { status: 200, data: { status: 'OK', data: [{ id: 7, name: 'Tea' }] } }
assert.deepEqual(await crud.get('products', 7), { id: 7, name: 'Tea' })
assert.equal(calls[0].url, '/crud/products/7')
reply = { status: 201, data: { status: 'Created', data: [{ id: 8, name: 'Jam' }] } }
assert.deepEqual(await crud.create('products', { name: 'Jam' }), { id: 8, name: 'Jam' })
assert.equal(calls[1].method, 'post')
assert.equal(calls[1].url, '/crud/products')
assert.equal(calls[1].baseURL, 'https://pane.example.test')
assert.equal(calls[1].data, JSON.stringify({ name: 'Jam' }))
reply = { status: 200, data: { status: 'OK', data: [{ id: 8, name: 'Honey' }] } }
await crud.update('products', 8, { name: 'Honey' })
assert.equal(calls[2].method, 'put')
assert.equal(calls[2].url, '/crud/products/8')
reply = { status: 204, data: '' }
await crud.remove('products', 8)
assert.equal(calls[3].method, 'delete')
assert.equal(calls[3].url, '/crud/products/8')

// The search term goes to Pane as `q`; blank means no search, and it is cut to 200 characters.
reply = { status: 200, data: { status: 'OK', data: [], pagination: { page: 1, limit: 25, total: 0 } } }
const searchFrom = calls.length
await crud.list('products', { page: 2, q: '  tea  ' })
await crud.list('products', { page: 1, q: '   ' })
await crud.list('products', { q: 'x'.repeat(300) })
assert.deepEqual(calls[searchFrom].params, { page: 2, q: 'tea' })
assert.deepEqual(calls[searchFrom + 1].params, { page: 1 })
assert.equal(calls[searchFrom + 2].params.q.length, 200)

reply = { status: 404, data: { status: 'Not Found', data: [] } }
assert.equal(await crud.get('products', 99), null)

// Pane's validation answer: 400 with data.errors [{field_name, message}].
reply = { status: 400, data: { status: 'Bad Request', data: { message: 'Validation failed', errors: [{ field_name: 'name', message: 'The name is too long.' }] } } }
await assert.rejects(() => crud.create('products', { name: 'x' }), (error) => {
  assert.ok(error instanceof CrudValidationError)
  assert.deepEqual(error.errors, [{ field: 'name', message: 'The name is too long.' }])
  return true
})
reply = { status: 403, data: {} }
await assert.rejects(() => crud.remove('products', 1), (error) => !(error instanceof CrudValidationError))

const before = calls.length
await assert.rejects(() => crud.get('../users', 1), /stable map names/)
await assert.rejects(() => crud.update('products', '', {}), /record key/)
await assert.rejects(() => crud.create('Bad-Name', {}), /stable map names/)
assert.equal(calls.length, before)
// Read-only booleans carry the lock; radio groups carry the id and the error/required ARIA wiring.
assert.match(form, /\{field\.label\}\{marker\}\{lock\}\s*<\/label>/)
assert.match(form, /role="radiogroup"[\s\S]{0,200}aria-invalid=\{common\['aria-invalid'\]\}/)
assert.match(form, /className="record-radios"\s+id=\{id\}/)
console.log('records ok')
