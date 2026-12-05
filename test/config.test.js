const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig, validateConfig } = require('../src/config');

test('validateConfig throws clear error when BOT_TOKEN or GROQ_API_KEY is missing', () => {
    const cfg = loadConfig({});
    assert.throws(() => validateConfig(cfg), /BOT_TOKEN, GROQ_API_KEY/);
});

test('loadConfig parses defaults and ADMIN_IDS cleanly', () => {
    const cfg = loadConfig({
        BOT_TOKEN: 'tok',
        GROQ_API_KEY: 'key',
        ADMIN_IDS: '111, 222 , ',
        MAX_CONTEXT_MESSAGES: '15',
    });

    assert.equal(cfg.groqModel, 'openai/gpt-oss-120b');
    assert.equal(cfg.groqFallbackModel, 'llama-3.3-70b-versatile');
    assert.deepEqual(cfg.adminIds, ['111', '222']);
    assert.equal(cfg.maxContextMessages, 15);
    assert.doesNotThrow(() => validateConfig(cfg));
});
