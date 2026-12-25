// navplace.com/icon/<domain>?path=<path>: a link's icon, its page's or its
// site's (lib/icon_find.js), for navplace's own pages, kept a day in
// Cloudflare's cache and in the browser. Another site gets 403, and its browser refuses the picture too
// (Cross-Origin-Resource-Policy): the route is not a free icon service. A
// request can fake its headers; this keeps honest pages out.

import icon_find from '../../lib/icon_find.js';
import icon_library_file from '../../lib/icon_library_file.js';
import is_icon_accepted from '../../lib/is_icon_accepted.js';
import is_public_domain from '../../lib/is_public_domain.js';

const DAY = 86400;
// A new value drops every icon kept at the edge: what it keeps under the old one is never asked again
const CACHE_VERSION = 8;
// Where an icon came from, the `source` of lib/icon_find.js, or that it is the stand-in tile: kept at
// the edge with the answer, so `own` is decided on a kept one as on a fresh one
const SOURCE_HEADER = 'X-Icon-Source';
const TILE_SOURCE = 'tile';
// What `own` gets where there is no icon to give, 1 by 1: a 404 would be an error in the console for
// each of a page's links with no icon. A design tells it by its naturalWidth
const EMPTY_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';

// What any icon answer carries: same-origin only, and an SVG opened as a page runs nothing
const ICON_HEADERS = {
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'X-Content-Type-Options': 'nosniff',
};

// `cache` is caches.default in the Worker; `fetch_fn` is fetch, a fake in the tests
// GET /icon/<domain>?path=<path>&own=<own> (header:sec-fetch-site, header:referer)
// `own` asks for an icon or, when there is none to give, an empty picture, 1 by 1, never the letter
// tile: `own=site` for any icon found, `own=page` only for one that tells this link from the others
// (lib/is_icon_accepted.js); any other value is no `own`
async function serve_icon(request, {cache = null, fetch_fn = fetch, assets = null} = {})
{
    const url = new URL(request.url);
    if (!is_own_page(request, url.origin)) {
        return new Response('Icons are for navplace pages only', {status: 403, headers: ICON_HEADERS});
    }

    const domain = domain_from_pathname(url.pathname);
    // The link's page on that host (lib/parse.js); none for a link to the home page
    const path = url.searchParams.get('path') ?? '/';
    const response = await icon_response_find(domain, path, {origin: url.origin, cache, fetch_fn, assets});

    // Decided on the answer the cache keeps, so `own` takes no key of its own there
    const own = url.searchParams.get('own');
    const response_source = response.headers.get(SOURCE_HEADER);
    const source = (response_source === TILE_SOURCE) ? null : response_source;
    return is_icon_accepted({own, source, path}) ? response : make_empty_response();
}

// The link's icon or, when there is none, the tile, each saying its source; from the cache when it is kept there
async function icon_response_find(domain, path, {origin, cache, fetch_fn, assets})
{
    if (!is_public_domain(domain)) {
        // localhost, an address, a port, a private name, a broken path: nothing to look up.
        // icon_find would ask such a host itself: that is for the desktop app, never from here
        return make_icon_response(render_tile_svg(domain), 'image/svg+xml', TILE_SOURCE);
    }

    // A page is kept apart from its site, which keeps the key it had
    const key_params = new URLSearchParams((path === '/') ? {v: CACHE_VERSION} : {path, v: CACHE_VERSION});
    const key = new Request(`${origin}/icon/${domain}?${key_params}`);
    const kept = cache ? await cache.match(key) : null;
    if (kept) {
        return kept;
    }

    let icon = null;
    try {
        icon = await icon_find(domain, fetch_fn, assets ? library_from_assets(assets, origin) : null, {path});
    }
    catch {
        // An error no one foresaw is a miss as well: a tile, never a 500
    }
    // A found icon and a miss alike are looked up again after a day: a site's new icon shows the next day
    const response = icon
        ? make_icon_response(icon.bytes, icon.type, icon.source)
        : make_icon_response(render_tile_svg(domain), 'image/svg+xml', TILE_SOURCE);
    if (cache) {
        await cache.put(key, response.clone());
    }
    return response;
}

// The page asking is navplace's own: the browser says so in Sec-Fetch-Site, or
// in Referer when it is too old for that header
function is_own_page(request, origin)
{
    const site = request.headers.get('Sec-Fetch-Site');
    if (site) {
        return site === 'same-origin';
    }
    try {
        return new URL(request.headers.get('Referer')).origin === origin;
    }
    catch {
        return false;
    }
}

// The <domain> of /icon/<domain>, in lower case; nothing when its escapes are broken (%E0%A4%A)
function domain_from_pathname(pathname)
{
    try {
        return decodeURIComponent(pathname.slice('/icon/'.length)).toLowerCase();
    }
    catch {
        return '';
    }
}

function make_icon_response(body, type, source)
{
    return new Response(body, {
        headers: {
            ...ICON_HEADERS,
            'Content-Type': type,
            'Cache-Control': `public, max-age=${DAY}`,
            [SOURCE_HEADER]: source,
        },
    });
}

// No icon of the kind `own` asks for. The browser keeps it a day, like an icon
function make_empty_response()
{
    return new Response(EMPTY_SVG, {headers: {...ICON_HEADERS, 'Content-Type': 'image/svg+xml', 'Cache-Control': `public, max-age=${DAY}`}});
}

// navplace's own stand-in: the domain's first letter on its green
function render_tile_svg(domain)
{
    const name = domain.replace(/^www\./, '');
    const letter = (name.match(/[a-z0-9]/i)?.[0] ?? '?').toUpperCase();
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#286445"/><text x="32" y="43" font-family="system-ui, sans-serif" font-size="32" font-weight="600" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
}

// navplace's own icons, from the site's files (lib/icons/, its index read once per request)
function library_from_assets(assets, origin)
{
    return async function (domain) {
        const index_response = await assets.fetch(new Request(`${origin}/lib/icons/index.json`));
        if (!index_response.ok) {
            return null;
        }
        const file = icon_library_file(domain, await index_response.json());
        if (!file) {
            return null;
        }
        const response = await assets.fetch(new Request(`${origin}/lib/icons/${file}`));
        if (!response.ok) {
            return null;
        }
        return {bytes: new Uint8Array(await response.arrayBuffer()), type: file.endsWith('.svg') ? 'image/svg+xml' : 'image/png'};
    };
}

export default serve_icon;
