const is_public_domain = require('./is_public_domain');

// A link's icon, the best its page or its site has, for navplace.com's /icon/ route
// (src/cloudflare/serve_icon.mjs) and the desktop app's app://favicon/: the icon links of the link's
// own page, `path` on that host, when it is not the home page; then the site's own: the home page's
// icon links, an apple-touch-icon first, /apple-touch-icon.png, /favicon.ico; and last Google's.
// {bytes, type, source}, or null when none has one; `source` says where it came from: 'library',
// 'page', 'site' or 'google', the last resort.
// `fetch_fn` is fetch, a fake in the tests. `library`, when given, is asked first: navplace's own
// icons (lib/icons/), (domain) => {bytes, type} or null.
// The link's own page is read on its host alone: a page that sends elsewhere (a sign-in) is not its
// own, nor one that sends to the home page, which is the site's step; its address is asked apart
// from the rest. Only the icons the page links count for it: /apple-touch-icon.png and /favicon.ico
// are the site's.
// A source that cannot be read (a broken link, a broken data: icon, an error, no answer) does not
// count: the next one is asked.
// A host that is not public (lib/is_public_domain.js) is asked itself and no one else: the link's
// page, its home page, /apple-touch-icon.png and /favicon.ico over https, every address on that very host and port.
// The library, Google's service and any other host are never told its name. That is for the
// desktop app; the Worker looks nothing up for such a host. What is no host at all is null at once.
// A lookup has its limits, whatever the site answers: MAX_LINKS icon links of a page are tried,
// the best first; an address is asked once; a redirect is followed by hand, MAX_REDIRECTS times,
// and for a public host only to https on a public host with no port; a body is read up to its cap
// and dropped there; a fetch has TIMEOUT_MS, and after LOOKUP_TIMEOUT_MS (`lookup_timeout_ms`,
// less in the tests) the answer is null, whichever step it is on.
const LOOKUP_TIMEOUT_MS = 8000;
const MAX_BYTES = 200*1024;
const MAX_LINKS = 4;
const MAX_PAGE_BYTES = 512*1024;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 4000;

async function icon_find(domain, fetch_fn, library = null, {path = '/', lookup_timeout_ms = LOOKUP_TIMEOUT_MS} = {})
{
    const is_public = is_public_domain(domain);
    const only_host = is_public ? null : host_from_domain(domain);
    if (!is_public && !only_host) {
        return null;
    }
    let timer = null;

    // What one lookup keeps: the moment it ends, the addresses it has asked and, for a host that
    // is not public, that host: the only one it may ask
    const lookup = {fetch_fn, deadline: Date.now() + lookup_timeout_ms, hrefs: new Set(), only_host};
    const timeout = new Promise(function (resolve) {
        timer = setTimeout(resolve, lookup_timeout_ms, null);
    });
    try {
        return await Promise.race([sources_ask(domain, path, lookup, library), timeout]);
    }
    finally {
        clearTimeout(timer);
    }
}

// The library and Google's service are for a public host: one that is not is named to itself alone
async function sources_ask(domain, path, lookup, library)
{
    const own = lookup.only_host ? null : await library?.(domain);
    if (own) {
        return {bytes: own.bytes, type: own.type, source: 'library'};
    }
    const page = await own_page_icon_find(domain, path, lookup);
    if (page) {
        return {bytes: page.bytes, type: page.type, source: 'page'};
    }
    const site = await home_icon_find(domain, lookup)
        ?? await image_fetch(`https://${domain}/apple-touch-icon.png`, lookup)
        ?? await image_fetch(`https://${domain}/favicon.ico`, lookup);
    if (site) {
        return {bytes: site.bytes, type: site.type, source: 'site'};
    }
    if (lookup.only_host) {
        return null;
    }
    const google = await image_fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`, lookup);
    return google ? {bytes: google.bytes, type: google.type, source: 'google'} : null;
}

// The best icon the link's own page links itself. The page alone is asked on its host, and its
// addresses are its own: one that sends to the home page leaves that page to home_icon_find
async function own_page_icon_find(domain, path, lookup)
{
    const href = page_href_from_path(domain, path);
    if (!href) {
        return null;
    }
    const page = await response_fetch_ok(href, {...lookup, hrefs: new Set(), only_host: new URL(href).host});
    if (page && (new URL(page.href).pathname === '/')) {
        await response_drop(page.response);
        return null;
    }
    const links = await icon_links_read(page);
    return links ? links_icon_find(links, page.href, lookup) : null;
}

// The best <link rel="…icon…"> of the home page, a data: one too. An
// apple-touch-icon, linked or at its usual /apple-touch-icon.png, comes before
// the rest: a square with its own background, it reads on a light and a dark tile
async function home_icon_find(domain, lookup)
{
    const page = await response_fetch_ok(`https://${domain}/`, lookup);
    const links = await icon_links_read(page);
    if (!links) {
        return null;
    }
    if (!links.some(is_apple_link)) {
        links.unshift({rel: 'apple-touch-icon', href: '/apple-touch-icon.png'});
    }
    return links_icon_find(links, page.href, lookup);
}

