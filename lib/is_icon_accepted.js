// Whether the icon found for a link is one a design asked for, by the `own` of navplace.com's
// /icon/ (src/cloudflare/serve_icon.mjs) and the desktop app's app://favicon/. Where it is not, both
// answer an empty picture, 1 by 1, no error for a page with many links, and the design, which tells it
// by its naturalWidth, shows the link's letters in its place:
//
//     site           any icon found, and no letter tile
//     page           only an icon that tells the link from the others: the page's own, or, for a link
//                    to the home page, any icon found, as that page stands for the site
//     anything else  whatever there is, the letter tile too
//
// `source` is the one of lib/icon_find.js, null when nothing was found; `path` is the link's page on
// its host, none or / for the home page.
function is_icon_accepted({own, source, path})
{
    if (own === 'site') {
        return Boolean(source);
    }
    if (own === 'page') {
        const is_home = !path || (path === '/');
        return (source === 'page') || (is_home && Boolean(source));
    }
    return true;
}

module.exports = is_icon_accepted;
