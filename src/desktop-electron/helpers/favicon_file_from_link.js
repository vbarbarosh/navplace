const crypto = require('crypto');
const sanitize_filename = require('@vbarbarosh/node-helpers/src/sanitize_filename');

// Where app://favicon/ keeps a link's icon, under the user data folder: a site's own as
// favicons-v3/<domain>.json, as it always was; a page of it apart, favicons-v3/pages/<domain>/ and
// its path's hash, so no path, however long or odd, makes a file name. A path of / is the site's.
// favicons/ and favicons-v2/ held older ones
function favicon_file_from_link(domain, path)
{
    const name = sanitize_filename(String(domain ?? ''));
    if (!path || (path === '/')) {
        return `favicons-v3/${name}.json`;
    }
    const hash = crypto.createHash('sha256').update(path).digest('hex').slice(0, 32);
    return `favicons-v3/pages/${name}/${hash}.json`;
}

module.exports = favicon_file_from_link;
