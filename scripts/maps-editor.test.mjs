import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AxiosError } from 'axios'
import {
  buildMapBody,
  buildMapEdit,
  buildRecordView,
  createMapsService,
  createPaneClient,
  mapPaneErrorKey,
  mapSaveAllowed,
  mapSaveLosses,
  paneErrorCode,
} from '../packages/latte-core/dist/index.js'

// Maps editor (Latte#71): edits a table map through Pane's maps admin API (PUT /maps/{source}/{table}, If-Match).
const map = JSON.parse(readFileSync('scripts/fixtures/data-products-table-map.json', 'utf8')).data.attributes
const find = (edit, name) => edit.fields.find((field) => field.name === name)

// The editor starts from what the map says, ignoring unknown columns.
const edit = buildMapEdit(map)
assert.equal(edit.label, 'Products')
assert.equal(edit.description, 'Things for sale')
assert.deepEqual(edit.columns, ['name', 'price', 'secret_note'])
assert.equal(edit.sortField, 'created_at')
assert.equal(edit.sortDescending, true)
assert.deepEqual(find(edit, 'name').validations, [{ rule: 'max', value: '12', message: '' }])
assert.equal(find(edit, 'name').label, 'Product name')

// Saving without changes sends the same map back.
const untouched = buildMapBody(map, edit)
assert.deepEqual(untouched.errors, {})
assert.deepEqual(untouched.body.fields.map((field) => field.name), map.fields.map((field) => field.name))
assert.deepEqual(untouched.body.fields.find((field) => field.name === 'name').validations, [{ rule: 'max', value: 12 }])
assert.equal(untouched.body.ui.list.default_sort, '-created_at')

// A change: new label, hidden field, a new rule, reordered columns and fields, other `ui` keys kept.
const withUi = { ...map, ui: { ...map.ui, dashboard: { count: true } } }
const changed = buildMapEdit(withUi)
changed.label = '  Goods '
changed.columns = ['price', 'name']
changed.sortField = 'name'
changed.sortDescending = false
changed.fields = [find(changed, 'name'), find(changed, 'id'), ...changed.fields.filter((field) => !['id', 'name'].includes(field.name))]
find(changed, 'price').hidden = true
find(changed, 'price').validations.push({ rule: 'max', value: '99.5', message: 'Too much.' })
find(changed, 'name').help = ''
const { body, errors } = buildMapBody(withUi, changed)
assert.deepEqual(errors, {})
assert.equal(body.ui.label, 'Goods')
assert.deepEqual(body.ui.list, { columns: ['price', 'name'], default_sort: 'name' })
assert.deepEqual(body.ui.dashboard, { count: true })
assert.deepEqual(body.fields.slice(0, 2).map((field) => field.name), ['name', 'id'])
const price = body.fields.find((field) => field.name === 'price')
assert.equal(price.ui.hidden, true)
assert.deepEqual(price.validations, [{ rule: 'min', value: 0, message: "Prices can't be negative." }, { rule: 'max', value: 99.5, message: 'Too much.' }])
// An emptied help text leaves the key out; the label stays.
assert.deepEqual(body.fields.find((field) => field.name === 'name').ui, { label: 'Product name' })
// The field's other parts are sent as they were read.
assert.equal(body.fields.find((field) => field.name === 'tags').type, 'array')

// Pane only accepts an object or null for `computed`: the read's boolean is never sent back.
assert.ok(untouched.body.fields.every((field) => field.computed === null))

// Guard (owner decision): a save is blocked until overridden, and lists the computed fields it would drop.
const computedMap = { ...map, fields: map.fields.map((field, at) => (at === 0 ? { ...field, computed: true } : field)) }
assert.deepEqual(mapSaveLosses(map), [{ field: 'created_at', rule: 'computed definition' }])
assert.deepEqual(mapSaveLosses(computedMap), [{ field: 'id', rule: 'computed definition' }, { field: 'created_at', rule: 'computed definition' }])
assert.deepEqual(mapSaveLosses({ ...map, fields: map.fields.map((field) => ({ ...field, computed: false })) }), [])
assert.equal(mapSaveAllowed(false), false)
assert.equal(mapSaveAllowed(true), true)
// With the override, the saved map is what the owner chose: computed is sent as null.
assert.equal(buildMapBody(computedMap, buildMapEdit(computedMap)).body.fields[0].computed, null)

