const path = require('path');

function loadConfig(env = process.env) {
    const adminIds = (env.ADMIN_IDS || '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean);

    const maxContextMessages = Number.parseInt(env.MAX_CONTEXT_MESSAGES || '20', 10);
    const maxContextChars = Number.parseInt(env.MAX_CONTEXT_CHARS || '12000', 10);

    return {
        botToken: env.BOT_TOKEN || '',
        groqApiKey: env.GROQ_API_KEY || '',
        groqModel: env.GROQ_MODEL || 'openai/gpt-oss-120b',
        groqFallbackModel: env.GROQ_FALLBACK_MODEL || 'llama-3.3-70b-versatile',
        knowledgeFile: env.KNOWLEDGE_FILE || path.join(process.cwd(), 'system.txt'),
        dbPath: env.DB_PATH || path.join(process.cwd(), 'data', 'bot.db'),
        defaultLang: ['kk', 'ru', 'en'].includes(env.DEFAULT_LANG) ? env.DEFAULT_LANG : 'kk',
        maxContextMessages: Number.isFinite(maxContextMessages) && maxContextMessages > 0 ? maxContextMessages : 20,
        maxContextChars: Number.isFinite(maxContextChars) && maxContextChars > 1000 ? maxContextChars : 12000,
        summarizeBatchThreshold: Number.parseInt(env.SUMMARIZE_BATCH_THRESHOLD || '6', 10) || 6,
        adminIds,
    };
}

function validateConfig(config) {
    const missing = [];
    if (!config.botToken) missing.push('BOT_TOKEN');
    if (!config.groqApiKey) missing.push('GROQ_API_KEY');
    if (missing.length > 0) {
        throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }
}

module.exports = { loadConfig, validateConfig };
