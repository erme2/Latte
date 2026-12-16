import type { AxiosInstance } from 'axios'
import type { ItemResponse, VersionedItemResponse } from './types.js'
import { rejectPaneAccessFailure } from './errors.js'
import { versionedItemResponse as versioned } from './versioned.js'

// Shapes of Pane's maps read API (`getMaps` and `getTableMap` in contracts/pane-v1.json, Pane#154).

export const mapFunctionKeys = ['records', 'members', 'dashboard'] as const

export type MapFunctionKey = (typeof mapFunctionKeys)[number]

export type MapMenuTarget =
  | { type: 'table'; source: string; table: string }
  | { type: 'function'; function: MapFunctionKey }

export type MapMenuItem = {
  key: string
  label: string
  icon: string | null
  target: MapMenuTarget
  parent: string | null
  position: number
}

export type MapFunction = { key: MapFunctionKey; enabled: boolean }

export type MapPublicSetting = { key: string; type: string; value: unknown }

export type MapTableUi = {
  label?: string
  description?: string
  list?: { columns?: string[]; default_sort?: string; filters?: string[]; page_size?: number; max_page_size?: number; [key: string]: unknown }
  groups?: { label?: string; fields?: string[]; description?: string; layout?: string; [key: string]: unknown }[]
  dashboard?: MapTableDashboard
  [key: string]: unknown
}

// A table's dashboard card (Latte convention in the table's `ui`; Pane keeps `ui` open):
// `count` shows the row total, `recent` (1 to 10) lists that many rows ordered by `sort`, newest first (`recent` is ignored without a valid `sort`).
export type MapTableDashboard = { count?: boolean; recent?: number; sort?: string; position?: number }

export type MapFieldUi = {
  label?: string
  widget?: string
  help?: string
  hidden?: boolean
  width?: string
  options?: { value: unknown; label?: string }[]
  tones?: Record<string, string>
  [key: string]: unknown
}

// The writes Pane opens to the caller on a table (Pane#273). Pane still decides each write.
export type MapTableWrites = { create: boolean; update: boolean; delete: boolean }

export type MapTableSummary = {
  source: string
  table: string
  description: string | null
  system: boolean
  version: number
  ui: MapTableUi | null
  writes?: MapTableWrites
}

export type MapFieldValidation = {
  rule: 'max' | 'min' | 'email'
  value?: string | number | boolean | null
  message?: string
}

export type MapField = {
  name: string
  type: 'number' | 'string' | 'text' | 'boolean' | 'date' | 'array' | 'password' | 'json'
  description: string | null
  format: string | null
  primary: boolean
  nullable: boolean
  sortable: boolean
  computed: boolean
  default: unknown
  validations: MapFieldValidation[]
  ui: MapFieldUi | null
}

export type MapsAttributes = {
  version: number
  menu: MapMenuItem[]
  functions: MapFunction[]
  settings: MapPublicSetting[]
  tables: MapTableSummary[]
}

export type MapsResource = { type: 'maps'; attributes: MapsAttributes }

export type TableMapResource = {
  type: 'table_map'
  attributes: MapTableSummary & { fields: MapField[] }
}

const mapNamePattern = /^[a-z][a-z0-9_]{0,63}$/

const fieldNamePattern = /^[A-Za-z][A-Za-z0-9_]{0,63}$/

/** A field is a column as it is in the database, so (like Pane) its name may have capitals; table and source names stay lowercase. */
export function isFieldName(value: unknown): value is string {
  return typeof value === 'string' && fieldNamePattern.test(value)
}

export function isMapName(value: unknown): value is string {
  return typeof value === 'string' && mapNamePattern.test(value)
}

export function createMapsService(pane: AxiosInstance) {
  return {
    async getMaps(): Promise<VersionedItemResponse<MapsResource>> {
      const response = await pane
        .get<ItemResponse<MapsResource>>('/maps')
        .catch(rejectPaneAccessFailure)
      return versioned(response)
    },

    // Replaces a whole table map (maps admin API, Pane#157). `etag` is the one `getTableMap` returned, so a stale edit
    // fails with 412 `version_conflict` instead of overwriting; system maps answer 409 `system_map_protected`.
    async saveTableMap(
      source: string,
      table: string,
      etag: string,
      body: TableMapBody,
    ): Promise<VersionedItemResponse<TableMapResource>> {
      if (!isMapName(source) || !isMapName(table)) {
        throw new Error('Table maps are addressed by stable map names.')
      }

      const response = await pane
        .put<ItemResponse<TableMapResource>>(`/maps/${source}/${table}`, body, { headers: { 'If-Match': etag } })
        .catch(rejectPaneAccessFailure)
      return versioned(response)
    },

    // source and table usually come from the page URL, so they are checked before any request.
    async getTableMap(source: string, table: string): Promise<VersionedItemResponse<TableMapResource>> {
      if (!isMapName(source) || !isMapName(table)) {
        throw new Error('Table maps are addressed by stable map names.')
      }

      const response = await pane
        .get<ItemResponse<TableMapResource>>(`/maps/${source}/${table}`)
        .catch(rejectPaneAccessFailure)
      return versioned(response)
    },
  }
}

