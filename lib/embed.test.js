#!/usr/bin/env mocha

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const timers = require('timers/promises');
const vm = require('vm');

const GITHUB = 'https://github.com/';
const MDN = 'https://developer.mozilla.org/';
const LINKS = `GitHub  ${GITHUB}\nMDN  ${MDN}`;
// The origins a browser gives in each kind of tab: to the page, to the design in its frame, and to a page
// that a link loads in the frame later
const TABS = [
    {label: 'an ordinary tab', page: 'https://site.example', design: 'https://navplace.com', stranger: 'https://stranger.example'},
    {label: 'a tab opened from a sandboxed page', page: 'null', design: 'null', stranger: 'null'},
];
const [ORDINARY, SANDBOXED] = TABS;

// embed.js on a page and navplace.js in its frame, both as they are, in windows that pass messages by a
// browser's rules
describe('embed', function () {
    let page = null;

    afterEach(function () {
        // An open port would keep the tests from ending
        for (const design of page.designs) {
            design.__NAVPLACE_PARENT_PORT__?.close();
        }
    });

    for (const tab of TABS) {
        describe(`in ${tab.label}`, function () {
            it("shows the links, not the design's sample", async function () {
                page = make_page(tab.page);
                const design = await design_load(page, tab.design);
                assert.deepStrictEqual(design.shown, [GITHUB, MDN]);
            });
            it('goes to the link that Enter opens', async function () {
                page = make_page(tab.page);
                const design = await design_load(page, tab.design);
                await key_press(design, 'Enter');
                assert.deepStrictEqual(page.opened, [`${GITHUB} in _top`]);
                assert.deepStrictEqual(design.opened, []);
            });
            it('goes to the last of several links, the others open in new tabs', async function () {
                page = make_page(tab.page);
                const design = await design_load(page, tab.design);
                await search_type(design, 'github mdn');
                await key_press(design, 'Enter');
                assert.deepStrictEqual(design.opened, [`${GITHUB} in _blank`]);
                assert.deepStrictEqual(page.opened, [`${MDN} in _top`]);
            });
            it('takes a character typed on the page to the search box', async function () {
                page = make_page(tab.page);
                const design = await design_load(page, tab.design);
                await key_press(page, 'd');
                assert.equal(design.search.value, 'd');
                assert.deepStrictEqual(design.shown, [MDN]);
            });
            it('goes to web addresses alone', async function () {
                page = make_page(tab.page);
                const design = await design_load(page, tab.design);
                design.parent_message_send({type: 'navplace:navigate', href: 'javascript:alert(1)'});
                design.parent_message_send({type: 'navplace:navigate', href: 'file:///etc/passwd'});
                await messages_settle();
                assert.deepStrictEqual(page.opened, []);
            });
            it('gives no links to a page that a link loaded in the frame', async function () {
                page = make_page(tab.page);
                await design_load(page, tab.design);
                const stranger = await design_load(page, tab.stranger);
                assert.deepStrictEqual(stranger.received, []);
                assert.ok(!stranger.shown.includes(MDN));
            });
            it('goes nowhere when such a page asks', async function () {
                page = make_page(tab.page);
                await design_load(page, tab.design);
                const stranger = await design_load(page, tab.stranger);
                await key_press(stranger, 'Enter');
                page.postMessage({type: 'navplace:navigate', href: GITHUB}, '*');
                await messages_settle();
                assert.deepStrictEqual(page.opened, []);
            });
        });
    }

    it("posts the links to the design's own origin", async function () {
        page = make_page(ORDINARY.page);
        const design = await design_load(page, ORDINARY.design);
        assert.deepStrictEqual(design.posted, [`navplace:items-text to ${ORDINARY.design}`]);
    });
    it('posts nothing in a sandboxed tab: all goes over the port that the design sent', async function () {
        page = make_page(SANDBOXED.page);
        const design = await design_load(page, SANDBOXED.design);
        await key_press(page, 'd');
        assert.deepStrictEqual(design.posted, []);
    });
    it('opens a link in a new tab when the page stands in a sandboxed frame itself', async function () {
        page = make_page(SANDBOXED.page, {top: {}});
        await key_press(await design_load(page, SANDBOXED.design), 'Enter');
        assert.deepStrictEqual(page.opened, [`${GITHUB} in _blank`]);
    });
});