// Problems found before sending.
const bad = buildMapEdit(map)
find(bad, 'name').validations = [{ rule: 'max', value: 'lots', message: '' }]
bad.columns = ['name', 'name']
bad.sortField = 'nope'
const problems = buildMapBody(map, bad).errors
assert.equal(problems['name.validations.0'], 'Enter a number.')
assert.match(problems.columns, /only once/)
assert.match(problems.sort, /one of the fields/)

// A map bound to a prefixed or renamed table: Pane does not show the physical name, so the owner supplies it.
assert.equal('sql_name' in untouched.body, false)
const bound = buildMapEdit(map)
bound.sqlName = ' sweegly_ira_lists '
assert.equal(buildMapBody(map, bound).body.sql_name, 'sweegly_ira_lists')
bound.sqlName = 'Bad Name'
assert.equal(buildMapBody(map, bound).errors.sql_name, 'Use lowercase letters, digits and underscores.')

// Field columns can be renamed too: the owner supplies the physical column name.
assert.equal('sql_name' in untouched.body.fields[0], false)
const aliased = buildMapEdit(map)
find(aliased, 'name').sqlName = ' physical_name '
assert.equal(buildMapBody(map, aliased).body.fields.find((f) => f.name === 'name').sql_name, 'physical_name')
find(aliased, 'name').sqlName = 'Bad Name'
assert.equal(buildMapBody(map, aliased).errors['name.sql_name'], 'Use lowercase letters, digits and underscores.')

// The saved map still draws the generic views (#81): the edit reaches them through Pane's map.
const view = buildRecordView({ ...map, ui: body.ui, fields: body.fields })
assert.deepEqual(view.columns.map((column) => column.name), ['price', 'name'])
assert.equal(view.fields[0].name, 'name')

// Records screen keys (Latte#114): filters, page sizes, widths, widgets, options, tones and section settings.
const screen = {
  ...map,
  ui: {
    ...map.ui,
    list: { ...map.ui.list, search: ['name'] },
    groups: [{ label: 'Pricing', fields: ['price'], description: 'Money', layout: 'horizontal' }, { label: 'Other', fields: ['notes'] }],
  },
  fields: map.fields.map((field) => (field.name === 'available'
    ? { ...field, ui: { widget: 'status', tones: { 1: 'success', 0: 'danger' }, options: [{ value: 1, label: 'Yes' }, { value: 0, label: 'No' }] } }
    : field)),
}
const screenEdit = buildMapEdit(screen)
assert.deepEqual(screenEdit.groups, [{ label: 'Pricing', description: 'Money', layout: 'horizontal' }, { label: 'Other', description: '', layout: 'vertical' }])
assert.deepEqual(find(screenEdit, 'available').tones, [{ value: '0', tone: 'danger' }, { value: '1', tone: 'success' }])
assert.deepEqual(find(screenEdit, 'available').options, [{ value: '1', label: 'Yes', original: 1 }, { value: '0', label: 'No', original: 0 }])
assert.equal(find(screenEdit, 'notes').widget, 'textarea')

// Saved untouched, the keys come back as read: option values keep their type and unedited list keys survive.
const screenSame = buildMapBody(screen, screenEdit)
assert.deepEqual(screenSame.errors, {})
assert.deepEqual(screenSame.body.fields.find((field) => field.name === 'available').ui.options, [{ value: 1, label: 'Yes' }, { value: 0, label: 'No' }])
assert.deepEqual(screenSame.body.ui.list.search, ['name'])
assert.deepEqual(screenSame.body.ui.groups, screen.ui.groups)