export type MapsService = ReturnType<typeof createMapsService>

/** What the maps editor changes of a table map; everything else is sent back as read. */
export type MapFieldEdit = {
  name: string
  label: string
  help: string
  hidden: boolean
  /** The physical column name, when it differs from the field name. Not shown by Pane's read, so '' unless the owner types it. */
  sqlName: string
  /** Only `max`, `min` and `email` are edited; other rules (`unique`, `exists`) stay as they are. */
  validations: { rule: 'max' | 'min' | 'email'; value: string; message: string }[]
  /** `ui.width`: '' (not set, full), `full`, `half` or `third`. */
  width: string
  /** `ui.widget`: '' for the type's default. */
  widget: string
  /** `ui.options` rows, for `select` and `radio` widgets and list filters. `original` is the value of a row that was
   * read from the map: Pane tells `1` and `"1"` apart, the text in the input can't. */
  options: { value: string; label: string; original?: string | number | boolean }[]
  /** `ui.tones` rows (value to tone), for the `status` widget. */
  tones: { value: string; tone: string }[]
}

/** A form section of `ui.groups`: its title and fields are kept; description and layout are edited. */
export type MapGroupEdit = { label: string; description: string; layout: 'vertical' | 'horizontal' }

export type MapEdit = {
  label: string
  description: string
  /**
   * The physical table name, when it differs from the map name. Pane's read does not show it, so it stays
   * '' (the map name is used) unless the owner types it before an override save.
   */
  sqlName: string
  /** Field names, in list order. */
  columns: string[]
  /** Field name, or '' for none. */
  sortField: string
  sortDescending: boolean
  /** `ui.list.filters`: field names, in order. */
  filters: string[]
  /** `ui.list.page_size` and `ui.list.max_page_size` (1 to 100), '' when not set. */
  pageSize: string
  maxPageSize: string
  /** `ui.groups`, in order. */
  groups: MapGroupEdit[]
  /** Every field of the map, in form order. */
  fields: MapFieldEdit[]
}

export type TableMapBody = {
  sql_name?: string
  description: string | null
  ui: MapTableUi | null
  fields: (Omit<MapField, 'computed'> & { computed: null; sql_name?: string })[]
}

/**
 * What a save would drop. Pane's read of a map is lossy: it hides private `unique` and `exists` rules, SQL aliases,
 * access rules and the definition of computed fields, and the save replaces the whole map. Only computed fields
 * can be told from the read; the rest cannot be seen, so every save carries this warning (owner decision, Latte#71).
 */
export type MapSaveLoss = { field: string; rule: string }

export function mapSaveLosses(table: TableMapResource['attributes']): MapSaveLoss[] {
  return table.fields.filter((field) => field.computed).map((field) => ({ field: field.name, rule: 'computed definition' }))
}

const editableRules = ['max', 'min', 'email'] as const

export const mapFieldWidths = ['full', 'half', 'third'] as const
export const mapTones = ['success', 'warning', 'danger', 'neutral'] as const
/** The widgets Latte draws; a map may name others, which Latte ignores. */
export const mapWidgets = ['text', 'textarea', 'select', 'radio', 'toggle', 'status', 'avatar'] as const
export const mapOptionsMax = 100
export const mapTonesMax = 50
const mapTextMax = 255

function scalarText(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : ''
}

function pageSizeText(value: unknown): string {
  return typeof value === 'number' && Number.isInteger(value) ? String(value) : ''
}

/** The starting values of the maps editor, from a table's map. */
export function buildMapEdit(table: TableMapResource['attributes']): MapEdit {
  const fields = table.fields.filter((field) => isFieldName(field.name))
  const names = new Set(fields.map((field) => field.name))
  const rawSort = typeof table.ui?.list?.default_sort === 'string' ? table.ui.list.default_sort : ''
  const sortName = rawSort.startsWith('-') ? rawSort.slice(1) : rawSort

  return {
    label: table.ui?.label ?? '',
    description: table.description ?? '',
    sqlName: '',
    columns: Array.isArray(table.ui?.list?.columns)
      ? table.ui.list.columns.filter((name): name is string => typeof name === 'string' && names.has(name))
      : [],
    sortField: names.has(sortName) ? sortName : '',
    sortDescending: names.has(sortName) && rawSort.startsWith('-'),
    filters: Array.isArray(table.ui?.list?.filters)
      ? table.ui.list.filters.filter((name): name is string => typeof name === 'string' && names.has(name))
      : [],
    pageSize: pageSizeText(table.ui?.list?.page_size),
    maxPageSize: pageSizeText(table.ui?.list?.max_page_size),
    groups: (Array.isArray(table.ui?.groups) ? table.ui.groups : []).map((group) => ({
      label: typeof group?.label === 'string' ? group.label : '',
      description: typeof group?.description === 'string' ? group.description : '',
      layout: group?.layout === 'horizontal' ? 'horizontal' : 'vertical',
    })),
    fields: fields.map((field) => ({
      name: field.name,
      label: field.ui?.label ?? '',
      help: typeof field.ui?.help === 'string' ? field.ui.help : '',
      hidden: field.ui?.hidden === true,
      sqlName: '',
      width: typeof field.ui?.width === 'string' ? field.ui.width : '',
      widget: typeof field.ui?.widget === 'string' ? field.ui.widget : '',
      options: (Array.isArray(field.ui?.options) ? field.ui.options : []).flatMap((option) =>
        (option && scalarText(option.value) !== '' ? [{ value: scalarText(option.value), label: typeof option.label === 'string' ? option.label : '', original: option.value as string | number | boolean }] : [])),
      tones: Object.entries(field.ui?.tones && typeof field.ui.tones === 'object' ? field.ui.tones : {}).flatMap(([value, tone]) =>
        (typeof tone === 'string' ? [{ value, tone }] : [])),
      validations: field.validations.flatMap((rule) =>
        (editableRules as readonly string[]).includes(rule.rule)
          ? [{ rule: rule.rule, value: rule.value === undefined || rule.value === null ? '' : String(rule.value), message: rule.message ?? '' }]
          : []),
    })),
  }
}

