function pathSegments(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.includes('?') || path.includes('#')) {
    return null
  }

  if (path === '/') return []
  return path.slice(1).split('/')
}

export function validateRoutePattern(pattern) {
  const segments = pathSegments(pattern)

  if (!segments || segments.some((segment) => segment === '')) {
    throw new Error(`Invalid product route pattern: ${pattern}.`)
  }

  const parameters = new Set()
  for (const segment of segments) {
    if (!segment.startsWith(':')) continue
    const name = segment.slice(1)
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name) || parameters.has(name)) {
      throw new Error(`Invalid product route parameter in ${pattern}.`)
    }
    parameters.add(name)
  }

  return pattern
}

export function matchRoutePattern(pattern, pathname) {
  validateRoutePattern(pattern)
  const patternSegments = pathSegments(pattern)
  const encodedSegments = pathSegments(pathname)

  if (!encodedSegments || patternSegments.length !== encodedSegments.length) return null

  const params = {}
  for (let index = 0; index < patternSegments.length; index += 1) {
    const patternSegment = patternSegments[index]
    let value
    try {
      value = decodeURIComponent(encodedSegments[index])
    } catch {
      return null
    }

    if (patternSegment.startsWith(':')) {
      params[patternSegment.slice(1)] = value
    } else if (patternSegment !== value) {
      return null
    }
  }

  return params
}

// A route tagged with a maps function only exists while the install has that
// function switched on; without the maps (enabledFunctions missing) it stays hidden.
export function resolveProductRoute(routes, pathname, role, enabledFunctions) {
  for (const route of routes) {
    const params = matchRoutePattern(route.path, pathname)
    if (params === null) continue

    if (route.function && !enabledFunctions?.has(route.function)) {
      return { status: 'not_found' }
    }

    if (route.roles && !route.roles.includes(role)) {
      return { status: 'forbidden', route, params }
    }

    return { status: 'matched', route, params }
  }

  return { status: 'not_found' }
}

// The page each function opens from a maps menu item: its tagged route, when that
// route has no parameters (the records route is reached through table items instead).
export function functionPathsFromRoutes(routes) {
  const paths = {}
  for (const route of routes) {
    if (route.function && !route.path.includes('/:')) {
      paths[route.function] = route.path
    }
  }
  return paths
}

export function createProductServices(factory, platform) {
  return factory(platform)
}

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