const screenChange = buildMapEdit(screen)
screenChange.filters = ['available', 'name']
screenChange.pageSize = ' 20 '
screenChange.maxPageSize = '50'
screenChange.groups[0].description = ''
screenChange.groups[0].layout = 'vertical'
screenChange.groups[1].description = ' More '
screenChange.groups[1].layout = 'horizontal'
Object.assign(find(screenChange, 'price'), { width: 'half', widget: 'text' })
find(screenChange, 'price').options = [{ value: '5', label: 'Five' }, { value: '', label: '' }]
find(screenChange, 'name').width = ''
find(screenChange, 'available').tones = [{ value: ' 1 ', tone: 'warning' }]
find(screenChange, 'available').options = []
const screenOut = buildMapBody(screen, screenChange)
assert.deepEqual(screenOut.errors, {})
assert.deepEqual(screenOut.body.ui.list, { columns: ['name', 'price', 'secret_note'], default_sort: '-created_at', search: ['name'], filters: ['available', 'name'], page_size: 20, max_page_size: 50 })
assert.deepEqual(screenOut.body.ui.groups, [{ label: 'Pricing', fields: ['price'] }, { label: 'Other', fields: ['notes'], description: 'More', layout: 'horizontal' }])
const outPrice = screenOut.body.fields.find((field) => field.name === 'price').ui
assert.deepEqual(outPrice, { width: 'half', widget: 'text', options: [{ value: 5, label: 'Five' }] })
assert.deepEqual(screenOut.body.fields.find((field) => field.name === 'available').ui, { widget: 'status', tones: { 1: 'warning' } })

// Pane tells the number 1 from the text "1": both round-trip, and each row keeps its own value.
const mixed = {
  ...map,
  fields: map.fields.map((field) => (field.name === 'name' ? { ...field, ui: { options: [{ value: 1, label: 'Number' }, { value: '1', label: 'Text' }] } } : field)),
}
const mixedOptions = (change) => {
  const edit = buildMapEdit(mixed)
  change(find(edit, 'name').options)
  const out = buildMapBody(mixed, edit)
  return out.errors['name.options'] ?? out.body.fields.find((field) => field.name === 'name').ui.options
}
assert.deepEqual(mixedOptions(() => {}), [{ value: 1, label: 'Number' }, { value: '1', label: 'Text' }])
assert.deepEqual(mixedOptions((rows) => { rows[1].label = 'Words' }), [{ value: 1, label: 'Number' }, { value: '1', label: 'Words' }])
assert.deepEqual(mixedOptions((rows) => { rows.shift() }), [{ value: '1', label: 'Text' }])
assert.deepEqual(mixedOptions((rows) => { rows[1].value = '2' }), [{ value: 1, label: 'Number' }, { value: '2', label: 'Text' }])
// A new or changed row may not repeat a value already on screen.
assert.match(mixedOptions((rows) => { rows.push({ value: '1', label: 'Again' }) }), /different/)
// Pane requires a label on every option.
assert.match(mixedOptions((rows) => { rows.push({ value: '4', label: ' ' }) }), /needs a label/)
assert.match(mixedOptions((rows) => { rows.push({ value: '3', label: 'A' }, { value: '3', label: 'B' }) }), /different/)

// Clearing the keys drops them.
const cleared = buildMapEdit(screen)
cleared.filters = []
cleared.pageSize = ''
cleared.maxPageSize = ''
assert.equal('filters' in buildMapBody(screen, cleared).body.ui.list, false)
assert.equal('page_size' in buildMapBody(screen, cleared).body.ui.list, false)

// Problems found before sending.
const wrong = buildMapEdit(screen)
wrong.filters = ['nope', 'name']
wrong.pageSize = '0'
wrong.groups[0].description = 'x'.repeat(256)
find(wrong, 'name').width = 'wide'
find(wrong, 'price').options = [{ value: '1', label: 'A' }, { value: '1', label: 'B' }]
find(wrong, 'contact').options = [{ value: '', label: 'No value' }]
find(wrong, 'id').options = [{ value: 'abc', label: 'Text' }]
find(wrong, 'available').tones = [{ value: '1', tone: 'blue' }]
find(wrong, 'tags').tones = [{ value: 'a', tone: 'danger' }, { value: 'a', tone: 'neutral' }]
const wrongErrors = buildMapBody(screen, wrong).errors
assert.match(wrongErrors.filters, /one of the fields/)
assert.match(wrongErrors.page_size, /1 to 100/)
assert.match(wrongErrors['groups.0.description'], /at most 255/)
assert.match(wrongErrors['name.width'], /full, half or third/)
assert.match(wrongErrors['price.options'], /different/)
assert.match(wrongErrors['contact.options'], /needs a value/)
assert.match(wrongErrors['id.options'], /numbers/)
assert.match(wrongErrors['available.tones'], /success, warning, danger or neutral/)
assert.match(wrongErrors['tags.tones'], /one tone/)
const range = buildMapEdit(screen)
range.pageSize = '30'
range.maxPageSize = '10'
assert.match(buildMapBody(screen, range).errors.max_page_size, /below the page size/)
range.maxPageSize = '101'
assert.match(buildMapBody(screen, range).errors.max_page_size, /1 to 100/)

