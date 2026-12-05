const test = require('node:test');
const assert = require('node:assert/strict');
const {
    markdownToTelegramHtml,
    splitMessage,
    editOrReplyFormatted,
} = require('../src/utils/telegram');

test('markdownToTelegramHtml preserves email and social handle underscores safely', () => {
    const input =
        '**Контакты:** пишите на s.aimuratov@asu.edu.kz или @gum_oner_fakultety.\n' +
        'Подробнее на [сайте](https://atyrau.edu.kz/ru) — `249-кабинет` *обязательно* <tag>.';

    const html = markdownToTelegramHtml(input);
    assert.ok(html.includes('<b>Контакты:</b>'));
    assert.ok(html.includes('s.aimuratov@asu.edu.kz'));
    assert.ok(html.includes('@gum_oner_fakultety'));
    assert.ok(html.includes('<a href="https://atyrau.edu.kz/ru">сайте</a>'));
    assert.ok(html.includes('<code>249-кабинет</code>'));
    assert.ok(html.includes('<i>обязательно</i>'));
    assert.ok(html.includes('&lt;tag&gt;'));
});

test('splitMessage splits long text into chunks within maxLength', () => {
    const paragraph = 'Атырау университеті туралы ақпарат. '.repeat(40);
    const longText = `${paragraph}\n\n${paragraph}\n\n${paragraph}`;
    const chunks = splitMessage(longText, 1200);

    assert.ok(chunks.length >= 3);
    for (const chunk of chunks) {
        assert.ok(chunk.length <= 1200);
    }
});

test('editOrReplyFormatted falls back to plain text if Telegram rejects HTML', async () => {
    const editedCalls = [];
    const mockCtx = {
        chat: { id: 123 },
        telegram: {
            editMessageText: async (_chatId, _msgId, _inlineId, text, extra) => {
                editedCalls.push({ text, extra });
                if (extra && extra.parse_mode === 'HTML') {
                    throw new Error('400: Bad Request: can\'t parse entities');
                }
            },
        },
        reply: async () => {},
    };

    await editOrReplyFormatted(mockCtx, 999, '**Hello** s.aimuratov@asu.edu.kz');
    assert.equal(editedCalls.length, 2);
    assert.equal(editedCalls[0].extra.parse_mode, 'HTML');
    assert.equal(editedCalls[1].extra.parse_mode, undefined);
});