// Sets or drops a key of a `ui` object; an object left empty becomes null.
function withKey<T extends Record<string, unknown>>(ui: T | null | undefined, key: string, value: unknown): T | null {
  const next: Record<string, unknown> = { ...(ui ?? {}) }
  if (value === '' || value === undefined || value === null || value === false) delete next[key]
  else next[key] = value
  return Object.keys(next).length > 0 ? (next as T) : null
}

/**
 * The request body for Pane's `PUT /maps/{source}/{table}` from the editor's values: the whole map, with the
 * edited parts replaced and everything else (types, keys, other `ui` keys, other rules) as it was read.
 * `errors` are field problems found before sending (a `max` or `min` rule needs a number, a column must exist, ...),
 * keyed by `table`, `columns`, `sort` or `<field>.validations.<n>`.
 */
export function buildMapBody(
  table: TableMapResource['attributes'],
  edit: MapEdit,
): { body: TableMapBody; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  const original = new Map(table.fields.map((field) => [field.name, field]))
  const known = new Set(edit.fields.map((field) => field.name))

  if (edit.columns.some((name) => !known.has(name))) errors.columns = 'A list column must be one of the fields.'
  if (new Set(edit.columns).size !== edit.columns.length) errors.columns = 'A list column can be shown only once.'
  if (edit.sortField !== '' && !known.has(edit.sortField)) errors.sort = 'Sort by one of the fields.'

  const fields: TableMapBody['fields'] = []
  for (const item of edit.fields) {
    const field = original.get(item.name)
    if (!field) continue
    const kept = field.validations.filter((rule) => !(editableRules as readonly string[]).includes(rule.rule))
    const edited: MapFieldValidation[] = []
    item.validations.forEach((rule, index) => {
      const result: MapFieldValidation = { rule: rule.rule }
      if (rule.rule !== 'email') {
        const value = Number(rule.value)
        if (rule.value.trim() === '' || !Number.isFinite(value)) {
          errors[`${item.name}.validations.${index}`] = 'Enter a number.'
          return
        }
        result.value = value
      }
      if (rule.message.trim() !== '') result.message = rule.message.trim()
      edited.push(result)
    })

    let ui = withKey(field.ui, 'label', item.label.trim())
    ui = withKey(ui, 'help', item.help.trim())
    ui = withKey(ui, 'hidden', item.hidden)
    ui = withKey(ui, 'widget', item.widget.trim())

    if (item.width !== '' && !(mapFieldWidths as readonly string[]).includes(item.width)) errors[`${item.name}.width`] = 'Choose full, half or third.'
    else ui = withKey(ui, 'width', item.width)

    const options = fieldOptions(field, item, errors)
    if (options !== undefined) ui = withKey(ui, 'options', options.length > 0 ? options : null)
    const tones = fieldTones(item, errors)
    if (tones !== undefined) ui = withKey(ui, 'tones', Object.keys(tones).length > 0 ? tones : null)
    // Pane reads `computed` as a boolean but only accepts an object or null on save: the definition is not readable, so it is not sent.
    const columnName = item.sqlName.trim()
    if (columnName !== '' && !mapNamePattern.test(columnName)) errors[`${item.name}.sql_name`] = 'Use lowercase letters, digits and underscores.'
    fields.push({ ...field, computed: null, ...(columnName !== '' ? { sql_name: columnName } : {}), validations: [...kept, ...edited], ui })
  }

  // The editor does not show a field whose name is not a valid map name. It goes back as it was read, because the save replaces the whole map.
  const shown = new Set(edit.fields.map((field) => field.name))
  for (const field of table.fields) {
    if (!shown.has(field.name)) fields.push({ ...field, computed: null })
  }

  let ui = withKey(table.ui, 'label', edit.label.trim())
  const list: Record<string, unknown> = { ...(table.ui?.list ?? {}) }
  if (edit.columns.length > 0) list.columns = edit.columns
  else delete list.columns
  if (edit.sortField !== '') list.default_sort = `${edit.sortDescending ? '-' : ''}${edit.sortField}`
  else delete list.default_sort

  if (edit.filters.some((name) => !known.has(name))) errors.filters = 'A filter must be one of the fields.'
  else if (new Set(edit.filters).size !== edit.filters.length) errors.filters = 'A filter can be shown only once.'
  if (edit.filters.length > 0) list.filters = edit.filters
  else delete list.filters

  const pageSize = pageSizeValue(edit.pageSize)
  const maxPageSize = pageSizeValue(edit.maxPageSize)
  if (pageSize === null) errors.page_size = 'Enter a whole number from 1 to 100.'
  else if (pageSize === undefined) delete list.page_size
  else list.page_size = pageSize
  if (maxPageSize === null) errors.max_page_size = 'Enter a whole number from 1 to 100.'
  else if (maxPageSize === undefined) delete list.max_page_size
  else {
    list.max_page_size = maxPageSize
    if (typeof pageSize === 'number' && maxPageSize < pageSize) errors.max_page_size = 'The largest page size cannot be below the page size.'
  }
  ui = withKey(ui, 'list', Object.keys(list).length > 0 ? list : null)

  const originalGroups = Array.isArray(table.ui?.groups) ? table.ui.groups : []
  if (originalGroups.length > 0) {
    const groups = originalGroups.map((group, index) => {
      const item = edit.groups[index]
      if (!item) return group
      const next: Record<string, unknown> = { ...group }
      const description = item.description.trim()
      if (description.length > mapTextMax) errors[`groups.${index}.description`] = `Use at most ${mapTextMax} characters.`
      if (description !== '') next.description = description
      else delete next.description
      if (item.layout === 'horizontal') next.layout = 'horizontal'
      else delete next.layout
      return next
    })
    ui = withKey(ui, 'groups', groups)
  }

  const sqlName = edit.sqlName.trim()
  if (sqlName !== '' && !mapNamePattern.test(sqlName)) errors.sql_name = 'Use lowercase letters, digits and underscores.'

  return { body: { ...(sqlName !== '' ? { sql_name: sqlName } : {}), description: edit.description.trim() || null, ui, fields }, errors }
}

