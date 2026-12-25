import assert from 'assert';
import icon_find from '../../lib/icon_find.js';
import serve_icon from './serve_icon.mjs';

const PAGE_ROUTES = {'https://a.com/p': make_html_route('<link rel="icon" href="/p.gif">'), 'https://a.com/p.gif': make_png_route('image/gif')};
const SITE_ROUTES = {'https://a.com/favicon.ico': make_png_route('image/x-icon')};
const GOOGLE_ROUTES = {'https://www.google.com/s2/favicons?domain=a.com&sz=64': make_png_route()};
const LIBRARY = {'a.com': 'a.com.svg'};
// Every source an icon has, for the home page and for a page of a.com, and whether own=page
// (`is_own`) and own=site (`is_found`) give it; what they do not is an empty picture
const OWN_CASES = [
    {title: "the home page, navplace's own icon", path: null, library: LIBRARY, routes: SITE_ROUTES, type: 'image/svg+xml', is_own: true, is_found: true},
    {title: "the home page, the site's icon", path: null, library: {}, routes: SITE_ROUTES, type: 'image/x-icon', is_own: true, is_found: true},
    {title: "the home page given as /, the site's icon", path: '/', library: {}, routes: SITE_ROUTES, type: 'image/x-icon', is_own: true, is_found: true},
    {title: "the home page, Google's icon", path: null, library: {}, routes: GOOGLE_ROUTES, type: 'image/png', is_own: true, is_found: true},
    {title: 'the home page, no icon', path: null, library: {}, routes: {}, type: 'image/svg+xml', is_own: false, is_found: false},
    {title: "a page, navplace's own icon", path: '/p', library: LIBRARY, routes: PAGE_ROUTES, type: 'image/svg+xml', is_own: false, is_found: true},
    {title: 'a page, the icon it links', path: '/p', library: {}, routes: {...PAGE_ROUTES, ...SITE_ROUTES}, type: 'image/gif', is_own: true, is_found: true},
    {title: "a page, the site's icon", path: '/p', library: {}, routes: SITE_ROUTES, type: 'image/x-icon', is_own: false, is_found: true},
    {title: "a page, Google's icon", path: '/p', library: {}, routes: GOOGLE_ROUTES, type: 'image/png', is_own: false, is_found: true},
    {title: 'a page, no icon', path: '/p', library: {}, routes: {}, type: 'image/svg+xml', is_own: false, is_found: false},
];

