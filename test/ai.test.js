const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { MemoryStorage } = require('../src/storage');
const { KnowledgeBase } = require('../src/knowledge');
const { AssistantService } = require('../src/ai');

function createTestConfig(overrides = {}) {
    return {
        groqModel: 'openai/gpt-oss-120b',
        groqFallbackModel: 'llama-3.3-70b-versatile',
        defaultLang: 'ru',
        maxContextMessages: 6,
        maxContextChars: 12000,
        summarizeBatchThreshold: 4,
        ...overrides,
    };
}

test('AssistantService sends prior dialogue history on follow-up turns', async () => {
    const storage = new MemoryStorage({ dbPath: ':memory:', defaultLang: 'ru' });
    const knowledgeBase = new KnowledgeBase(path.resolve(__dirname, '..', 'system.txt'));
    const capturedCalls = [];

    const groqClient = {
        chat: {
            completions: {
                async create(payload) {
                    capturedCalls.push(payload);
                    if (capturedCalls.length === 1) {
                        return { choices: [{ message: { content: 'Декан факультета — Асанова Б.У.' } }] };
                    }
                    return { choices: [{ message: { content: 'Её номер: +7 (778) 171-76-99, каб. 309.' } }] };
                },
            },
        },
    };

    try {
        const assistant = new AssistantService({
            groqClient,
            storage,
            knowledgeBase,
            config: createTestConfig(),
        });

        const first = await assistant.answer(55, 'Кто декан IT факультета?');
        assert.match(first, /Асанова/);

        const second = await assistant.answer(55, 'А какой у неё телефон?');
        assert.match(second, /171-76-99/);

        assert.equal(capturedCalls.length, 2);
        const secondMessages = capturedCalls[1].messages;
        assert.equal(secondMessages[0].role, 'system');
        assert.equal(secondMessages[1].role, 'user');
        assert.equal(secondMessages[1].content, 'Кто декан IT факультета?');
        assert.equal(secondMessages[2].role, 'assistant');
        assert.equal(secondMessages[2].content, 'Декан факультета — Асанова Б.У.');
        assert.equal(secondMessages[3].role, 'user');
        assert.equal(secondMessages[3].content, 'А какой у неё телефон?');
    } finally {
        storage.close();
    }
});

test('AssistantService summarizes overflow turns and falls back on primary model failure', async () => {
    const storage = new MemoryStorage({ dbPath: ':memory:', defaultLang: 'ru' });
    const knowledgeBase = new KnowledgeBase(path.resolve(__dirname, '..', 'system.txt'));
    const modelsUsed = [];
    let sawSummaryInSystem = false;

    const groqClient = {
        chat: {
            completions: {
                async create(payload) {
                    modelsUsed.push(payload.model);
                    const isSummaryCall = payload.messages[0].content.includes('concise long-term memory');
                    if (isSummaryCall) {
                        return { choices: [{ message: { content: '- User is interested in IT faculty.' } }] };
                    }
                    if (payload.model === 'openai/gpt-oss-120b') {
                        throw new Error('rate limit');
                    }
                    sawSummaryInSystem = payload.messages[0].content.includes('User is interested in IT faculty.');
                    return { choices: [{ message: { content: 'Fallback response with context.' } }] };
                },
            },
        },
    };

    try {
        // Seed 10 messages; maxContextMessages=4 leaves 6 overflow messages (>= threshold 4)
        for (let i = 1; i <= 10; i += 1) {
            storage.appendMessage(99, i % 2 === 1 ? 'user' : 'assistant', `turn-${i}`);
        }

        const assistant = new AssistantService({
            groqClient,
            storage,
            knowledgeBase,
            config: createTestConfig({ maxContextMessages: 4, summarizeBatchThreshold: 4 }),
            logger: { warn() {}, log() {}, error() {} },
        });

        const reply = await assistant.answer(99, 'Повтори что мы обсуждали?');
        assert.equal(reply, 'Fallback response with context.');
        assert.equal(sawSummaryInSystem, true);
        assert.ok(modelsUsed.includes('llama-3.3-70b-versatile'));
    } finally {
        storage.close();
    }
});

test('AssistantService streams token deltas via onUpdate and saves final answer', async () => {
    const storage = new MemoryStorage({ dbPath: ':memory:', defaultLang: 'ru' });
    const knowledgeBase = new KnowledgeBase(path.resolve(__dirname, '..', 'system.txt'));
    const updates = [];

    const groqClient = {
        chat: {
            completions: {
                async create(payload) {
                    assert.equal(payload.stream, true);
                    async function* chunkStream() {
                        yield { choices: [{ delta: { content: 'Привет, ' } }] };
                        yield { choices: [{ delta: { content: 'студент!' } }] };
                    }
                    return chunkStream();
                },
            },
        },
    };

    try {
        const assistant = new AssistantService({
            groqClient,
            storage,
            knowledgeBase,
            config: createTestConfig(),
        });

        const answer = await assistant.answer(
            123,
            'Салем!',
            {},
            {
                onUpdate: async (partial) => {
                    updates.push(partial);
                },
            }
        );

        assert.equal(answer, 'Привет, студент!');
        assert.deepEqual(updates, ['Привет, ', 'Привет, студент!']);
        assert.equal(storage.getMessageCount(123), 2);
    } finally {
        storage.close();
    }
});