// '' is not set (undefined), a whole number from 1 to 100 is that number, anything else is null (an error).
function pageSizeValue(text: string): number | null | undefined {
  const trimmed = text.trim()
  if (trimmed === '') return undefined
  const value = Number(trimmed)
  return Number.isInteger(value) && value >= 1 && value <= 100 ? value : null
}

// The `ui.options` to send, or undefined (and an error) when the rows are not valid. A row left empty is dropped;
// a row whose value was not changed keeps it as read, otherwise a number field gets a number and any other field text.
function fieldOptions(field: MapField, item: MapFieldEdit, errors: Record<string, string>): { value: unknown; label: string }[] | undefined {
  const key = `${item.name}.options`
  const rows = item.options.filter((row) => row.value.trim() !== '' || row.label.trim() !== '')
  if (rows.length > mapOptionsMax) { errors[key] = `Use at most ${mapOptionsMax} options.`; return undefined }
  if (rows.some((row) => row.value.trim() === '')) { errors[key] = 'Every option needs a value.'; return undefined }
  if (rows.some((row) => row.label.trim() === '')) { errors[key] = 'Every option needs a label.'; return undefined }
  if (rows.some((row) => row.label.trim().length > mapTextMax)) { errors[key] = `A label can have at most ${mapTextMax} characters.`; return undefined }

  const result: { value: unknown; label: string }[] = []
  // Unchanged rows are compared as Pane does, type included. A new or changed row may not repeat another row's text.
  const seen = new Set<string>()
  const changedTexts: string[] = []
  for (const row of rows) {
    const text = row.value.trim()
    const unchanged = row.original !== undefined && scalarText(row.original).trim() === text
    let value: unknown = unchanged ? row.original : text
    if (!unchanged && field.type === 'number') {
      value = Number(text)
      if (!Number.isFinite(value as number)) { errors[key] = 'A number field needs numbers as option values.'; return undefined }
    }
    if (!unchanged) changedTexts.push(text)
    seen.add(`${typeof value}:${String(value)}`)
    result.push({ value, label: row.label.trim() })
  }
  const repeated = changedTexts.some((text) => rows.filter((row) => row.value.trim() === text).length > 1)
  if (repeated || seen.size !== rows.length) { errors[key] = 'Option values must be different.'; return undefined }
  return result
}

// The `ui.tones` to send (value to tone), or undefined (and an error) when the rows are not valid.
function fieldTones(item: MapFieldEdit, errors: Record<string, string>): Record<string, string> | undefined {
  const key = `${item.name}.tones`
  const rows = item.tones.filter((row) => row.value.trim() !== '')
  if (rows.length > mapTonesMax) { errors[key] = `Use at most ${mapTonesMax} tones.`; return undefined }
  if (rows.some((row) => !(mapTones as readonly string[]).includes(row.tone))) { errors[key] = 'Choose success, warning, danger or neutral for every value.'; return undefined }
  if (new Set(rows.map((row) => row.value.trim())).size !== rows.length) { errors[key] = 'Each value can have one tone.'; return undefined }
  return Object.fromEntries(rows.map((row) => [row.value.trim(), row.tone]))
}