// A page with the widget on it, nothing in its frame yet
function make_page(origin, globals)
{
    const iframe = {style: {}, contentWindow: null, setAttribute: () => null, closest: () => null, focus: () => null};
    const body = {};
    const out = make_window(origin, {
        iframe,
        designs: [],
        ...globals,
    });
    Object.assign(out.document, {
        currentScript: {src: 'https://navplace.com/lib/embed.js', dataset: {links: LINKS}, after: () => null},
        createElement: () => iframe,
        body,
        activeElement: body,
        scrollingElement: {scrollHeight: 600, clientHeight: 600, scrollWidth: 800, clientWidth: 800},
    });
    script_run('embed.js', out);
    return out;
}

// The frame's next page, a design that starts: `shown` are the addresses it shows
async function design_load(page, origin)
{
    const search = {value: '', focus: () => null, dispatchEvent: () => search.oninput(), addEventListener: (_, listener) => search.oninput = listener};
    const element_by_selector = {'input[type=search]': search, 'style[data-np-current]': {}};
    const out = make_window(origin, {
        parent: page,
        name: page.iframe.name,
        search,
        shown: null,
    });
    Object.assign(out.document, {
        currentScript: {src: 'https://navplace.com/lib/navplace.js'},
        write: v => script_run(/([^/]+)"><\/script>$/.exec(v)[1], out),
        querySelector: v => element_by_selector[v] ?? null,
        activeElement: search,
    });
    page.iframe.contentWindow = out;
    page.designs.push(out);
    script_run('navplace.js', out);
    out.navplace({update: v => out.shown = Array.from(v, vv => vv.href)});
    await messages_settle();
    return out;
}

// `posted` is what was posted to the window and `received` what of it came, `opened` is what it opened itself
function make_window(origin, globals)
{
    const out = {
        URL,
        Event,
        MessageChannel,
        setTimeout: v => setImmediate(v),
        document: {addEventListener: listener_add},
        origin,
        posted: [],
        received: [],
        opened: [],
        listeners_by_type: {},
        addEventListener: listener_add,
        open: (href, target) => out.opened.push(`${href} in ${target}`),
        // A message for another origin than the window's own is dropped; 'null' is nobody's address
        postMessage: function (data, target_origin, ports = []) {
            const source = out.iframe ? out.iframe.contentWindow : out.parent;
            out.posted.push(`${data.type} to ${target_origin}`);
            if ((target_origin === '*') || (new URL(target_origin).origin === origin)) {
                out.received.push(data.type);
                setImmediate(() => listeners_call(out, 'message', {data, ports, source, origin: source.origin}));
            }
        },
        ...globals,
    };
    out.window = out;
    out.self = out;
    out.top ??= out;
    return out;

    function listener_add(type, listener) {
        (out.listeners_by_type[type] ??= []).push(listener);
    }
}

function listeners_call(window, type, event)
{
    for (const listener of window.listeners_by_type[type]) {
        listener(event);
    }
}

function script_run(name, window)
{
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), window, {filename: name});
}

async function key_press(window, key)
{
    listeners_call(window, 'keydown', {key, target: window.document.activeElement, preventDefault: () => null});
    await messages_settle();
}

async function search_type(design, text)
{
    design.search.value = text;
    design.search.dispatchEvent();
    await messages_settle();
}

// A message takes a turn of the event loop or two, and one may bring another
async function messages_settle()
{
    for (let i = 0; i < 10; ++i) {
        await timers.setImmediate();
    }
}
