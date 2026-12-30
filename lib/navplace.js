// Temporary, just for prototype
document.write(`<script src="${document.currentScript.src.replace(/[^/]+$/, '')}filter1_from_spec.js"></script>`);
document.write(`<script src="${document.currentScript.src.replace(/[^/]+$/, '')}index_from_arrow.js"></script>`);
document.write(`<script src="${document.currentScript.src.replace(/[^/]+$/, '')}parse.js"></script>`);
document.write(`<script src="${document.currentScript.src.replace(/[^/]+$/, '')}items_search.js"></script>`);

window.__NAVPLACE_INST__ = null;
window.__NAVPLACE_EXTERNAL_TEXT__ = null;
window.__NAVPLACE_PARENT_PORT__ = null;

parent_messages_listen();

function navplace(params)
{
    params = params || {};
    const update = params.update || function () {};
    const selector_by_meta_key = params.meta || {};
    const input_spec = params.input || 'input[type=search]';
    const input = (typeof input_spec === 'string') ? document.querySelector(input_spec) : input_spec;
    if (!input) {
        return;
    }

    window.__NAVPLACE_INST__ = {
        replace: function (text) {
            const collection = parse(text);
            refresh_meta(collection.meta);
            refresh_page_pictures(collection.meta);
            all_items.splice(0, all_items.length, ...collection.items);
            setTimeout(refresh_matches, 0);
        },
    };

    const all_items = [];
    const filtered_items = [];
    const selected_items = [];
    navplace.selected_items = selected_items;
    // What the design itself wrote in each element of `meta:`, {text, href}: kept the first time
    // the element is written, and put back when the file has no such key
    const placeholder_by_elem = new Map();

    // The links the arrow keys and Enter take, in the order the page shows them: filtered_items, unless
    // the page set its own with navplace.order_set(); null after every new search
    let order = null;

    // The link the arrow keys move to and Enter opens: an index into the order. update() gets it as
    // {current}, its index in the items it was given, and {item}; the design marks that link's
    // element with the class np-current
    let current = 0;

    // The run of ↑ and ↓, or of ← and →, that goes on, {is_sideways, start}: where it began, an index
    // into the order. null once anything else has moved the current link
    let run = null;

    // The pictures of the page itself, by the name the file gives them: the one behind the links, and the
    // face of the one whose page it is. For each, the address asked for last and whether it failed to load
    const page_picture_by_name = {background: {href: null, is_failed: false}, avatar: {href: null, is_failed: false}};
    current_style_add();
    // The page sets the current link itself, a row under the mouse for one: its index in the order
    navplace.current_set = function (index) {
        if ((index >= 0) && (index < walk().length) && (index !== current)) {
            current = index;
            run = null;
            update_send();
        }
    };
    // The page shows other links, or in another order, than the items it was given (a section picked,
    // links grouped): those it shows, in its order. The current link stays when it is still among them
    navplace.order_set = function (items) {
        const walked = walk();
        const before = walked[current];
        order = Array.from(items ?? []);
        const at = order.indexOf(before);
        current = (at === -1) ? 0 : at;

        // A page that draws everything again at every key tells the same order each time: the run goes on
        if ((order.length !== walked.length) || order.some((v, i) => v !== walked[i])) {
            run = null;
        }
        if (walk()[current] !== before) {
            update_send();
        }
    };

    input.addEventListener('input', function () {
        refresh_matches();
    });

    document.addEventListener('keydown', function (event) {
        if (event.isComposing) {
            return;
        }
        if (event.ctrlKey || event.metaKey || event.altKey) {
            return;
        }
        // Enter and Space on a focused button or link are its own: the button does its work, the link
        // opens as a click on it does. Letters typed there still go to the search box
        if (((event.key === 'Enter') || (event.key === ' ')) && is_button_or_link(document.activeElement)) {
            return;
        }
        const index = index_from_key(event);
        if (index !== null) {
            event.preventDefault();

            // After Tab, or a click that opened a link in another tab, a button or a link has the focus,
            // and Enter is its own. The focus goes with the keys, so that Enter opens the link they chose
            const is_on_button_or_link = is_button_or_link(document.activeElement);
            current = index;
            update_send();
            if (is_on_button_or_link) {
                current_focus();
            }
            current_reveal();
            return;
        }
        if ((event.key === 'Enter') && walk()[current]?.href && !is_other_field(document.activeElement)) {
            event.preventDefault();
            if (params.navigate) {
                for (const target of targets_from_item(walk()[current])) {
                    params.navigate(target);
                }
            }
            else {
                // One call opens every selected item once, the current one in place of the last
                navplace.navigate(walk()[current]);
            }
        }
        // Ignore non-printable keys
        if (event.key.length !== 1) {
            return;
        }
        if ((document.activeElement !== input) && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) {
            input.focus();
        }
    });
    // The design starts with its search box ready for typing. Inside a frame the page around is
    // left where it is: a focus that scrolls would pull that page to the frame. An `inert` frame is
    // a picture of the design: the focus stays with the page, and the keys with it
    if (!window.frameElement?.closest('[inert]')) {
        input.focus({preventScroll: true});
    }

    if (window.ElectronApp?.api_items_all) {
        function items_replace(collection) {
            refresh_meta(collection.meta);
            refresh_page_pictures(collection.meta);
            all_items.splice(0, all_items.length, ...collection.items);
            refresh_matches();
        }
        window.ElectronApp.api_items_all().then(items_replace);
        window.ElectronApp.api_items_changed?.(items_replace);
    }
    else if (window.__NAVPLACE_EXTERNAL_TEXT__ !== null) {
        window.__NAVPLACE_INST__.replace(window.__NAVPLACE_EXTERNAL_TEXT__);
    }
    else {
        const sample = parse(`
ChatGPT https://chatgpt.com/
GitHub  https://github.com/
Gmail   https://mail.google.com/
`);
        all_items.push(...sample.items);
        setTimeout(refresh_matches, 0);
    }

    function refresh_matches() {
        const found = items_search(all_items, input.value);
        selected_items.splice(0, selected_items.length, ...found.selected_items);
        filtered_items.splice(0, filtered_items.length, ...found.filtered_items);
        order = null;
        current = 0;
        run = null;
        update_send();
    }

    // The file's `% title`, `% subtitle`, `% email` in the elements the design named in `meta:`,
    // for a posted text and the desktop app's collection alike. A key the file does not have
    // leaves the element as the design wrote it, its own text and its own link
    function refresh_meta(meta) {
        for (const [meta_key, selector] of Object.entries(selector_by_meta_key)) {
            const elem = document.querySelector(selector);
            if (!elem) {
                continue;
            }
            if (!placeholder_by_elem.has(elem)) {
                placeholder_by_elem.set(elem, {text: elem.textContent, href: elem.getAttribute('href')});
            }
            const placeholder = placeholder_by_elem.get(elem);
            const text = meta[meta_key];
            if (!text) {
                elem.textContent = placeholder.text;
                elem_href_set(elem, placeholder.href);
                continue;
            }
            elem.innerText = text;
            // A mail address is a link that writes to it; anything else stays text, with no link
            if ((meta_key === 'email') && (elem.tagName === 'A')) {
                elem_href_set(elem, is_email_address(text) ? `mailto:${text}` : null);
            }
        }
    }

    // `% picture background: <url>`, the picture behind the links, and `% picture avatar: <url>`: the page's
    // --picture-background and --picture-avatar, `url("…")`, for the design's CSS to take with its own
    // picture as the fallback, `var(--picture-background, url("photo.jpg"))`. A file with no such picture
    // takes it away, and so does a picture that does not load: the design's own shows in its place
    function refresh_page_pictures(meta) {
        const href_by_name = meta.picture ?? {};
        for (const [name, picture] of Object.entries(page_picture_by_name)) {
            refresh_page_picture(`--picture-${name}`, picture, href_by_name[name] ?? null);
        }
    }

    function refresh_page_picture(property, picture, href) {
        if (href === picture.href) {
            return;
        }
        picture.href = href;
        const style = document.documentElement.style;
        if (!href) {
            picture.is_failed = false;
            style.removeProperty(property);
            return;
        }
        // parse.js lets no quote or space into a picture's url; a backslash would still escape in CSS
        const value = `url("${href.replace(/\\/g, '%5C')}")`;
        const probe = new Image();
        probe.addEventListener('load', function () {
            if (href === picture.href) {
                picture.is_failed = false;
                style.setProperty(property, value);
            }
        });
        probe.addEventListener('error', function () {
            if (href === picture.href) {
                picture.is_failed = true;
                style.removeProperty(property);
            }
        });
        probe.src = href;
        // Shown at once, before it is known to load; after one that failed (the desktop app asks
        // for it again under a new address) the design's own stays until this one has loaded
        if (!picture.is_failed) {
            style.setProperty(property, value);
        }
    }

    function walk() {
        return order ?? filtered_items;
    }

    // The design's update() with the current link: its index in filtered_items, and the item itself
    function update_send() {
        const item = walk()[current] ?? null;
        update(filtered_items, {current: item ? filtered_items.indexOf(item) : -1, item});
    }

    // The link an arrow key moves to, an index into the order; null for a key that is not the links'.
    // It goes by where the links stand on the page: to the nearest one on its side, or nowhere. A key of
    // the other pair begins a new run, and so does one pressed on a link that has the focus
    function index_from_key(event) {
        const is_sideways = (event.key === 'ArrowLeft') || (event.key === 'ArrowRight');
        const is_arrow = is_sideways || (event.key === 'ArrowUp') || (event.key === 'ArrowDown');
        if (!is_arrow || !walk().length || is_other_field(document.activeElement)) {
            return null;
        }
        const elements = elements_from_order();
        if (!elements) {
            return is_sideways ? null : Math.max(0, Math.min(walk().length - 1, current + ((event.key === 'ArrowDown') ? 1 : -1)));
        }

        // The keys go on from a link that has the focus, after Tab or a click, and not from the mark
        const at = elements.indexOf(document.activeElement);
        const from = (at === -1) ? current : at;
        if (is_sideways && (is_text_key(event) || is_alone(elements, from))) {
            return null;
        }
        if ((run?.is_sideways !== is_sideways) || (from !== current)) {
            run = {is_sideways, start: from};
        }
        return index_from_arrow(event.key, elements, from, run.start);
    }

    // The element of each link of the order, by what every design does: a link is an <a> with its
    // address, and the current one has the mark. They are looked for around the mark, in the smallest
    // part of the page that has them all: the same address once more in a header is not one of them.
    // null for a design that draws its links in another way
    function elements_from_order() {
        for (let part = document.querySelector('.np-current'); part; part = part.parentElement) {
            const elements = elements_from_part(part);
            if (elements) {
                return elements;
            }
        }
        return null;
    }

    // The order is the page's: each link is looked for after the one before it, and only then from the
    // top, so two links with one address get an element each
    function elements_from_part(part) {
        const anchors = Array.from(part.querySelectorAll('a[href]')).filter(v => v.getClientRects().length);
        const out = [];
        for (const item of walk()) {
            const at = anchors.findIndex(v => v.getAttribute('href') === item.href);
            if (at === -1) {
                return null;
            }
            const passed = anchors.splice(0, at + 1);
            out.push(passed.pop());
            anchors.push(...passed);
        }
        return out;
    }

    // Nothing beside the link at `index`, in a list or with a single link found: ← and → are the text's there
    function is_alone(elements, index) {
        return ['ArrowLeft', 'ArrowRight'].every(v => index_from_arrow(v, elements, index, index) === index);
    }

    // ← and → in a text typed in the search box are the text's: they move its cursor, and Shift selects.
    // At its end → goes to the links, and once the current one is not where the search put it, ← too
    function is_text_key(event) {
        if ((document.activeElement !== input) || !input.value) {
            return false;
        }
        const is_at_end = (input.selectionStart === input.value.length);
        const is_moved = (run !== null) || (current > 0);
        return event.shiftKey || !is_at_end || ((event.key === 'ArrowLeft') && !is_moved);
    }

    // Another input, a textarea or a select keeps its own arrows and Enter; the search box does not
    function is_other_field(element) {
        return !!element && (element !== input) && (/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName) || element.isContentEditable);
    }

    // What Enter and Space press by themselves: a button, or a thing that acts like one, and a link
    function is_button_or_link(element) {
        return !!element?.matches?.('button, summary, [role=button], a[href]');
    }

    // A plain mail address: one @, no spaces, no quotes, no < > or :, so no other kind of address
    function is_email_address(text) {
        return /^[^\s@"'<>:]+@[^\s@"'<>:]+$/.test(text);
    }

    // An element's link: that address, or none for null
    function elem_href_set(elem, href) {
        if (href === null) {
            elem.removeAttribute('href');
        }
        else {
            elem.setAttribute('href', href);
        }
    }

    // The current link scrolled into view, after the design has drawn it
    function current_reveal() {
        requestAnimationFrame(function () {
            document.querySelector('.np-current')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
        });
    }

    // The focus on the current link, where the design draws its links as the runtime finds them
    function current_focus() {
        const element = (elements_from_order() ?? [])[current];
        if (element) {
            element.focus({preventScroll: true});
        }
    }

    // A ring around the current link unless the design draws its own: first in <head>, so the design's
    // styles win
    function current_style_add() {
        if (document.querySelector('style[data-np-current]')) {
            return;
        }
        document.head.insertAdjacentHTML('afterbegin', '<style data-np-current>.np-current { outline: 3px solid var(--np-current, #1299DA); outline-offset: 2px; }</style>');
    }
}

