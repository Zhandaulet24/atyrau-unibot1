const test = require('node:test');
const assert = require('node:assert/strict');
const { SUPPORTED_LANGS, LANG_DATA, getAllMenuLabels } = require('../src/i18n');

test('all supported locales define identical menu and static reply keys', () => {
    const baseMenuKeys = Object.keys(LANG_DATA.kk.menu).sort();
    const baseStaticKeys = Object.keys(LANG_DATA.kk.staticReplies).sort();

    for (const lang of SUPPORTED_LANGS) {
        const locale = LANG_DATA[lang];
        assert.deepEqual(Object.keys(locale.menu).sort(), baseMenuKeys);
        assert.deepEqual(Object.keys(locale.staticReplies).sort(), baseStaticKeys);
        assert.equal(typeof locale.history_status(5, true), 'string');
    }

    assert.equal(getAllMenuLabels('programs').length, SUPPORTED_LANGS.length);
});