/**
 * Turns the path of a Pane `422 validation_failed` field (`ui.list.filters`, `fields.2.ui.width`, `ui.groups.0.layout`)
 * into the key `buildMapBody` uses for the same input, so the message shows at that input. `body` is the map that was sent
 * (its fields are in the editor's order). A path that has no input of its own is returned as it is.
 */
export function mapPaneErrorKey(path: string, body: TableMapBody): string {
  const list = /^ui\.list\.(filters|page_size|max_page_size)(\.|$)/.exec(path)
  if (list) return list[1]
  const group = /^ui\.groups\.(\d+)\.(description|layout)(\.|$)/.exec(path)
  if (group) return `groups.${group[1]}.${group[2]}`
  const field = /^fields\.(\d+)\.ui\.(width|widget|options|tones)(\.|$)/.exec(path)
  const name = field ? body.fields[Number(field[1])]?.name : undefined
  return field && name ? `${name}.${field[2]}` : path
}

export type MapsShellMenuItem = {
  key: string
  label: string
  icon: string | null
  path: string
  children: MapsShellMenuItem[]
}

export type MapsShellBrand = {
  name?: string
  tagline?: string
  logoUrl?: string
}

export type MapsShell = {
  menu: MapsShellMenuItem[]
  enabledFunctions: ReadonlySet<MapFunctionKey>
  brand: MapsShellBrand
  // The tables the caller can see, as already loaded, so pages need no second /maps request.
  tables: MapTableSummary[]
}

export type MapsShellOptions = {
  // Where the app serves each function. A function without a path has no menu entry.
  functionPaths: Partial<Record<MapFunctionKey, string>>
}

// Public settings the shell reads for its branding. Anything else is left to the product.
export const mapsBrandSettingKeys = {
  name: 'brand_name',
  tagline: 'brand_tagline',
  logoUrl: 'brand_logo_url',
} as const

export function mapsRecordPath(source: string, table: string): string {
  return `/records/${encodeURIComponent(source)}/${encodeURIComponent(table)}`
}

export type DashboardCard = {
  source: string
  table: string
  label: string
  count: boolean
  recent: number
  sort: string | null
  columns: string[]
}

export const dashboardRecentMax = 10

/**
 * The dashboard's cards, from the `ui.dashboard` part of the tables the caller can see:
 * ordered by `position` then label. A table with neither a count nor recent rows, or
 * a malformed config, gets no card. System tables never do.
 */
export function buildDashboardCards(tables: readonly MapTableSummary[]): DashboardCard[] {
  const cards: (DashboardCard & { position: number })[] = []

  for (const table of tables) {
    const config = table.ui?.dashboard
    if (table.system || typeof config !== 'object' || config === null) continue
    if (!isMapName(table.source) || !isMapName(table.table)) continue

    const count = config.count === true
    const sort = isFieldName(config.sort) ? config.sort : null
    // Recent rows need a sort to be newest first (Pane's default order is oldest first), so without one the card keeps its count only.
    const recent = sort !== null && Number.isInteger(config.recent) ? Math.min(Math.max(config.recent as number, 0), dashboardRecentMax) : 0
    if (!count && recent === 0) continue

    const columns = Array.isArray(table.ui?.list?.columns)
      ? table.ui.list.columns.filter((name): name is string => isFieldName(name)).slice(0, 3)
      : []

    cards.push({
      source: table.source,
      table: table.table,
      label: table.ui?.label?.trim() || table.table,
      count,
      recent,
      sort,
      columns,
      position: typeof config.position === 'number' && Number.isFinite(config.position) ? config.position : 0,
    })
  }

  return cards
    .sort((left, right) => left.position - right.position || left.label.localeCompare(right.label))
    .map(({ position: _position, ...card }) => card)
}

export type RecordFormField = {
  name: string
  label: string
  help: string | null
  input: 'text' | 'email' | 'number' | 'checkbox' | 'textarea' | 'date' | 'password' | 'json'
  /** For a `json` input: Pane's `array` type takes a native array, its `json` type a JSON string. */
  wire: 'array' | 'json' | null
  readOnly: boolean
  /** Shown but not editable because Pane computes it (on edit, with a lock). */
  computed: boolean
  /** `nullable: false` on the map: the label gets a `*`. */
  required: boolean
  /** Grid width in a vertical section: `ui.width` (`full`, `half`, `third`; full when unset). */
  width: 'full' | 'half' | 'third'
  /** Choices from `ui.options`, for a `select` or `radio` widget. */
  options: { value: string; label: string }[]
  /** How the field is drawn when it is a choice or a boolean; null for a plain input. */
  widget: 'select' | 'radio' | 'toggle' | null
  /** The form section the field belongs to (its `label` in the table's `ui.groups`); null when ungrouped. */
  group: string | null
}

