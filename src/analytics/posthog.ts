import type { CaptureResult, PostHog, Properties } from 'posthog-js'
import { describeRoute } from './pages'

export type AnalyticsConfig = { key: string; apiHost: string }

type AnalyticsEnv = { VITE_POSTHOG_KEY?: string; VITE_POSTHOG_API_HOST?: string }
type QueuedEvent = [event: string, properties: Properties, timestamp: Date]

const SDK_LOAD_DELAY_MS = 2_000
const DEBUG_PARAM = '__posthog_debug'
const STORAGE_PROBE = 'kamino_blog_storage_probe'
const URL_VALUE = /^https?:\/\//i
const BASE = import.meta.env.BASE_URL
const NOT_FOUND_PATH = `${BASE}not-found`
const ENTRY_PROPERTY = /^\$(?:initial|session_entry)_(.+)$/
// Entry properties the SDK derives from the landing URL and referrer; the rest
// (`utm_*`, click IDs, search keywords) come from query strings.
const SAFE_ENTRY_PROPERTIES = new Set(['current_url', 'url', 'host', 'pathname', 'referrer', 'referring_domain', 'search_engine'])

let client: PostHog | undefined
let loadingQueue: QueuedEvent[] | undefined

export function readAnalyticsConfig(env: AnalyticsEnv): AnalyticsConfig | undefined {
  const key = env.VITE_POSTHOG_KEY?.trim()
  const apiHost = env.VITE_POSTHOG_API_HOST?.trim()
  return key && apiHost ? { key, apiHost } : undefined
}

export function startAnalytics(config = readAnalyticsConfig(import.meta.env)): void {
  if (!config || loadingQueue || client) return
  const debugging = new URLSearchParams(window.location.search).get(DEBUG_PARAM) === 'true'
  if (navigator.webdriver && !debugging) return
  loadingQueue = []
  whenIdle(() => {
    loadPostHog(config, debugging).catch((error: unknown) => {
      loadingQueue = undefined
      console.warn('[analytics] PostHog failed to load', error)
    })
  })
}

export function capture(event: string, properties?: Properties): void {
  if (client) client.capture(event, properties)
  else loadingQueue?.push([event, { ...currentPageProperties(), ...properties }, new Date()])
}

function currentPageProperties(): Properties {
  return { $current_url: window.location.origin + window.location.pathname, $pathname: window.location.pathname }
}

export function redactEvent(event: CaptureResult | null): CaptureResult | null {
  if (!event || event.event === '$set') return null
  delete event.$set
  delete event.$set_once
  for (const [name, value] of Object.entries(event.properties)) {
    const entry = ENTRY_PROPERTY.exec(name)?.[1]
    if (name === 'ph_keyword' || (entry && !SAFE_ENTRY_PROPERTIES.has(entry))) delete event.properties[name]
    else if (typeof value !== 'string') continue
    else if (URL_VALUE.test(value)) event.properties[name] = blogPathOrOrigin(value)
    else if (name.endsWith('pathname')) event.properties[name] = knownBlogPathOrNotFound(value)
  }
  return event
}

function blogPathOrOrigin(value: string): string {
  const url = parseUrl(value)
  if (!url) return ''
  return url.host === window.location.host && isBlogPath(url.pathname) ? url.origin + knownBlogPathOrNotFound(url.pathname) : url.origin
}

function knownBlogPathOrNotFound(pathname: string): string {
  return isBlogPath(pathname) && describeRoute(pathname.slice(BASE.length - 1)).page_type !== 'not_found' ? pathname : NOT_FOUND_PATH
}

/** `URL.parse` without Safari 18's requirement. */
export function parseUrl(value: string, base?: string): URL | undefined {
  try {
    return new URL(value, base)
  } catch {
    return undefined
  }
}

function isBlogPath(pathname: string): boolean {
  return `${pathname}/`.startsWith(BASE)
}

function canUseLocalStorage(): boolean {
  try {
    window.localStorage.setItem(STORAGE_PROBE, STORAGE_PROBE)
    window.localStorage.removeItem(STORAGE_PROBE)
    return true
  } catch {
    return false
  }
}

function whenIdle(run: () => void): void {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: SDK_LOAD_DELAY_MS })
  else window.setTimeout(run, SDK_LOAD_DELAY_MS)
}

async function loadPostHog(config: AnalyticsConfig, debugging: boolean): Promise<void> {
  const { default: posthog } = await import('posthog-js/no-external')
  client = posthog.init(config.key, {
    api_host: config.apiHost,
    persistence: canUseLocalStorage() ? 'localStorage' : 'memory',
    persistence_name: 'kamino_blog',
    defaults: '2026-08-30',
    person_profiles: 'identified_only',
    autocapture: false,
    capture_pageview: false,
    // posthog-js sends $pageleave on unload even with manual pageviews, carrying the last page's duration and scroll depth.
    capture_pageleave: true,
    capture_heatmaps: false,
    disable_session_recording: true,
    disable_surveys: true,
    advanced_disable_flags: true,
    save_campaign_params: false,
    opt_out_useragent_filter: debugging,
    before_send: redactEvent,
  })
  for (const [event, properties, timestamp] of loadingQueue?.splice(0) ?? []) client.capture(event, properties, { timestamp })
}
