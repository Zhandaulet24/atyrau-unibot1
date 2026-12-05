const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { MemoryStorage } = require('../src/storage');

test('MemoryStorage persists language and dialogue history across restarts (SQLite)', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unibot-sqlite-'));
    const dbPath = path.join(tmpDir, 'bot.db');

    try {
        const store1 = new MemoryStorage({ dbPath, defaultLang: 'kk' });
        assert.equal(store1.backend, 'sqlite');

        store1.ensureUser(1001, { username: 'student1', firstName: 'Amina' });
        store1.setLanguage(1001, 'ru', { username: 'student1', firstName: 'Amina' });
        store1.appendMessage(1001, 'user', 'Кто декан IT факультета?');
        store1.appendMessage(1001, 'assistant', 'Декан — Асанова Бактыгул Унгарсиновна.');
        store1.close();

        // Simulate full process restart by opening a brand-new MemoryStorage instance
        const store2 = new MemoryStorage({ dbPath, defaultLang: 'kk' });
        assert.equal(store2.getLanguage(1001), 'ru');

        const recent = store2.getRecentMessages(1001, 20);
        assert.equal(store2.getMessageCount(1001), 2);
        assert.equal(recent.length, 2);
        assert.equal(recent[0].role, 'user');
        assert.equal(recent[0].content, 'Кто декан IT факультета?');
        assert.equal(recent[1].role, 'assistant');
        assert.equal(recent[1].content, 'Декан — Асанова Бактыгул Унгарсиновна.');
        store2.close();
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('MemoryStorage tracks overflow messages for rolling summarization and preserves language on clear', () => {
    const store = new MemoryStorage({ dbPath: ':memory:', defaultLang: 'kk' });
    try {
        store.setLanguage('42', 'en');
        for (let i = 1; i <= 8; i += 1) {
            store.appendMessage('42', i % 2 === 1 ? 'user' : 'assistant', `msg-${i}`);
        }

        const recent = store.getRecentMessages('42', 4);
        assert.equal(store.getMessageCount('42'), 8);
        assert.deepEqual(
            recent.map((m) => m.content),
            ['msg-5', 'msg-6', 'msg-7', 'msg-8']
        );

        const overflow = store.getUnsummarizedOverflow('42', 4);
        assert.deepEqual(
            overflow.map((m) => m.content),
            ['msg-1', 'msg-2', 'msg-3', 'msg-4']
        );

        const watermark = overflow[overflow.length - 1].id;
        store.updateSummary('42', 'User asked msgs 1-4.', watermark);

        assert.equal(store.getUser('42').summary, 'User asked msgs 1-4.');
        assert.equal(store.getUnsummarizedOverflow('42', 4).length, 0);

        store.clearHistory('42');
        assert.equal(store.getLanguage('42'), 'en');
        assert.equal(store.getMessageCount('42'), 0);
        assert.equal(store.getUser('42').summary, '');
    } finally {
        store.close();
    }
});

test('MemoryStorage JSON fallback persists language and messages across reloads', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unibot-json-'));
    const dbPath = path.join(tmpDir, 'fallback.db');

    try {
        const store1 = new MemoryStorage({ dbPath, defaultLang: 'kk', forceJson: true });
        assert.equal(store1.backend, 'json');

        store1.setLanguage(777, 'en');
        store1.appendMessage(777, 'user', 'Hello');
        store1.appendMessage(777, 'assistant', 'Hi there!');
        store1.close();

        const store2 = new MemoryStorage({ dbPath, defaultLang: 'kk', forceJson: true });
        assert.equal(store2.getLanguage(777), 'en');
        const recent = store2.getRecentMessages(777, 10);
        assert.equal(recent.length, 2);
        assert.equal(recent[1].content, 'Hi there!');
        store2.close();
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});