navplace.navigate = function (item, event) {
    // Ctrl, Cmd, Shift or the middle button on a link: the browser opens it its own way, in a new tab or window
    if (event && (event.ctrlKey || event.metaKey || event.shiftKey || (event.button === 1)) && event.target?.closest?.('a[href]')) {
        return;
    }
    event?.preventDefault();
    // The desktop app hands every link to the browser. On the web `item` takes the page's place and
    // the others open in new tabs, asked for before it: asked for after, a browser that blocks
    // pop-ups opens none of them. Asked for first, it opens one, and `item` loads either way
    const targets = targets_from_item(item);

    // An embed asks the page around it to go to `item` by itself (lib/embed.js). It may not lead that page
    // away in a sandboxed tab, nor in Firefox once the tabs opened first have used up the key or the click
    const is_asked = (window.name === 'navplace-embed') && /^https?:/i.test(item.href);
    for (const target of targets) {
        // A `file:` address in the desktop app: a page may not open one itself, so the app is asked,
        // and opens it when the user's own links file lists it. On the web it stays the browser's
        if (window.ElectronApp?.api_file_open && target.href.startsWith('file:')) {
            window.ElectronApp.api_file_open(target.href);
        }
        else if (window.ElectronApp || (target !== item)) {
            window.open(target.href, '_blank', 'noopener,noreferrer');
        }
        else if (is_asked) {
            parent_message_send({type: 'navplace:navigate', href: target.href});
        }
        else {
            window.open(target.href, '_top', 'noopener,noreferrer');
        }
    }
};