// Pane's 422 paths land on the input that sets them.
const sent = screenOut.body
assert.equal(mapPaneErrorKey('ui.list.filters', sent), 'filters')
assert.equal(mapPaneErrorKey('ui.list.max_page_size', sent), 'max_page_size')
assert.equal(mapPaneErrorKey('ui.groups.1.layout', sent), 'groups.1.layout')
assert.equal(mapPaneErrorKey('fields.2.ui.width', sent), `${sent.fields[2].name}.width`)
assert.equal(mapPaneErrorKey('fields.2.ui.options.0.value', sent), `${sent.fields[2].name}.options`)
assert.equal(mapPaneErrorKey('fields.2.ui.tones', sent), `${sent.fields[2].name}.tones`)
assert.equal(mapPaneErrorKey('ui.label', sent), 'ui.label')
assert.equal(mapPaneErrorKey('fields.99.ui.width', sent), 'fields.99.ui.width')

// Requests: PUT with If-Match, never without the version; stable map names only.
const config = { paneBaseUrl: '/pane', expectedApplicationId: '01900000-0000-7000-8000-000000000042', expectedOrigin: 'https://latte.test' }
const requests = []
function service(respond) {
  const pane = createPaneClient(config)
  pane.defaults.adapter = async (request) => {
    requests.push(request)
    return respond(request)
  }
  return createMapsService(pane, config)
}
const answer = (request, status, data, headers = {}) => {
  const response = { status, statusText: String(status), headers, config: request, data }
  if (status < 400) return response
  throw new AxiosError('failed', 'ERR_BAD_REQUEST', request, null, response)
}

const ok = service((request) => answer(request, 200, { data: { type: 'table_map', attributes: map } }, { etag: '"table_map-3"' }))
const saved = await ok.saveTableMap('app', 'products', '"table_map-2"', body)
assert.equal(saved.etag, '"table_map-3"')
assert.equal(requests[0].method, 'put')
assert.equal(requests[0].url, '/maps/app/products')
assert.equal(requests[0].headers.get('If-Match'), '"table_map-2"')
assert.deepEqual(JSON.parse(requests[0].data), body)
await assert.rejects(ok.saveTableMap('App', 'products', '"x"', body), /stable map names/)
await assert.rejects(ok.saveTableMap('app', '../users', '"x"', body), /stable map names/)
assert.equal(requests.length, 1)

// A stale edit is Pane's 412 version_conflict; a system map is 409 system_map_protected.
for (const [status, code] of [[412, 'version_conflict'], [409, 'system_map_protected'], [403, 'permission_denied']]) {
  const failing = service((request) => answer(request, status, { error: { code, message: 'no' } }))
  await assert.rejects(
    failing.saveTableMap('app', 'products', '"table_map-1"', body),
    (error) => paneErrorCode(error) === code && error.response.status === status,
  )
}

// A field the editor does not show (its name is not a valid map name) is sent back as read, so a save never deletes it (Latte#120).
const odd = { ...map, fields: [...map.fields, { ...map.fields[0], name: 'createdAt', primary: false }, { ...map.fields[0], name: 'Phone_2', primary: false }] }
const oddBody = buildMapBody(odd, buildMapEdit(odd))
assert.deepEqual(oddBody.errors, {})
assert.deepEqual(oddBody.body.fields.map((field) => field.name).sort(), odd.fields.map((field) => field.name).sort())
assert.equal(oddBody.body.fields.find((field) => field.name === 'Phone_2').computed, null)

console.log('maps editor ok')
