require('dotenv').config({ quiet: true });
const Groq = require('groq-sdk');
const { loadConfig, validateConfig } = require('./src/config');
const { MemoryStorage } = require('./src/storage');
const { KnowledgeBase } = require('./src/knowledge');
const { AssistantService } = require('./src/ai');
const { createBot, registerBotCommands } = require('./src/bot');

async function main() {
    const config = loadConfig();
    validateConfig(config);

    const knowledgeBase = new KnowledgeBase(config.knowledgeFile);
    const storage = new MemoryStorage({
        dbPath: config.dbPath,
        defaultLang: config.defaultLang,
    });
    const groqClient = new Groq({ apiKey: config.groqApiKey });
    const assistant = new AssistantService({
        groqClient,
        storage,
        knowledgeBase,
        config,
    });

    const bot = createBot({ config, storage, knowledgeBase, assistant });

    const shutdown = (signal) => {
        console.log(`Received ${signal}. Stopping bot and closing storage...`);
        bot.stop(signal);
        storage.close();
    };

    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));

    await registerBotCommands(bot);
    await bot.launch();
    console.log(
        `🤖 Atyrau University AI Bot started (model=${config.groqModel}, storage=${storage.backend}, db=${config.dbPath})`
    );
}

main().catch((err) => {
    console.error('❌ Fatal startup error:', err.message || err);
    process.exit(1);
});
