p='src/product/runtime.mjs'; s=open(p).read()
s+='''
// The fixed navigation entries to show: roles and enabled functions respected, and none
// whose page the maps menu already links to (no duplicate Records entry).
export function visibleNavigation(navigation, { hasRole, enabledFunctions, menu }) {
  const menuPaths = new Set()
  for (const item of menu ?? []) {
    menuPaths.add(item.path)
    for (const child of item.children ?? []) menuPaths.add(child.path)
  }
  return navigation.filter((item) => {
    if (item.roles && !hasRole(item.roles)) return false
    if (item.function && !enabledFunctions?.has(item.function)) return false
    return !(item.function && menuPaths.has(item.path))
  })
}
'''
open(p,'w').write(s)
p='src/product/runtime.d.mts'; s=open(p).read()
s+='''export function visibleNavigation<Item extends { path: string; roles?: readonly string[]; function?: string }>(
  navigation: readonly Item[],
  options: {
    hasRole: (roles: readonly string[]) => boolean
    enabledFunctions?: ReadonlySet<string> | null
    menu?: readonly { path: string; children?: readonly { path: string }[] }[]
  },
): Item[]
'''
open(p,'w').write(s)
p='src/product/contract.ts'; s=open(p).read()
s=s.replace("  roles?: readonly UserRole[]\n}\n\n// A fixed entry","  roles?: readonly UserRole[]\n  // Shown only while the install has this maps function on, and not when the maps menu already links to the path.\n  function?: MapFunctionKey\n}\n\n// A fixed entry",1)
open(p,'w').write(s)
p='src/product/manifest.tsx'; s=open(p).read()
s=s.replace("  navigation: [\n","  navigation: [\n    { id: 'records', label: 'Records', path: '/records', function: 'records' },\n",1)
open(p,'w').write(s)
p='src/App.tsx'; s=open(p).read()
s=s.replace("import { functionPathsFromRoutes, resolveProductRoute }","import { functionPathsFromRoutes, resolveProductRoute, visibleNavigation }")
s=s.replace("""          {product.navigation
            .filter((item) => !item.roles || hasUserRole(session, item.roles))
            .map(""","""          {visibleNavigation(product.navigation, {
            hasRole: (roles) => hasUserRole(session, roles),
            enabledFunctions: maps.status === 'ready' ? maps.shell.enabledFunctions : null,
            menu: maps.status === 'ready' ? maps.shell.menu : [],
          })
            .map(""")
open(p,'w').write(s)
p='scripts/tables-index.test.mjs'; s=open(p).read()
s=s.replace("import { functionPathsFromRoutes, resolveProductRoute }","import { functionPathsFromRoutes, resolveProductRoute, visibleNavigation }")
s=s.replace("console.log('tables index ok')","""// Fixed Records entry (Latte#146): one entry with records on, none when off, none when the menu has it.
const nav = [{ id: 'records', path: '/records', function: 'records' }, { id: 'maps', path: '/maps', roles: ['admin'] }]
const as = (role) => (roles) => roles.includes(role)
const ids = (menu, fns, role = 'admin') => visibleNavigation(nav, { hasRole: as(role), enabledFunctions: fns, menu }).map((i) => i.id)
assert.deepEqual(ids([], on), ['records', 'maps'])
assert.deepEqual(ids([], new Set()), ['maps'])
assert.deepEqual(ids([], null), ['maps'])
assert.deepEqual(ids([{ path: '/records', children: [] }], on), ['maps'])
assert.deepEqual(ids([{ path: '/x', children: [{ path: '/records' }] }], on), ['maps'])
assert.deepEqual(ids([{ path: '/x', children: [] }], on, 'user'), ['records'])

console.log('tables index ok')""")
open(p,'w').write(s)
