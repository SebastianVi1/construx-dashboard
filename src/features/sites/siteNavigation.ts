/** Every Site section, in tab order. */
export const siteTabs = ['overview', 'details', 'list', 'gantt', 'insumos', 'conceptos', 'plans', 'reports'] as const
export type SiteTab = typeof siteTabs[number]

export function siteTab(params: URLSearchParams): SiteTab {
  return siteTabs.find((tab) => tab === params.get('tab')) ?? 'overview'
}

export function siteTabSearch(params: URLSearchParams, tab: SiteTab): URLSearchParams {
  const next = new URLSearchParams(params)
  next.set('tab', tab)
  return next
}

export function siteSectionUrl(siteId: string, tab: SiteTab, anchor?: string): string {
  return `/sites/${encodeURIComponent(siteId)}?tab=${tab}${anchor ? `#${encodeURIComponent(anchor)}` : ''}`
}