// https://<domain><path>, the link's own page; null for the home page, a path that is not one
// (it starts with no slash) and anything broken. A ? or a # in it is a part of the path
function page_href_from_path(domain, path)
{
    if (!String(path ?? '').startsWith('/')) {
        return null;
    }
    try {
        const url = new URL(`https://${domain}/`);
        url.pathname = path;
        return (url.pathname === '/') ? null : url.href;
    }
    catch {
        return null;
    }
}

// The <link rel="…icon…"> of a page response_fetch_ok gave, the best first; null when there is
// no page, it is not HTML or it cannot be read
async function icon_links_read(page)
{
    if (!page) {
        return null;
    }
    if (!String(page.response.headers.get('Content-Type')).includes('html')) {
        await response_drop(page.response);
        return null;
    }
    const bytes = await response_read_bytes(page.response, MAX_PAGE_BYTES);
    if (!bytes) {
        return null;
    }
    const html = new TextDecoder().decode(bytes.subarray(0, MAX_PAGE_BYTES));
    const links = [];
    for (const link_match of html.matchAll(/<link\b[^>]*>/gi)) {
        const tag = link_match[0];
        const link = {rel: attr_from_tag(tag, 'rel'), href: attr_from_tag(tag, 'href'), type: attr_from_tag(tag, 'type'), sizes: attr_from_tag(tag, 'sizes')};
        if (is_icon_rel(link.rel) && link.href) {
            links.push(link);
        }
    }
    links.sort((a, b) => icon_link_rank(b) - icon_link_rank(a));
    // A page may list thousands: the best few are tried
    links.splice(MAX_LINKS);
    return links;
}

// The icon of the first link that gives one, a data: one too; `base` is the address the page came
// from, a redirect followed, which a relative link is read against
async function links_icon_find(links, base, lookup)
{
    for (const link of links) {
        let icon = null;
        if (link.href.startsWith('data:')) {
            icon = icon_from_data_url(link.href);
        }
        else {
            icon = await image_fetch(html_unescape(link.href), lookup, base);
        }
        if (icon) {
            return icon;
        }
    }
    return null;
}

// An apple-touch-icon first, then an SVG, then the largest
function icon_link_rank(link)
{
    if (is_apple_link(link)) {
        return 2000;
    }
    if (/svg/i.test(link.type ?? '') || /\.svg(\?|$)|^data:image\/svg/i.test(link.href)) {
        return 1000;
    }
    return Math.max(0, ...String(link.sizes ?? '').split(/\s+/).map(v => parseInt(v, 10) || 0)) || 32;
}

function attr_from_tag(tag, name)
{
    const attr_match = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
    return attr_match ? (attr_match[2] ?? attr_match[3] ?? attr_match[4]) : null;
}

function html_unescape(text)
{
    return text.replaceAll('&amp;', '&');
}

function icon_from_data_url(href)
{
    const data_url_match = html_unescape(href).match(/^data:(image\/[\w.+-]+)?(;base64)?,(.*)$/is);
    if (!data_url_match) {
        return null;
    }
    const type = data_url_match[1] || 'image/png';
    // Broken base64 and a bare % (width='100%') throw: such an icon does not count
    try {
        const bytes = data_url_match[2]
            ? Uint8Array.from(atob(data_url_match[3]), v => v.charCodeAt(0))
            : new TextEncoder().encode(decodeURIComponent(data_url_match[3]));
        return (bytes.length && (bytes.length <= MAX_BYTES)) ? {bytes, type} : null;
    }
    catch {
        return null;
    }
}

