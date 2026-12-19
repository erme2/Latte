import { useSyncExternalStore } from 'react'
import type { AnchorHTMLAttributes, MouseEvent } from 'react'

// Client-side navigation without a router library: real URL paths, the History API,
// and one store that App reads so the shell, the maps and the session stay mounted.

const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('popstate', listener)
  }
}

function currentPath() {
  return window.location.pathname
}

// The current URL path; re-renders the caller after every in-app navigation and Back/Forward.
export function useLocationPath(): string {
  return useSyncExternalStore(subscribe, currentPath)
}

// Moves to an in-app path. Search and hash stay part of the target when given.
export function navigate(to: string) {
  const current = window.location.pathname + window.location.search + window.location.hash
  if (to !== current) window.history.pushState(null, '', to)
  notify()
}

// Only a plain left click on a same-tab, same-origin link is handled here. Everything else
// (modifier keys, middle click, target="_blank", download, other origins) keeps the browser's behavior.
function isPlainInternalClick(event: MouseEvent<HTMLAnchorElement>, anchor: HTMLAnchorElement) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey &&
    (!anchor.target || anchor.target === '_self') &&
    !anchor.hasAttribute('download') &&
    anchor.origin === window.location.origin
  )
}

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      {...rest}
      href={href}
      onClick={(event) => {
        onClick?.(event)
        const anchor = event.currentTarget
        // A same-page "#main-content" style link is left to the browser.
        if (href.startsWith('#') || !isPlainInternalClick(event, anchor)) return
        event.preventDefault()
        navigate(anchor.pathname + anchor.search + anchor.hash)
      }}
    />
  )
}