// The links one Enter or one click opens: the top link of each word before the last, then `item`
// in place of the last word's. An address picked twice, `aa aa`, opens once
function targets_from_item(item)
{
    const others = navplace.selected_items.slice(0, -1).filter(v => v.href !== item.href);
    return [...new Map(others.map(v => [v.href, v])).values(), item];
}

// Inside the embed's iframe: the page around it sends the links, and a character typed there for the search box;
// text that comes before navplace() is called waits in __NAVPLACE_EXTERNAL_TEXT__.
// Only that page is heard: another frame on it, an ad beside the embed, cannot send links of its own
function parent_messages_listen()
{
    if (window.parent === window) {
        return;
    }
    window.addEventListener('message', function (event) {
        if (event.source === window.parent) {
            parent_message_receive(event.data);
        }
    });

    if (window.origin !== 'null') {
        window.parent.postMessage({type: 'navplace:ready'}, '*');
        return;
    }

    // In a sandbox the page around cannot tell the design by its origin, 'null' for every page there: a port
    // goes with the first word, for the two to talk over (lib/embed.js)
    const channel = new MessageChannel();
    channel.port1.onmessage = function (event) {
        parent_message_receive(event.data);
    };
    window.__NAVPLACE_PARENT_PORT__ = channel.port1;
    window.parent.postMessage({type: 'navplace:ready'}, '*', [channel.port2]);
}

function parent_message_receive(message)
{
    if (message?.type === 'navplace:items-text') {
        if (window.__NAVPLACE_INST__) {
            window.__NAVPLACE_INST__.replace(message.text || '');
        }
        else {
            window.__NAVPLACE_EXTERNAL_TEXT__ = message.text || '';
        }
    }
    if (message?.type === 'navplace:focus') {
        const input = document.querySelector('input[type=search]') || document.querySelector('input');
        if (input) {
            input.focus();
            // The character that asked for the focus was typed on the page around: it is typed here
            if ((typeof message.key === 'string') && (message.key.length === 1)) {
                input.value = `${input.value}${message.key}`;
                input.dispatchEvent(new Event('input', {bubbles: true}));
            }
        }
    }
}

function parent_message_send(message)
{
    if (window.__NAVPLACE_PARENT_PORT__) {
        window.__NAVPLACE_PARENT_PORT__.postMessage(message);
    }
    else {
        window.parent.postMessage(message, '*');
    }
}
