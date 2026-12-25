const assert = require('assert');
const is_icon_accepted = require('./is_icon_accepted');

const SOURCES = ['library', 'page', 'site', 'google'];
const HOME_PATHS = [undefined, null, '', '/'];

describe('is_icon_accepted', function () {
    it('own=site takes any icon found, on the home page and on a page', function () {
        for (const path of [...HOME_PATHS, '/a']) {
            for (const source of SOURCES) {
                assert.equal(is_icon_accepted({own: 'site', source, path}), true, `${source} ${path}`);
            }
        }
    });
    it('own=page takes any icon found for the home page', function () {
        for (const path of HOME_PATHS) {
            for (const source of SOURCES) {
                assert.equal(is_icon_accepted({own: 'page', source, path}), true, `${source} ${path}`);
            }
        }
    });
    it("own=page takes a page's own icon alone for a page", function () {
        for (const path of ['/a', '/a/', '//', '/?']) {
            for (const source of SOURCES) {
                assert.equal(is_icon_accepted({own: 'page', source, path}), source === 'page', `${source} ${path}`);
            }
        }
    });
    it('takes no miss when own is asked', function () {
        for (const own of ['site', 'page']) {
            for (const path of [...HOME_PATHS, '/a']) {
                for (const source of [null, undefined]) {
                    assert.equal(is_icon_accepted({own, source, path}), false, `${own} ${path}`);
                }
            }
        }
    });
    it('takes everything, a miss too, when own is not there or is no value it knows', function () {
        for (const own of [null, undefined, '', 'Page', 'home', '1']) {
            for (const path of [...HOME_PATHS, '/a']) {
                for (const source of [...SOURCES, null]) {
                    assert.equal(is_icon_accepted({own, source, path}), true, `${own} ${source} ${path}`);
                }
            }
        }
    });
});
