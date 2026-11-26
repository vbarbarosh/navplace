const assert = require('node:assert/strict');
const favicon_file_from_link = require('./favicon_file_from_link');
const test = require('node:test');

test('favicon_file_from_link: a site keeps the file it always had', function () {
    assert.equal(favicon_file_from_link('github.com', '/'), 'favicons-v3/github.com.json');
    assert.equal(favicon_file_from_link('github.com', null), 'favicons-v3/github.com.json');
    assert.equal(favicon_file_from_link('localhost:3000', '/'), 'favicons-v3/localhost3000.json');
});

test('favicon_file_from_link: a page of it is kept apart, one file per path', function () {
    const serviceman = favicon_file_from_link('vbarbarosh.github.io', '/serviceman/');
    const authwall = favicon_file_from_link('vbarbarosh.github.io', '/authwall/');
    assert.match(serviceman, /^favicons-v3\/pages\/vbarbarosh\.github\.io\/[0-9a-f]{32}\.json$/);
    assert.notEqual(serviceman, authwall);
    assert.equal(favicon_file_from_link('vbarbarosh.github.io', '/serviceman/'), serviceman);
});

test('favicon_file_from_link: no path makes the file name, however long or odd', function () {
    for (const path of ['/../../etc/passwd', `/${'a'.repeat(5000)}`, '/a/b\\c:d*e?f', '/%2F..%2F']) {
        assert.match(favicon_file_from_link('example.com', path), /^favicons-v3\/pages\/example\.com\/[0-9a-f]{32}\.json$/, path);
    }
});
