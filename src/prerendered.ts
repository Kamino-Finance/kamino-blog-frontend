/** Set on #root by the prerenderer to the URL path, base included, its markup was rendered for. */
export const PRERENDERED_ROUTE_ATTRIBUTE = 'data-prerendered-route'

export function routeKey(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/'
}

/** True when #root holds markup rendered for this URL path, so it can be hydrated. */
export function isPrerenderedFor(root: HTMLElement, pathname: string): boolean {
  return root.getAttribute(PRERENDERED_ROUTE_ATTRIBUTE) === routeKey(pathname)
}
