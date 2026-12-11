import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import type { Properties } from 'posthog-js'
import { capture } from './posthog'
import { describeRoute } from './pages'

const TRACK_PARAM = /^track(.+)$/
const MIDDLE_BUTTON = 1

let lastPathname: string | undefined

/** Query, hash and same-path navigations are not new pages; the guard also absorbs StrictMode's double effect. */
export function usePageViews(): void {
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname === lastPathname) return
    lastPathname = pathname
    capture('$pageview', describeRoute(pathname))
  }, [pathname])
}

export function describeClick(target: EventTarget | null): [event: string, properties: Properties] | undefined {
  const tracked = target instanceof Element ? target.closest<HTMLElement>('[data-track]') : null
  if (!tracked) return undefined
  return [`blog:${tracked.dataset.track}`, nearestTrackParams(tracked)]
}

function opensTrackedLink(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-track]')?.matches('a[href]') === true
}

function nearestTrackParams(tracked: HTMLElement): Properties {
  const properties: Properties = {}
  for (let element: HTMLElement | null = tracked; element; element = element.parentElement) {
    for (const [key, value] of Object.entries(element.dataset)) {
      const name = TRACK_PARAM.exec(key)?.[1]
      if (name) properties[name.replace(/(?!^)[A-Z]/g, '_$&').toLowerCase()] ??= value
    }
  }
  return properties
}

/**
 * Capture phase: runs before the router navigates, so the event keeps the page
 * it was clicked on. Middle-clicks open links in a new tab and fire only `auxclick`;
 * on buttons they do nothing.
 */
export function trackClicks(): void {
  const onClick = (event: MouseEvent) => {
    if (event.type === 'auxclick' && (event.button !== MIDDLE_BUTTON || !opensTrackedLink(event.target))) return
    const click = describeClick(event.target)
    if (click) capture(...click)
  }
  document.addEventListener('click', onClick, true)
  document.addEventListener('auxclick', onClick, true)
}