describe('serve_icon', function () {
    it('answers 403 to another site', async function () {
        const response = await serve_icon(make_request('github.com', {'Sec-Fetch-Site': 'cross-site'}), {fetch_fn: fail_fetch});
        assert.equal(response.status, 403);
    });
    it('answers 403 to a request with no page behind it', async function () {
        const response = await serve_icon(make_request('github.com', {}), {fetch_fn: fail_fetch});
        assert.equal(response.status, 403);
    });
    it('takes a Referer from navplace.com when there is no Sec-Fetch-Site', async function () {
        const fetch_fn = make_fetch({'https://a.com/': make_html_route('<link rel="icon" href="/i.png">'), 'https://a.com/i.png': make_png_route()});
        const response = await serve_icon(make_request('a.com', {'Referer': 'https://navplace.com/docs.html'}), {fetch_fn});
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Content-Type'), 'image/png');
    });
    it('reads an inline data: icon', async function () {
        const svg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E";
        const fetch_fn = make_fetch({'https://a.com/': make_html_route(`<link rel="icon" href="${svg}">`)});
        const response = await serve_icon(make_request('a.com'), {fetch_fn});
        assert.equal(response.headers.get('Content-Type'), 'image/svg+xml');
        assert.equal(await response.text(), "<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    });
    it("skips Safari's mask-icon and fluid-icon for the real icon", async function () {
        const fetch_fn = make_fetch({
            'https://a.com/': make_html_route('<link rel="fluid-icon" href="/fluid.png"><link rel="mask-icon" href="/mask.svg"><link rel="alternate icon" type="image/png" href="/i.png">'),
            'https://a.com/mask.svg': make_png_route('image/svg+xml'),
            'https://a.com/fluid.png': make_png_route('image/jpeg'),
            'https://a.com/i.png': make_png_route(),
        });
        const response = await serve_icon(make_request('a.com'), {fetch_fn});
        assert.equal(response.headers.get('Content-Type'), 'image/png');
    });
    it('takes an apple-touch-icon first, the unlinked /apple-touch-icon.png too', async function () {
        const linked = make_fetch({'https://a.com/': make_html_route('<link rel="icon" href="/i.svg"><link rel="apple-touch-icon" href="/t.png">'), 'https://a.com/i.svg': make_png_route('image/svg+xml'), 'https://a.com/t.png': make_png_route()});
        assert.equal((await serve_icon(make_request('a.com'), {fetch_fn: linked})).headers.get('Content-Type'), 'image/png');
        const usual = make_fetch({'https://a.com/': make_html_route('<link rel="icon" href="/i.svg">'), 'https://a.com/i.svg': make_png_route('image/svg+xml'), 'https://a.com/apple-touch-icon.png': make_png_route()});
        assert.equal((await serve_icon(make_request('a.com'), {fetch_fn: usual})).headers.get('Content-Type'), 'image/png');
    });
    it('falls back to /favicon.ico, then Google', async function () {
        const ico = await serve_icon(make_request('a.com'), {fetch_fn: make_fetch({'https://a.com/favicon.ico': make_png_route('image/x-icon')})});
        assert.equal(ico.headers.get('Content-Type'), 'image/x-icon');
        const google = await serve_icon(make_request('a.com'), {fetch_fn: make_fetch({'https://www.google.com/s2/favicons?domain=a.com&sz=64': make_png_route()})});
        assert.equal(google.headers.get('Content-Type'), 'image/png');
    });
    it('draws its own tile when no one has an icon, and never serves a page as one', async function () {
        const fetch_fn = make_fetch({'https://www.a.com/': make_html_route('<p>no icon</p>'), 'https://www.a.com/favicon.ico': make_html_route('<p>404 page</p>')});
        const response = await serve_icon(make_request('www.a.com'), {fetch_fn});
        assert.equal(response.headers.get('Content-Type'), 'image/svg+xml');
        assert.match(await response.text(), />A<\/text>/);
        assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
    });
    it('looks nothing up for localhost or an address', async function () {
        for (const domain of ['localhost:3000', '127.0.0.1', '192.168.1.1']) {
            const response = await serve_icon(make_request(domain), {fetch_fn: fail_fetch});
            assert.equal(response.headers.get('Content-Type'), 'image/svg+xml', domain);
        }
    });
    it('looks nothing up for an address spelled another way or a private name, and keeps no such key', async function () {
        const cache = make_cache();
        for (const domain of ['0x7f.1', '0177.0.0.1', '2130706433', '[::1]', 'foo.localhost', 'router.lan', 'printer.local', 'wiki.corp.internal', 'metadata.google.internal']) {
            const response = await serve_icon(make_request(domain), {cache, fetch_fn: fail_fetch, assets: {fetch: fail_fetch}});
            assert.equal(response.status, 200, domain);
            assert.equal(response.headers.get('Content-Type'), 'image/svg+xml', domain);
            assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400', domain);
        }
        assert.equal(cache.size(), 0);
    });
    it('asks no one about a host that is not public, though the lookup alone would ask that host', async function () {
        const hrefs = [];
        const routes = {};
        for (const domain of ['wiki.corp.internal', 'localhost:3000', '192.168.1.1', 'printer.local']) {
            routes[`https://${domain}/favicon.ico`] = make_png_route('image/x-icon');
        }
        const answer = make_fetch(routes);
        async function fetch_fn(href) {
            hrefs.push(href);
            return answer(href);
        }
        for (const domain of ['wiki.corp.internal', 'localhost:3000', '192.168.1.1', 'printer.local']) {
            assert.equal((await icon_find(domain, fetch_fn)).type, 'image/x-icon', domain);
            assert.deepStrictEqual(hrefs.splice(0), [`https://${domain}/`, `https://${domain}/apple-touch-icon.png`, `https://${domain}/favicon.ico`], domain);
            const response = await serve_icon(make_request(domain), {fetch_fn});
            assert.equal(response.headers.get('Content-Type'), 'image/svg+xml', domain);
            assert.deepStrictEqual(hrefs, [], domain);
        }
    });
    it('draws a tile for a path with a broken escape, not an error', async function () {
        for (const path of ['%E0%A4%A', '%', 'a.com%', '%ZZ.com']) {
            const response = await serve_icon(make_request(path), {fetch_fn: fail_fetch});
            assert.equal(response.status, 200, path);
            assert.equal(response.headers.get('Content-Type'), 'image/svg+xml', path);
            assert.match(await response.text(), />\?<\/text>/, path);
        }
    });
    it('goes past an icon link it cannot read to the next source', async function () {
        const links = [
            '<link rel="icon" href="http://">',
            '<link rel="icon" href="https://[bad">',
            '<link rel="icon" href="data:image/svg+xml,%3Csvg%3E%">',
            '<link rel="icon" href="data:image/png;base64,***">',
            `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100%'%3E%3C/svg%3E">`,
        ];
        for (const link of [...links, links.join('')]) {
            const fetch_fn = make_fetch({'https://a.com/': make_html_route(link), 'https://a.com/favicon.ico': make_png_route('image/x-icon')});
            const response = await serve_icon(make_request('a.com'), {fetch_fn});
            assert.equal(response.status, 200, link);
            assert.equal(response.headers.get('Content-Type'), 'image/x-icon', link);
        }
    });
    it('draws a tile, kept a day, when the lookup fails in a way no one foresaw', async function () {
        const cache = make_cache();
        const assets = {fetch: fail_fetch};
        const response = await serve_icon(make_request('a.com'), {cache, fetch_fn: fail_fetch, assets});
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('Content-Type'), 'image/svg+xml');
        assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
        assert.equal(cache.size(), 1);
    });
    it("keeps every icon a day: the site's, navplace's own and Google's", async function () {
        const site = await serve_icon(make_request('a.com'), {fetch_fn: make_fetch({'https://a.com/favicon.ico': make_png_route()})});
        assert.equal(site.headers.get('Cache-Control'), 'public, max-age=86400');
        const files = {
            'https://navplace.com/lib/icons/index.json': new Response(JSON.stringify({'a.com': 'a.com.svg'})),
            'https://navplace.com/lib/icons/a.com.svg': new Response('<svg/>'),
        };
        const assets = {fetch: async v => files[v.url]};
        const own = await serve_icon(make_request('a.com'), {fetch_fn: fail_fetch, assets});
        assert.equal(own.headers.get('Cache-Control'), 'public, max-age=86400');
        const google = await serve_icon(make_request('a.com'), {fetch_fn: make_fetch({'https://www.google.com/s2/favicons?domain=a.com&sz=64': make_png_route()})});
        assert.equal(google.headers.get('Content-Type'), 'image/png');
        assert.equal(google.headers.get('Cache-Control'), 'public, max-age=86400');
    });
    it('answers from the cache without a lookup', async function () {
        const cache = make_cache();
        await serve_icon(make_request('a.com'), {cache, fetch_fn: make_fetch({'https://a.com/favicon.ico': make_png_route()})});
        const again = await serve_icon(make_request('a.com'), {cache, fetch_fn: fail_fetch});
        assert.equal(again.headers.get('Content-Type'), 'image/png');
    });
    it('sends the headers that keep it to navplace pages', async function () {
        const response = await serve_icon(make_request('a.com'), {fetch_fn: make_fetch({})});
        assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
        assert.match(response.headers.get('Content-Security-Policy'), /sandbox/);
    });
    it("takes navplace's own icon from the site's files before asking the site", async function () {
        const files = {
            'https://navplace.com/lib/icons/index.json': new Response(JSON.stringify({'sentry.io': 'sentry.io.svg'})),
            'https://navplace.com/lib/icons/sentry.io.svg': new Response('<svg/>'),
        };
        const assets = {fetch: async v => files[v.url]?.clone() ?? new Response('', {status: 404})};
        const response = await serve_icon(make_request('acme.sentry.io'), {fetch_fn: fail_fetch, assets});
        assert.equal(response.headers.get('Content-Type'), 'image/svg+xml');
        assert.equal(await response.text(), '<svg/>');
    });
    it("looks at the link's own page first, its path given in ?path=", async function () {
        const fetch_fn = make_fetch({
            'https://a.com/p/': make_html_route('<link rel="icon" href="p.svg">'),
            'https://a.com/p/p.svg': make_png_route('image/svg+xml'),
            'https://a.com/favicon.ico': make_png_route('image/x-icon'),
        });
        const page = await serve_icon(make_request('a.com?path=%2Fp%2F'), {fetch_fn});
        assert.equal(page.headers.get('Content-Type'), 'image/svg+xml');
        assert.equal(page.headers.get('Cache-Control'), 'public, max-age=86400');
        const site = await serve_icon(make_request('a.com'), {fetch_fn});
        assert.equal(site.headers.get('Content-Type'), 'image/x-icon');
        const other = await serve_icon(make_request('a.com?path=%2Fq'), {fetch_fn});
        assert.equal(other.headers.get('Content-Type'), 'image/x-icon');
    });
    it('keeps a page apart from its site, and the site under the key it had', async function () {
        const cache = make_cache();
        const fetch_fn = make_fetch({'https://a.com/favicon.ico': make_png_route('image/x-icon')});
        for (const search of ['', '?path=%2F', '?path=%2Fp%2F', '?path=%2Fq', '?path=%2Fq']) {
            await serve_icon(make_request(`a.com${search}`), {cache, fetch_fn});
        }
        const keys = cache.urls().map(v => v.replace(/v=\d+$/, 'v=N'));
        assert.deepStrictEqual(keys, ['https://navplace.com/icon/a.com?v=N', 'https://navplace.com/icon/a.com?path=%2Fp%2F&v=N', 'https://navplace.com/icon/a.com?path=%2Fq&v=N']);
    });
    it('asks no page of a host that is not public either', async function () {
        const response = await serve_icon(make_request('wiki.corp.internal?path=%2Fteam%2F'), {fetch_fn: fail_fetch});
        assert.equal(response.headers.get('Content-Type'), 'image/svg+xml');
    });

    // Each icon of OWN_CASES, asked fresh, then of a cache a request with no `own` has filled
    describe('own', function () {
        for (const own_case of OWN_CASES) {
            it(`own=page gives ${own_case.is_own ? 'the icon' : 'an empty picture'} and own=site ${own_case.is_found ? 'the icon' : 'an empty picture'} for ${own_case.title}`, async function () {
                const cache = make_cache();
                const plain = await serve_icon(make_own_request(own_case, null), {...make_own_sources(own_case), cache});
                const plain_body = await plain.text();
                assert.equal(plain.status, 200);
                assert.equal(plain.headers.get('Content-Type'), own_case.type);
                for (const [own, is_given] of [['page', own_case.is_own], ['site', own_case.is_found]]) {
                    const fresh = await serve_icon(make_own_request(own_case, own), make_own_sources(own_case));
                    const kept = await serve_icon(make_own_request(own_case, own), {cache, fetch_fn: fail_fetch, assets: {fetch: fail_fetch}});
                    for (const response of [fresh, kept]) {
                        if (is_given) {
                            assert.equal(response.status, 200, own);
                            assert.equal(response.headers.get('Content-Type'), own_case.type, own);
                            assert.equal(await response.text(), plain_body, own);
                        }
                        else {
                            await assert_empty_response(response);
                        }
                    }
                }
            });
            it(`a value own does not know changes nothing for ${own_case.title}`, async function () {
                const plain = await serve_icon(make_own_request(own_case, null), make_own_sources(own_case));
                const plain_body = await plain.text();
                for (const own of ['', 'Page', 'home', '1']) {
                    const response = await serve_icon(make_own_request(own_case, own), make_own_sources(own_case));
                    assert.equal(response.status, 200, own);
                    assert.deepStrictEqual(Array.from(response.headers), Array.from(plain.headers), own);
                    assert.equal(await response.text(), plain_body, own);
                }
            });
        }
        it('is an empty picture for a host that is not public, with nothing looked up and nothing kept', async function () {
            const cache = make_cache();
            for (const domain of ['localhost:3000', '192.168.1.1', 'wiki.corp.internal', '%E0%A4%A']) {
                for (const search of ['?own=page', '?own=site', '?path=%2Fteam%2F&own=page', '?path=%2Fteam%2F&own=site']) {
                    const response = await serve_icon(make_request(`${domain}${search}`), {cache, fetch_fn: fail_fetch, assets: {fetch: fail_fetch}});
                    await assert_empty_response(response);
                }
                const unknown = await serve_icon(make_request(`${domain}?own=home`), {cache, fetch_fn: fail_fetch});
                assert.equal(unknown.status, 200, domain);
                assert.equal(unknown.headers.get('Content-Type'), 'image/svg+xml', domain);
            }
            assert.equal(cache.size(), 0);
        });
        it('is an empty picture when the lookup fails in a way no one foresaw', async function () {
            for (const own of ['page', 'site']) {
                await assert_empty_response(await serve_icon(make_request(`a.com?own=${own}`), {fetch_fn: fail_fetch, assets: {fetch: fail_fetch}}));
            }
        });
        it('adds no key to the cache, and what it keeps is the icon or the tile, never the empty picture', async function () {
            const cache = make_cache();
            const fetch_fn = make_fetch({'https://a.com/favicon.ico': make_png_route('image/x-icon')});
            for (const search of ['?path=%2Fp&own=page', '?path=%2Fp&own=site', '?path=%2Fp&own=home', '?path=%2Fp']) {
                await serve_icon(make_request(`a.com${search}`), {cache, fetch_fn});
            }
            for (const search of ['?own=page', '?own=site', '']) {
                await serve_icon(make_request(`b.com${search}`), {cache, fetch_fn});
            }
            const keys = cache.urls().map(v => v.replace(/v=\d+$/, 'v=N'));
            assert.deepStrictEqual(keys, ['https://navplace.com/icon/a.com?path=%2Fp&v=N', 'https://navplace.com/icon/b.com?v=N']);
            const icon = await serve_icon(make_request('a.com?path=%2Fp'), {cache, fetch_fn: fail_fetch});
            assert.equal(icon.status, 200);
            assert.equal(icon.headers.get('Content-Type'), 'image/x-icon');
            const tile = await serve_icon(make_request('b.com'), {cache, fetch_fn: fail_fetch});
            assert.equal(tile.status, 200);
            assert.match(await tile.text(), />B<\/text>/);
        });
        it('is 403 to another site all the same', async function () {
            const response = await serve_icon(make_request('a.com?own=page', {'Sec-Fetch-Site': 'cross-site'}), {fetch_fn: fail_fetch});
            assert.equal(response.status, 403);
        });
    });
});

async function assert_empty_response(response)
{
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), 'image/svg+xml');
    assert.equal(await response.text(), '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
    assert.equal(response.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
    assert.match(response.headers.get('Content-Security-Policy'), /sandbox/);
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
}

// The request of one of OWN_CASES; with no `own` when it is null
function make_own_request(own_case, own)
{
    const params = new URLSearchParams();
    if (own_case.path) {
        params.set('path', own_case.path);
    }
    if (own !== null) {
        params.set('own', own);
    }
    return make_request(`a.com?${params}`);
}

// What serve_icon asks in one of OWN_CASES: the web and the site's own files
function make_own_sources(own_case)
{
    const files = {
        'https://navplace.com/lib/icons/index.json': new Response(JSON.stringify(own_case.library)),
        'https://navplace.com/lib/icons/a.com.svg': new Response('<svg/>'),
    };
    return {fetch_fn: make_fetch(own_case.routes), assets: {fetch: async v => files[v.url].clone()}};
}

function make_request(domain, headers = {'Sec-Fetch-Site': 'same-origin'})
{
    return new Request(`https://navplace.com/icon/${domain}`, {headers});
}

function make_html_route(body)
{
    return function () {
        return new Response(`<!doctype html><html><head>${body}</head></html>`, {headers: {'Content-Type': 'text/html; charset=utf-8'}});
    };
}

function make_png_route(type = 'image/png')
{
    return function () {
        return new Response(new Uint8Array([137, 80, 78, 71]), {headers: {'Content-Type': type}});
    };
}

// A url not listed answers 404
function make_fetch(route_by_href)
{
    return async function (href) {
        const route = route_by_href[href];
        if (!route) {
            return new Response('Not found', {status: 404});
        }
        const response = route();
        Object.defineProperty(response, 'url', {value: href});
        return response;
    };
}

async function fail_fetch(href)
{
    throw new Error(`no fetch expected: ${href}`);
}

function make_cache()
{
    const kept = new Map();
    return {
        match: async v => kept.get(v.url)?.clone() ?? null,
        put: async (request, response) => void kept.set(request.url, response),
        size: () => kept.size,
        urls: () => [...kept.keys()],
    };
}
