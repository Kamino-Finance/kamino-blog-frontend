import { useEffect, type RefObject } from 'react'
import { useLocation } from 'react-router-dom'
import type { Properties } from 'posthog-js'
import { capture, parseUrl } from './posthog'
import { describeRoute } from './pages'

const TRACK_PARAM = /^track(.+)$/
const MIDDLE_BUTTON = 1
const READ_MILESTONES = [25, 50, 75, 100]
const KAMINO_HOST = /(^|\.)kamino\.com$/
const MILESTONE_UNLOCK_INPUTS = ['wheel', 'touchmove', 'keydown'] as const
const SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '])
const BLOG_SITE_HOST = /^(www\.)?kamino\.com$/
const BLOG_SITE_BASE = '/blog/'
const IP_HOST = /^[\d.]+$|:/
const URL_SCHEME = /^[a-z][a-z\d+.-]*:/i
const KAMINO_PUBLIC_HOSTS = new Set(['kamino.com', 'www.kamino.com', 'app.kamino.com', 'docs.kamino.com', 'manage.kamino.com'])
const AMBIGUOUS_SECOND_LEVELS = new Set(['ac', 'co', 'com', 'edu', 'gov', 'net', 'org'])
const KAMINO_PRODUCT_SECTIONS = new Set(['', 'borrow', 'build', 'docs', 'earn', 'lend', 'leverage', 'liquidity', 'multiply', 'portfolio', 'swap'])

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

export function useReadMilestones(article: RefObject<HTMLElement | null>, postSlug: string | undefined): void {
  useEffect(() => {
    if (!postSlug) return
    let reported = 0
    const landedOnHashTarget = window.location.hash !== ''
    let scrollIsReaders = landedOnHashTarget
    let frame = 0
    const check = () => {
      frame = 0
      const element = article.current
      if (!element || !isArticleUrl(postSlug)) return
      scrollIsReaders ||= window.scrollY === 0
      if (!scrollIsReaders) return
      const { top, height } = element.getBoundingClientRect()
      const seenPercent = ((window.innerHeight - top) / height) * 100
      for (const depth of READ_MILESTONES) {
        if (depth <= reported || seenPercent < depth) continue
        reported = depth
        capture('blog:article_progress', { post_slug: postSlug, depth })
      }
    }
    const schedule = () => {
      frame ||= requestAnimationFrame(check)
    }
    const readerTakesOver = (event: Event) => {
      if (event instanceof KeyboardEvent && (event.defaultPrevented || !SCROLL_KEYS.has(event.key))) return
      scrollIsReaders = true
      schedule()
    }
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    for (const input of MILESTONE_UNLOCK_INPUTS) window.addEventListener(input, readerTakesOver, { passive: true })
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      for (const input of MILESTONE_UNLOCK_INPUTS) window.removeEventListener(input, readerTakesOver)
      cancelAnimationFrame(frame)
    }
  }, [article, postSlug])
}

function isArticleUrl(postSlug: string): boolean {
  return window.location.pathname.replace(/\/$/, '').endsWith(`/${postSlug}`)
}

export function articleLinkTracking(href: string): Record<`data-${string}`, string> {
  const link = { 'data-track': 'article_link_click' }
  if (isPageRelative(href)) return { ...link, 'data-track-link-domain': 'blog' }
  const url = parseUrl(href, pageLocation().href)
  if (!url) return link
  if (url.protocol === 'mailto:') return { ...link, 'data-track-link-domain': 'email' }
  const blogRoute = blogRouteOf(href, url)
  if (blogRoute !== undefined) {
    const known = describeRoute(blogRoute).page_type !== 'not_found'
    return { ...link, 'data-track-link-domain': 'blog', 'data-track-link-path': known ? blogRoute || '/' : 'not-found' }
  }
  const hostname = url.hostname.replace(/\.$/, '')
  if (KAMINO_HOST.test(hostname)) {
    const section = url.pathname.split('/')[1] ?? ''
    const domain = KAMINO_PUBLIC_HOSTS.has(hostname) ? hostname : 'kamino.com'
    return KAMINO_PRODUCT_SECTIONS.has(section)
      ? { ...link, 'data-track-link-domain': domain, 'data-track-link-section': section }
      : { ...link, 'data-track-link-domain': domain }
  }
  const domain = registrableDomain(hostname)
  return domain ? { ...link, 'data-track-link-domain': domain } : link
}

function blogRouteOf(href: string, url: URL): string | undefined {
  if (isRootRelative(href)) return href.split(/[?#]/, 1)[0]
  const base = url.host === pageLocation().host ? import.meta.env.BASE_URL : BLOG_SITE_HOST.test(url.hostname) ? BLOG_SITE_BASE : undefined
  return base !== undefined && `${url.pathname}/`.startsWith(base) ? url.pathname.slice(base.length - 1) : undefined
}

function pageLocation(): { href: string; host: string } {
  return typeof window === 'undefined' ? new URL(import.meta.env.SITE_URL) : window.location
}

function isPageRelative(href: string): boolean {
  return !URL_SCHEME.test(href) && !href.startsWith('/')
}

function isRootRelative(href: string): boolean {
  return href.startsWith('/') && !href.startsWith('//')
}

function registrableDomain(hostname: string): string | undefined {
  const labels = hostname.split('.')
  if (IP_HOST.test(hostname) || labels.length < 2) return undefined
  const [secondLevel, topLevel] = labels.slice(-2)
  if (topLevel.length === 2 && AMBIGUOUS_SECOND_LEVELS.has(secondLevel)) return undefined
  return `${secondLevel}.${topLevel}`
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
