const pages = new Set(['chat', 'knowledge', 'evolution', 'changes']);

export function readRoute() {
  const [path, search] = window.location.hash.replace(/^#\/?/, '').split('?');
  return {
    page: pages.has(path) ? path : 'chat',
    params: Object.fromEntries(new URLSearchParams(search)),
  };
}

export function getRouteLink(page, params = {}) {
  const entries = Object.entries(params).filter(([, value]) => value != null && value !== '');
  return `#/${page}${entries.length ? `?${new URLSearchParams(entries)}` : ''}`;
}
