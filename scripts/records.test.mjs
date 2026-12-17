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
  recordInitials,
  recordTone,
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
// New record, Edit and Delete follow what Pane says the caller may write (Latte#111, Pane#273), not their role.
const writes = { create: true, update: true, delete: false }
assert.deepEqual(buildRecordView({ ...map, writes }).writes, writes)
const readOnly = { create: false, update: false, delete: false }
assert.deepEqual(buildRecordView({ ...map, writes: readOnly }).writes, readOnly)
// An older Pane sends no `writes`: the actions stay and Pane refuses what it won't allow.
assert.deepEqual(view.writes, { create: true, update: true, delete: true })
assert.doesNotMatch(list, /hasUserRole|context\.session/)
assert.match(list, /const canCreate = view\.writes\.create\n/)
assert.match(list, /const canUpdate = view\.writes\.update && view\.primaryKey !== null/)
assert.match(list, /const canDelete = view\.writes\.delete && view\.primaryKey !== null/)
assert.equal(list.match(/onClick=\{newRecord\}/g).length, 2)
assert.match(list, /\{canCreate \? <button[^\n]*onClick=\{newRecord\}/)
assert.match(list, /\{canCreate \? \(\s*<>\s*<p>Add your first record[^\n]*\n[^\n]*onClick=\{newRecord\}/)
assert.match(list, /const open = canUpdate && key !== null/)
assert.match(list, /\{canDelete \? <button[^\n]*>More<\/button>/)
assert.match(list, /pageWindow\(page, pages\)/)
assert.match(list, /aria-current=\{item === page \? 'page' : undefined\}/)
assert.match(list, />Previous<\/button>/)
assert.match(list, />Next<\/button>/)
assert.match(list, /onClick=\{open\}/)
assert.match(list, />Edit<\/button>/)
assert.match(list, />More<\/button>/)
// Phones hide the actions column, so the first cell must be a button for keyboard users.
assert.match(list, /className="record-link"/)
assert.match(list, /record-skeleton/)
assert.match(list, /Could not load \{noun\}\. Try again\./)
assert.match(list, /No \{noun\} yet/)
assert.doesNotMatch(list, /Load more/)
// Bulk delete (Latte#113): select boxes only when the caller may delete, one confirmation, one DELETE per row, failures counted.
assert.match(list, /const canSelect = canDelete\n/)
assert.match(list, /\{canSelect \? \(\s*<th scope="col" className="record-select record-optional">/)
assert.match(list, /aria-label="Select all records on this page"/)
assert.match(list, /\{selected\.length\} selected/)
assert.match(list, /keys\.map\(\(key\) => crud\.remove\(table, key\)\)/)
assert.match(list, /Promise\.allSettled/)
assert.match(list, /Pane could not delete \$\{failed\}/)
assert.match(list, /setSelected\(\[\]\)\n\s*setBulkConfirming\(false\)\n\s*crud\.list/)
// The search row (Latte#99): labelled field, clear button, pause or submit, paging restarts, empty state.
assert.match(list, /<label htmlFor="record-search-input">/)
assert.match(list, /role="search"/)
assert.match(list, /Clear search/)
assert.match(list, /No records match your search\./)
assert.match(list, /setPage\(1\); setQuery\(next\)/)
assert.match(list, /event\.key === 'Escape'/)

// The records design (Latte#111): filters, page size, status tones, avatar, full pagination.
const designed = buildRecordView({
  ...map,
  ui: { ...map.ui, list: { columns: ['name', 'price'], filters: ['available', 'price', 'missing', 'name'], page_size: 10 } },
  fields: map.fields.map((item) => item.name === 'name'
    ? { ...item, ui: { ...item.ui, widget: 'avatar' } }
    : item.name === 'price'
      ? { ...item, ui: { ...item.ui, widget: 'status', tones: { '1': 'success', '2': 'bogus', Late: 'danger' }, options: [{ value: 1, label: 'One' }, { value: 'x' }] } }
      : item),
})
assert.equal(designed.pageSize, 10)
assert.equal(buildRecordView({ ...map, ui: { ...map.ui, list: { page_size: 500 } } }).pageSize, 25)
assert.equal(view.pageSize, 25)
// Booleans offer Yes / No, a field with options offers them, a field without either and unknown names offer nothing.
assert.deepEqual(designed.filters.map((item) => item.name), ['available', 'price'])
assert.deepEqual(designed.filters[0].options, [{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }])
assert.deepEqual(designed.filters[1].options, [{ value: '1', label: 'One' }, { value: 'x', label: 'x' }])
// Configured boolean options go on the wire as 1/0, labels kept.
const boolOptions = buildRecordView({
  ...map,
  ui: { ...map.ui, list: { filters: ['available'] } },
  fields: map.fields.map((item) => item.name === 'available' ? { ...item, ui: { ...item.ui, options: [{ value: true, label: 'Open' }, { value: false, label: 'Shut' }] } } : item),
})
assert.deepEqual(boolOptions.filters[0].options, [{ value: '1', label: 'Open' }, { value: '0', label: 'Shut' }])
assert.equal(designed.columns[0].avatar, true)
assert.equal(designed.columns[1].avatar, false)
assert.deepEqual(designed.columns[1].tones, { 1: 'success', Late: 'danger' })
assert.equal(recordTone(designed.columns[1].tones, 1), 'success')
assert.equal(recordTone(designed.columns[1].tones, 'other'), 'neutral')
assert.equal(recordInitials('Ada Lovelace King'), 'AL')
assert.equal(recordInitials('  tea '), 'T')
assert.equal(recordInitials(null), '')
assert.match(list, />First<\/button>/)
assert.match(list, />Last<\/button>/)
assert.match(list, /entries/)
assert.match(list, /sort-icon/)
assert.match(list, /data-tone=/)
const css = readFileSync('src/App.css', 'utf8')
assert.match(css, /@media \(max-width: 720px\) \{\s+\.record-optional/)
// The phone card display rule must not out-specify .record-optional and bring hidden cells back.
assert.match(css, /\.record-table tr td:not\(\.record-optional\) \{ display: block/)
assert.doesNotMatch(css, /\.record-table tr td \{ display: block/)
assert.match(css, /td\.record-second \{ grid-column: 1; grid-row: 2/)
assert.match(css, /tr\.record-row::after \{ content: '›'/)
assert.match(list, /record-second/)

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
const formFields = byName(buildRecordView({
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
assert.deepEqual([formFields.name.width, formFields.price.width, formFields.contact.width, formFields.notes.width], ['half', 'third', 'full', 'full'])
assert.equal(formFields.notes.widget, 'select')
assert.deepEqual(formFields.notes.options, [{ value: 'a', label: 'Alpha' }, { value: '2', label: '2' }])
assert.equal(formFields.available.widget, 'toggle')
assert.equal(formFields.available.input, 'checkbox')
// A select or radio without options falls back to the plain input.
assert.equal(byName(buildRecordView({ ...map, fields: map.fields.map((item) => (item.name === 'notes' ? { ...item, ui: { widget: 'radio' } } : item)) })).notes.widget, null)
// Required: not nullable, not the key, not computed. Read-only: the key and computed fields.
assert.deepEqual(['name', 'price', 'id', 'created_at'].map((key) => formFields[key].required), [true, false, false, false])
assert.deepEqual(['id', 'created_at', 'name'].map((key) => formFields[key].readOnly), [true, true, false])
assert.equal(formFields.created_at.computed, true)
assert.equal(recordFormBody(Object.values(formFields), { name: 'Tea', created_at: 'x', id: '1' }).body.created_at, undefined)
// Editing leaves an untouched (empty) password out; creating still sends null, and a typed one is sent.
const pwFields = [field('text', 'string'), field('password', 'password')].map((item, index) => ({ ...item, name: ['name', 'secret'][index] }))
assert.deepEqual(recordFormBody(pwFields, { name: 'Ann', secret: '' }, true).body, { name: 'Ann' })
assert.deepEqual(recordFormBody(pwFields, { name: 'Ann', secret: 'x' }, true).body, { name: 'Ann', secret: 'x' })
assert.deepEqual(recordFormBody(pwFields, { name: 'Ann', secret: '' }).body, { name: 'Ann', secret: null })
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
assert.match(form, /crud\.getVersioned\(table, mode\.key as string\)/)
assert.match(form, /crud\.update\(table, mode\.key, body, etag\)/)
assert.match(form, /paneErrorStatus\(error\) === 412/)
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
  calls.push({ headers: request.headers, params: request.params, method: request.method, url: request.url, baseURL: request.baseURL, data: request.data })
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
await crud.update('products', 8, { name: 'Honey' }, '"v3"')
assert.equal(calls[2].method, 'put')
assert.equal(calls[2].url, '/crud/products/8')
assert.equal(calls[2].headers['If-Match'], '"v3"')
await crud.remove('products', 8)
assert.equal(calls[3].method, 'delete')
assert.equal(calls[3].url, '/crud/products/8')
reply = { status: 200, headers: { etag: '"v4"' }, data: { status: 'OK', data: [{ id: 8, name: 'Honey' }] } }
assert.deepEqual(await crud.getVersioned('products', 8), { row: { id: 8, name: 'Honey' }, etag: '"v4"' })
reply = { status: 404, data: '' }
assert.equal(await crud.getVersioned('products', 99), null)
reply = { status: 200, data: { status: 'OK', data: [{ id: 8 }] } }
await assert.rejects(() => crud.getVersioned('products', 8), /ETag/)
reply = { status: 204, data: '' }

// The search term goes to Pane as `q`; blank means no search, and it is cut to 200 characters.
reply = { status: 200, data: { status: 'OK', data: [], pagination: { page: 1, limit: 25, total: 0 } } }
const searchFrom = calls.length
await crud.list('products', { page: 2, q: '  tea  ' })
await crud.list('products', { page: 1, q: '   ' })
await crud.list('products', { q: 'x'.repeat(300) })
assert.deepEqual(calls[searchFrom].params, { page: 2, q: 'tea' })
assert.deepEqual(calls[searchFrom + 1].params, { page: 1 })
assert.equal(calls[searchFrom + 2].params.q.length, 200)

// Filters go as filter[field]=value; blank values and unmapped names are dropped.
const filterFrom = calls.length
await crud.list('products', { page: 1, limit: 10, filter: { available: '1', status: '', 'Bad-Name': 'x' } })
assert.deepEqual(calls[filterFrom].params, { page: 1, limit: 10, 'filter[available]': '1' })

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
await assert.rejects(() => crud.update('products', '', {}, '"v1"'), /record key/)
await assert.rejects(() => crud.create('Bad-Name', {}), /stable map names/)
assert.equal(calls.length, before)
// Read-only booleans carry the lock; radio groups carry the id and the error/required ARIA wiring.
assert.match(form, /\{field\.label\}\{marker\}\{lock\}\s*<\/label>/)
assert.match(form, /role="radiogroup"[\s\S]{0,200}aria-invalid=\{common\['aria-invalid'\]\}/)
assert.match(form, /className="record-radios"\s+id=\{id\}/)
// Delete follows Pane's write flag, as in the list (Latte#112, Pane#273).
assert.doesNotMatch(form, /hasUserRole|context\.session/)
assert.match(form, /const canDelete = editing && view\.writes\.delete\n/)
assert.match(form, /\{canDelete \? <button className="button danger record-delete"[^\n]*setConfirmDelete\(true\)/)
assert.equal(form.match(/setConfirmDelete\(true\)/g).length, 1)
console.log('records ok')