export type RecordTone = 'success' | 'warning' | 'danger' | 'neutral'

export type RecordFilter = { name: string; label: string; options: { value: string; label: string }[] }

export const recordPageSizeDefault = 25

const recordTones: readonly string[] = ['success', 'warning', 'danger', 'neutral']

/** The status tone of a value: from the field's `ui.tones`, neutral when the value is not listed. */
export function recordTone(tones: Record<string, RecordTone>, value: unknown): RecordTone {
  return tones[String(value)] ?? 'neutral'
}

/** The initials shown in an avatar: first letters of the first two words, upper case; empty for an empty value. */
export function recordInitials(value: unknown): string {
  const words = String(value ?? '').trim().split(/\s+/).filter((word) => word !== '')
  return words.slice(0, 2).map((word) => Array.from(word)[0]?.toUpperCase() ?? '').join('')
}

export type RecordView = {
  title: string
  primaryKey: string | null
  /** From the map's `writes`; all true when Pane doesn't send it, leaving Pane to refuse the write. */
  writes: MapTableWrites
  /** `chip`: show the value as a status chip (the field's `ui.widget` is `chip`, `badge` or `status`; a field named `status` without a widget). */
  columns: { name: string; label: string; sortable: boolean; chip: boolean; avatar: boolean; tones: Record<string, RecordTone> }[]
  /** Filter dropdowns from `ui.list.filters`: choices from the field's `ui.options`, Yes / No for a boolean. */
  filters: RecordFilter[]
  /** `ui.list.page_size` (1 to 100), else 25. */
  pageSize: number
  sort: { name: string; order: 'asc' | 'desc' } | null
  fields: RecordFormField[]
  /** Section settings by group label (`ui.groups` `description` and `layout`). */
  groups: Record<string, RecordFormGroup>
}

export type RecordFormGroup = { description: string | null; layout: 'vertical' | 'horizontal' }

const listColumnsMax = 6

/**
 * The generic list and edit view of one table, from its map: the columns (`ui.list.columns`,
 * else the first visible fields), the default sort (`ui.list.default_sort`, `-name` for descending)
 * and the form fields with their input kind, widget, width and required marker. Hidden fields
 * are left out of the form; the primary key and computed fields are shown read-only on edit and
 * left out on create (Pane assigns them).
 */
