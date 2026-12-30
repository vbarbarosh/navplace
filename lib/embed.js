(function () {
    const script = document.currentScript;
    if (!script) {
        return;
    }

    // With no data-links attribute the design shows its own sample; one that is there, even empty,
    // is the collection: no links for no text
    const links_text = script.dataset.links ?? null;
    const meta = {};
    // A line is read without the spaces around it, as lib/parse.js reads it
    for (const line of (links_text ?? '').split('\n').map(v => v.trim())) {
        if (line.startsWith('%')) {
            const colon_at = line.indexOf(':');
            if (colon_at !== -1) {
                meta[line.slice(1, colon_at).trim()] = line.slice(colon_at + 1).trim();
            }
        }
    }

    let iframe_ready = false;

    // data-design names one of the designs beside this script, or gives the address of a page of
    // your own made as a design: an address has a slash or a colon, a name has neither. `% design:`
    // in the links stays a name, as the desktop app reads it. data-src, the older way to give an
    // address, is heard first
    const design_attr = script.dataset.design || '';
    const is_address = /[/:]/.test(design_attr);
    const design = (is_address ? '' : design_attr) || meta.design || 'classic';
    const design_page = is_address ? new URL(design_attr, document.baseURI).href : `${script.src.replace(/[^/]+$/, '')}../designs/${design}/index.html`;
    const src = script.dataset.src || design_page;
    const iframe = document.createElement('iframe');
    iframe.src = src;
    iframe.style.border = '0';
    iframe.style.width = '100%';
    iframe.style.height = '100%'; // design controls its own height
    iframe.setAttribute('tabindex', '-1');

    // It says to the design's runtime that this page hears navplace:navigate (lib/navplace.js)
    iframe.name = 'navplace-embed';

    // The links go to the origin of the address the iframe was given, and to no other: a page a
    // link loaded in the frame gets none. An address with no origin, a data: one, gets none either
    const iframe_origin = new URL(iframe.src).origin;

    window.addEventListener('message', function (event) {
        if ((event.source !== iframe.contentWindow) || (iframe_origin === 'null') || !event.data) {
            return;
        }

        // The last of several links takes this page's place, and the design asks this page to go there: for a
        // web address only, and the design alone, not a page a link loaded in the frame
        if ((event.data.type === 'navplace:navigate') && (event.origin === iframe_origin) && /^https?:/i.test(event.data.href)) {
            window.open(event.data.href, '_top', 'noopener,noreferrer');
            return;
        }
        if (event.data.type !== 'navplace:ready') {
            return;
        }
        iframe_ready = true;

        // The design takes the focus as it starts, but Safari lets no frame of another site do so: there the
        // arrow keys and Enter would do nothing until a click. On a page with nothing to scroll by the keys
        // it is given here, unless something of the page has it
        if ((document.activeElement === document.body) && !is_page_scrollable() && !iframe.closest('[inert]')) {
            iframe.focus({preventScroll: true});
        }
        if (links_text !== null) {
            iframe.contentWindow.postMessage({type: 'navplace:items-text', text: links_text}, iframe_origin);
        }
    });

    // A character typed while nothing on this page has the focus goes to the design's search box:
    // the design takes the focus and types the character itself, so the first one is not lost.
    // A field, a button or a link of this page keeps its keys; so do Ctrl, Alt and Cmd, and Space,
    // which scrolls the page
    document.addEventListener('keydown', function (event) {
        if (!iframe_ready || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) {
            return;
        }
        if (document.activeElement && (document.activeElement !== document.body) && (document.activeElement !== iframe)) {
            return;
        }
        if ((event.key.length !== 1) || (event.key === ' ')) {
            return;
        }
        event.preventDefault();
        iframe.contentWindow.postMessage({type: 'navplace:focus', key: event.key}, iframe_origin);
    });

    script.after(iframe);

    // By more than the few pixels that a frame standing in a line of text leaves under it
    function is_page_scrollable() {
        const v = document.scrollingElement ?? document.documentElement;
        return Math.max(v.scrollHeight - v.clientHeight, v.scrollWidth - v.clientWidth) > 16;
    }
})();
