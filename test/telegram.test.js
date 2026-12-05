const test = require('node:test');
const assert = require('node:assert/strict');
const {
    markdownToTelegramHtml,
    splitMessage,
    editOrReplyFormatted,
    createResponseStreamer,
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

test('createResponseStreamer streams via sendMessageDraft in private chats and finalizes with reply', async () => {
    const apiCalls = [];
    const replies = [];
    let time = 1000;

    const mockCtx = {
        chat: { id: 777, type: 'private' },
        message: { message_id: 10 },
        sendChatAction: async () => {},
        reply: async (text, extra) => {
            replies.push({ text, extra });
            return { message_id: 200 };
        },
        telegram: {
            callApi: async (method, payload) => {
                apiCalls.push({ method, payload });
                return true;
            },
        },
    };

    const streamer = createResponseStreamer(mockCtx, {
        thinkingText: 'Ойланудамын...',
        minIntervalMs: 100,
        minCharDelta: 5,
        nowFn: () => time,
    });

    await streamer.start();
    assert.equal(streamer.mode, 'draft');
    assert.equal(apiCalls.length, 1);
    assert.equal(apiCalls[0].method, 'sendMessageDraft');
    assert.ok(apiCalls[0].payload.draft_id > 0);
    assert.equal(apiCalls[0].payload.text, 'Ойланудамын...');

    time += 200;
    await streamer.push('Привет! ');
    time += 200;
    await streamer.push('Привет! Чем могу помочь?');
    assert.equal(apiCalls.length, 3);
    assert.equal(apiCalls[2].payload.draft_id, apiCalls[0].payload.draft_id);
    assert.equal(apiCalls[2].payload.text, 'Привет! Чем могу помочь?');

    await streamer.finish('**Привет!** Чем могу помочь?');
    assert.equal(replies.length, 1);
    assert.equal(replies[0].extra.parse_mode, 'HTML');
    assert.equal(replies[0].text, '<b>Привет!</b> Чем могу помочь?');
});

test('createResponseStreamer falls back to editMessageText if sendMessageDraft fails', async () => {
    const replies = [];
    const edits = [];
    let time = 1000;

    const mockCtx = {
        chat: { id: 888, type: 'private' },
        sendChatAction: async () => {},
        reply: async (text) => {
            replies.push(text);
            return { message_id: 500 };
        },
        telegram: {
            callApi: async () => {
                throw new Error('400: Bad Request: method sendMessageDraft not supported');
            },
            editMessageText: async (_chatId, msgId, _inlineId, text, extra) => {
                edits.push({ msgId, text, extra });
            },
        },
    };

    const streamer = createResponseStreamer(mockCtx, {
        thinkingText: 'Думаю...',
        minIntervalMs: 100,
        minCharDelta: 5,
        nowFn: () => time,
    });

    await streamer.start();
    assert.equal(streamer.mode, 'edit');
    assert.deepEqual(replies, ['Думаю...']);

    time += 200;
    await streamer.push('Ответ готов на 100%');
    await streamer.finish('**Ответ** готов!');

    assert.ok(edits.length >= 1);
    const lastEdit = edits[edits.length - 1];
    assert.equal(lastEdit.text, '<b>Ответ</b> готов!');
    assert.equal(lastEdit.extra.parse_mode, 'HTML');
});