export function buildRecordView(table: TableMapResource['attributes']): RecordView {
  const fields = table.fields.filter((field) => isFieldName(field.name))
  const visible = fields.filter((field) => field.ui?.hidden !== true)
  const label = (field: MapField) => field.ui?.label?.trim() || field.name
  const byName = new Map(fields.map((field) => [field.name, field]))

  const configured = Array.isArray(table.ui?.list?.columns)
    ? table.ui.list.columns.filter((name): name is string => typeof name === 'string' && byName.has(name))
    : []
  const columnFields = (configured.length > 0
    ? configured.map((name) => byName.get(name) as MapField)
    : visible.filter((field) => field.type !== 'password').slice(0, listColumnsMax))

  const rawSort = typeof table.ui?.list?.default_sort === 'string' ? table.ui.list.default_sort : ''
  const sortName = rawSort.startsWith('-') ? rawSort.slice(1) : rawSort
  const sortField = byName.get(sortName)
  const primary = fields.find((field) => field.primary) ?? null

  const input = (field: MapField): RecordFormField['input'] => {
    const widget = field.ui?.widget
    if (widget === 'textarea') return 'textarea'
    switch (field.type) {
      case 'number': return 'number'
      case 'boolean': return 'checkbox'
      case 'text': return 'textarea'
      case 'date': return 'date'
      case 'password': return 'password'
      case 'array':
      case 'json': return 'json'
      default: return field.format === 'email' || field.validations.some((rule) => rule.rule === 'email') ? 'email' : 'text'
    }
  }

  const widths = ['full', 'half', 'third'] as const
  const options = (field: MapField): RecordFormField['options'] => (Array.isArray(field.ui?.options)
    ? field.ui.options.flatMap((option) => (option && ['string', 'number', 'boolean'].includes(typeof option.value)
      ? [{ value: String(option.value), label: typeof option.label === 'string' && option.label.trim() !== '' ? option.label.trim() : String(option.value) }]
      : []))
    : [])
  const widgetOf = (field: MapField, choices: RecordFormField['options']): RecordFormField['widget'] => {
    const widget = field.ui?.widget
    if (field.type === 'boolean') return widget === 'toggle' ? 'toggle' : null
    if (choices.length > 0 && (widget === 'select' || widget === 'radio')) return widget
    return null
  }
  const formField = (field: MapField): RecordFormField => {
    const choices = options(field)
    const widget = widgetOf(field, choices)
    return {
      name: field.name,
      label: label(field),
      help: typeof field.ui?.help === 'string' ? field.ui.help : null,
      input: input(field),
      wire: (field.type === 'array' ? 'array' : field.type === 'json' ? 'json' : null) as RecordFormField['wire'],
      readOnly: field.primary || field.computed,
      computed: field.computed,
      required: !field.nullable && !field.primary && !field.computed,
      width: widths.find((width) => width === field.ui?.width) ?? 'full',
      options: widget === 'select' || widget === 'radio' ? choices : [],
      widget,
      group: null as string | null,
    }
  }

  // Pane binds filter values as-is, so a boolean field filters on its stored 1/0, never on 'true'/'false'.
  const wireValue = (field: MapField, value: unknown): string => {
    if (field.type !== 'boolean') return String(value)
    if (value === true || value === 1 || value === '1' || value === 'true') return '1'
    if (value === false || value === 0 || value === '0' || value === 'false') return '0'
    return String(value)
  }

  const filters = (Array.isArray(table.ui?.list?.filters) ? table.ui.list.filters : []).flatMap((name): RecordFilter[] => {
    const field = typeof name === 'string' ? byName.get(name) : undefined
    if (!field) return []
    const configured = Array.isArray(field.ui?.options)
      ? field.ui.options.flatMap((option) => (option && ['string', 'number', 'boolean'].includes(typeof option.value)
        ? [{ value: wireValue(field, option.value), label: typeof option.label === 'string' && option.label.trim() !== '' ? option.label.trim() : String(option.value) }]
        : []))
      : []
    const options = configured.length > 0 ? configured : field.type === 'boolean' ? [{ value: '1', label: 'Yes' }, { value: '0', label: 'No' }] : []
    return options.length > 0 ? [{ name: field.name, label: label(field), options }] : []
  })
  const rawPageSize = table.ui?.list?.page_size
  const pageSize = typeof rawPageSize === 'number' && Number.isInteger(rawPageSize) && rawPageSize >= 1 && rawPageSize <= 100 ? rawPageSize : recordPageSizeDefault

  return {
    title: table.ui?.label?.trim() || table.table,
    primaryKey: primary?.name ?? null,
    writes: table.writes ?? { create: true, update: true, delete: true },
    filters,
    pageSize,
    columns: columnFields.map((field, index) => {
      const widget = field.ui?.widget
      const chip = typeof widget === 'string' && widget !== '' ? ['chip', 'badge', 'status'].includes(widget) : field.name === 'status'
      const tones: Record<string, RecordTone> = {}
      if (field.ui?.tones && typeof field.ui.tones === 'object') {
        for (const [value, tone] of Object.entries(field.ui.tones)) if (recordTones.includes(tone)) tones[value] = tone as RecordTone
      }
      return { name: field.name, label: label(field), sortable: field.sortable, chip, avatar: widget === 'avatar' && index === 0, tones }
    }),
    sort: sortField ? { name: sortField.name, order: rawSort.startsWith('-') ? 'desc' : 'asc' } : null,
    fields: orderByGroups(visible.map(formField), table.ui?.groups),
    groups: groupSettings(table.ui?.groups),
  }
}

function groupSettings(groups: unknown): Record<string, RecordFormGroup> {
  const settings: Record<string, RecordFormGroup> = {}
  if (!Array.isArray(groups)) return settings
  for (const group of groups as { label?: unknown; description?: unknown; layout?: unknown }[]) {
    const title = typeof group?.label === 'string' ? group.label.trim() : ''
    if (title === '' || title in settings) continue
    settings[title] = {
      description: typeof group.description === 'string' && group.description.trim() !== '' ? group.description.trim() : null,
      layout: group.layout === 'horizontal' ? 'horizontal' : 'vertical',
    }
  }
  return settings
}

/**
 * Applies the table's `ui.groups` (an ordered list of `{label, fields}`): ungrouped fields come
 * first in map order, then each group's fields in the group's order. A field listed twice stays in
 * its first group; names that are not form fields are ignored.
 */
function orderByGroups(fields: RecordFormField[], groups: unknown): RecordFormField[] {
  if (!Array.isArray(groups)) return fields
  const byName = new Map(fields.map((field) => [field.name, field]))
  const placed = new Set<string>()
  const grouped: RecordFormField[] = []
  for (const group of groups as { label?: unknown; fields?: unknown }[]) {
    const title = typeof group?.label === 'string' ? group.label.trim() : ''
    if (title === '' || !Array.isArray(group.fields)) continue
    for (const name of group.fields) {
      const field = typeof name === 'string' ? byName.get(name) : undefined
      if (!field || placed.has(field.name)) continue
      placed.add(field.name)
      grouped.push({ ...field, group: title })
    }
  }
  return [...fields.filter((field) => !placed.has(field.name)), ...grouped]
}

// Pane serialises a date as `{date: 'YYYY-MM-DD HH:MM:SS.ffffff', timezone_type, timezone}`.
function dateInputValue(value: unknown): string {
  const raw = typeof value === 'object' && value !== null ? (value as { date?: unknown }).date : value
  const match = typeof raw === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(raw) : null
  return match ? match[0] : ''
}