// A picture, not a page, under MAX_BYTES; null for anything else. `base` is given with a page's
// link: the address it is read against
async function image_fetch(href, lookup, base = undefined)
{
    const image = await response_fetch_ok(href, lookup, base);
    if (!image) {
        return null;
    }
    const type = String(image.response.headers.get('Content-Type') ?? '').split(';')[0].trim();
    if (!type.startsWith('image/')) {
        await response_drop(image.response);
        return null;
    }
    const bytes = await response_read_bytes(image.response, MAX_BYTES);
    return (bytes?.length && (bytes.length <= MAX_BYTES)) ? {bytes, type} : null;
}

// {response, href}: the answer of `href` and the address it came from, its redirects followed by
// hand. Every address on the way is checked (href_resolve) and asked once in a lookup.
// null for anything else: an address not to ask, a redirect too many, an error, no answer in time
async function response_fetch_ok(href, lookup, base = undefined)
{
    let location = href;
    try {
        // The address itself, then MAX_REDIRECTS more
        for (let i = 0; i <= MAX_REDIRECTS; ++i) {
            const next = href_resolve(location, base, lookup);
            const ms = Math.min(TIMEOUT_MS, lookup.deadline - Date.now());
            if (!next || lookup.hrefs.has(next) || (ms <= 0)) {
                return null;
            }
            lookup.hrefs.add(next);
            // Called as a plain function, never as the lookup's method: the fetch of a Cloudflare
            // Worker throws when its `this` is another object, and every site was then a miss
            const fetch_fn = lookup.fetch_fn;
            const response = await fetch_fn(next, {redirect: 'manual', signal: AbortSignal.timeout(ms), headers: {'User-Agent': 'navplace-icon/1 (+https://navplace.com)'}});
            if (response.ok) {
                return {response, href: next};
            }
            await response_drop(response);
            location = ((response.status >= 300) && (response.status < 400)) ? response.headers.get('Location') : null;
            if (!location) {
                return null;
            }
            base = next;
        }
        return null;
    }
    catch {
        return null;
    }
}

// The body's bytes, read piece by piece and dropped once more than `max_bytes` have come: what
// comes back is then longer than `max_bytes`, by a piece at most. null when it cannot be read
async function response_read_bytes(response, max_bytes)
{
    const pieces = [];
    try {
        const reader = response.body.getReader();
        let size = 0;
        for (let piece = await reader.read(); !piece.done; piece = await reader.read()) {
            pieces.push(piece.value);
            size += piece.value.length;
            if (size > max_bytes) {
                await reader.cancel();
                break;
            }
        }
        return new Uint8Array(await new Blob(pieces).arrayBuffer());
    }
    catch {
        return null;
    }
}

// A body no one reads is let go, and its connection with it
async function response_drop(response)
{
    try {
        await response.body?.cancel();
    }
    catch {
    }
}

// `href`, against `base` when it is relative, as an address the lookup may ask: https, no name
// and password, and on a public host with no port (lib/is_public_domain.js) or, in the lookup of
// a host that is not public, on that very host and port. null for any other, a broken one too
function href_resolve(href, base, lookup)
{
    let url;
    try {
        url = new URL(href, base);
    }
    catch {
        return null;
    }
    url.hash = '';
    const is_host_allowed = lookup.only_host ? (url.host === lookup.only_host) : (!url.port && is_public_domain(url.hostname));
    const is_allowed = (url.protocol === 'https:') && !url.username && !url.password && is_host_allowed;
    return is_allowed ? url.href : null;
}

// The host of `domain`, its port too, as a URL writes it (192.168.1.1, localhost:3000); null when
// `domain` is not a host and nothing more: empty, a space, a slash, a name before an @
function host_from_domain(domain)
{
    // Labels between dots, or an address in brackets; then a port, if any
    if (!/^(\[[0-9a-f:.]+\]|[a-z0-9_-]+(\.[a-z0-9_-]+)*\.?)(:\d+)?$/i.test(String(domain ?? ''))) {
        return null;
    }
    try {
        return new URL(`https://${domain}/`).host;
    }
    catch {
        return null;
    }
}

// icon, shortcut icon, alternate icon, apple-touch-icon; never Safari's one-colour mask-icon or fluid-icon
function is_icon_rel(rel)
{
    return String(rel ?? '').toLowerCase().split(/\s+/).some(v => (v === 'icon') || v.startsWith('apple-touch-icon'));
}

function is_apple_link(link)
{
    return /apple-touch-icon/i.test(link.rel);
}

module.exports = icon_find;