/** The starting value of a form control for a field, from the row being edited (or none). */
export function recordFieldValue(field: RecordFormField, row: Record<string, unknown> | null): string | boolean {
  const value = row?.[field.name]
  if (field.input === 'checkbox') return value === true || value === 1 || value === '1'
  if (value === null || value === undefined) return ''
  if (field.input === 'date') return dateInputValue(value)
  // Pane already json_decodes a `json` value, so a string here is the JSON value itself: always encode it.
  if (field.input === 'json') return JSON.stringify(value, null, 2)
  return String(value)
}

/**
 * The request body Pane expects from the form values. A JSON field that does not parse is a
 * field error; a `json` field is sent as a JSON string and an `array` field as a native array.
 * When editing an `existing` record, an empty password is left out so it is not wiped.
 */
export function recordFormBody(
  fields: readonly RecordFormField[],
  values: Record<string, string | boolean>,
  existing = false,
): { body: Record<string, unknown>; errors: Record<string, string> } {
  const body: Record<string, unknown> = {}
  const errors: Record<string, string> = {}
  for (const field of fields) {
    if (field.readOnly) continue
    const value = values[field.name]
    if (existing && field.input === 'password' && value === '') continue
    if (field.input === 'checkbox') body[field.name] = value === true
    else if (value === '') body[field.name] = null
    else if (field.input === 'number') body[field.name] = Number(value)
    else if (field.input === 'json') {
      try {
        const parsed: unknown = JSON.parse(String(value))
        if (field.wire === 'array' && !Array.isArray(parsed)) errors[field.name] = 'Enter a JSON array.'
        else body[field.name] = field.wire === 'array' ? parsed : JSON.stringify(parsed)
      } catch { errors[field.name] = 'Enter valid JSON.' }
    } else body[field.name] = value
  }
  return { body, errors }
}

function textSetting(settings: readonly MapPublicSetting[], key: string): string | undefined {
  const value = settings.find((setting) => setting.key === key)?.value
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

// A logo is an image URL the browser will load, so only HTTPS or same-origin paths are used.
function logoSetting(settings: readonly MapPublicSetting[]): string | undefined {
  // An image setting stores `{path, url, mime, size}`; a text setting stores the URL itself.
  const raw = settings.find((setting) => setting.key === mapsBrandSettingKeys.logoUrl)?.value
  const stored = typeof raw === 'object' && raw !== null ? (raw as { url?: unknown }).url : raw
  const value = typeof stored === 'string' && stored.trim() !== '' ? stored.trim() : undefined
  if (!value) return undefined
  if (value.startsWith('/') && !value.startsWith('//')) return value
  return value.startsWith('https://') ? value : undefined
}

function byPosition(left: MapMenuItem, right: MapMenuItem): number {
  return left.position - right.position || left.key.localeCompare(right.key)
}

/**
 * Turns the install's maps into the app shell: the menu (sorted, one level of
 * nesting), the switchable functions that are on, and the branding settings.
 * Menu items whose function is off, unknown to the app, or whose table the
 * caller can't see are left out, together with their children.
 */
export function buildMapsShell(maps: MapsAttributes, options: MapsShellOptions): MapsShell {
  const enabledFunctions = new Set<MapFunctionKey>(
    maps.functions
      .filter((item) => item.enabled && (mapFunctionKeys as readonly string[]).includes(item.key))
      .map((item) => item.key),
  )
  const visibleTables = new Set(maps.tables.map((table) => `${table.source}/${table.table}`))

  const pathFor = (item: MapMenuItem): string | null => {
    const { target } = item
    if (target.type === 'function') {
      return enabledFunctions.has(target.function) ? options.functionPaths[target.function] ?? null : null
    }
    if (target.type === 'table') {
      return enabledFunctions.has('records') && visibleTables.has(`${target.source}/${target.table}`)
        ? mapsRecordPath(target.source, target.table)
        : null
    }
    return null
  }

  const entry = (item: MapMenuItem, path: string): MapsShellMenuItem => ({
    key: item.key,
    label: item.label,
    icon: item.icon,
    path,
    children: [],
  })

  const sorted = [...maps.menu].sort(byPosition)
  const menu: MapsShellMenuItem[] = []
  const topLevel = new Map<string, MapsShellMenuItem>()

  for (const item of sorted) {
    if (item.parent !== null) continue
    const path = pathFor(item)
    if (path === null) continue
    const shellItem = entry(item, path)
    menu.push(shellItem)
    topLevel.set(item.key, shellItem)
  }

  for (const item of sorted) {
    if (item.parent === null) continue
    const parent = topLevel.get(item.parent)
    const path = pathFor(item)
    if (!parent || path === null) continue
    parent.children.push(entry(item, path))
  }

  const brand: MapsShellBrand = {}
  const name = textSetting(maps.settings, mapsBrandSettingKeys.name)
  const tagline = textSetting(maps.settings, mapsBrandSettingKeys.tagline)
  const logoUrl = logoSetting(maps.settings)
  if (name) brand.name = name
  if (tagline) brand.tagline = tagline
  if (logoUrl) brand.logoUrl = logoUrl

  return { menu, enabledFunctions, brand, tables: maps.tables }
}
