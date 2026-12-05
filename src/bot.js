const { Telegraf } = require('telegraf');
const {
    getLocale,
    getAllMenuLabels,
    getMainKeyboard,
    getInlineLangKeyboard,
} = require('./i18n');
const { editOrReplyFormatted } = require('./utils/telegram');

function getUserMeta(ctx) {
    return {
        username: ctx.from?.username || '',
        firstName: ctx.from?.first_name || '',
    };
}

function createBot({ config, storage, knowledgeBase, assistant, logger = console }) {
    const bot = new Telegraf(config.botToken);
    const inFlightUsers = new Set();

    bot.catch((err, ctx) => {
        logger.error(`Telegraf error for update ${ctx?.updateType}:`, err);
    });

    bot.start(async (ctx) => {
        const meta = getUserMeta(ctx);
        const user = storage.ensureUser(ctx.from.id, meta);
        const lang = user.language || config.defaultLang;
        await ctx.reply(getLocale(lang).start, getMainKeyboard(lang));
    });

    bot.help(async (ctx) => {
        const user = storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        const lang = user.language || config.defaultLang;
        await ctx.reply(getLocale(lang).help, getMainKeyboard(lang));
    });

    bot.command('language', async (ctx) => {
        storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        await ctx.reply(
            'Тілді таңдаңыз / Выберите язык / Choose language:',
            getInlineLangKeyboard()
        );
    });

    bot.command(['reset', 'clear'], async (ctx) => {
        const user = storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        const lang = user.language || config.defaultLang;
        storage.clearHistory(ctx.from.id);
        await ctx.reply(getLocale(lang).reset, getMainKeyboard(lang));
    });

    bot.command('history', async (ctx) => {
        const user = storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        const lang = user.language || config.defaultLang;
        const count = storage.getMessageCount(ctx.from.id);
        await ctx.reply(getLocale(lang).history_status(count, Boolean(user.summary)));
    });

    bot.command('reload', async (ctx) => {
        const user = storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        const lang = user.language || config.defaultLang;
        const locale = getLocale(lang);

        if (!config.adminIds.includes(String(ctx.from.id))) {
            await ctx.reply(locale.reload_forbidden);
            return;
        }

        knowledgeBase.reload();
        await ctx.reply(locale.reload_ok);
    });

    bot.action(/lang_(kk|ru|en)/, async (ctx) => {
        const langCode = ctx.match[1];
        storage.setLanguage(ctx.from.id, langCode, getUserMeta(ctx));
        const locale = getLocale(langCode);

        try {
            await ctx.editMessageText(locale.lang_selected);
        } catch {
            // Message may already be modified or too old; continue smoothly.
        }
        await ctx.reply(locale.start, getMainKeyboard(langCode));
        await ctx.answerCbQuery();
    });

    bot.hears(getAllMenuLabels('lang'), async (ctx) => {
        storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        await ctx.reply(
            'Тілді таңдаңыз / Выберите язык / Choose language:',
            getInlineLangKeyboard()
        );
    });

    bot.hears(getAllMenuLabels('clear'), async (ctx) => {
        const user = storage.ensureUser(ctx.from.id, getUserMeta(ctx));
        const lang = user.language || config.defaultLang;
        storage.clearHistory(ctx.from.id);
        await ctx.reply(getLocale(lang).reset, getMainKeyboard(lang));
    });

    const staticKeys = ['programs', 'dates', 'price', 'contact'];
    for (const key of staticKeys) {
        bot.hears(getAllMenuLabels(key), async (ctx) => {
            const meta = getUserMeta(ctx);
            const user = storage.ensureUser(ctx.from.id, meta);
            const lang = user.language || config.defaultLang;
            const replyText = getLocale(lang).staticReplies[key];

            assistant.recordStaticTurn(ctx.from.id, ctx.message.text, replyText, meta);
            await ctx.reply(replyText, { disable_web_page_preview: true });
        });
    }

    bot.on('text', async (ctx) => {
        const text = (ctx.message.text || '').trim();
        if (!text || text.startsWith('/')) return;

        const userId = String(ctx.from.id);
        const meta = getUserMeta(ctx);
        const user = storage.ensureUser(userId, meta);
        const lang = user.language || config.defaultLang;
        const locale = getLocale(lang);

        if (inFlightUsers.has(userId)) {
            await ctx.reply(locale.busy);
            return;
        }

        inFlightUsers.add(userId);
        logger.log(
            `[${new Date().toISOString()}] user=${userId} (@${meta.username || 'unknown'}) lang=${lang}: ${text}`
        );

        let waitMsg = null;
        try {
            waitMsg = await ctx.reply(locale.thinking);
            await ctx.sendChatAction('typing');

            const answer = await assistant.answer(userId, text, meta);
            await editOrReplyFormatted(ctx, waitMsg.message_id, answer);
        } catch (error) {
            logger.error(`Failed to process message for user ${userId}:`, error);
            if (waitMsg) {
                try {
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        waitMsg.message_id,
                        null,
                        locale.error
                    );
                } catch {
                    await ctx.reply(locale.error).catch(() => {});
                }
            } else {
                await ctx.reply(locale.error).catch(() => {});
            }
        } finally {
            inFlightUsers.delete(userId);
        }
    });

    return bot;
}

async function registerBotCommands(bot) {
    try {
        await bot.telegram.setMyCommands([
            { command: 'start', description: 'Негізгі мәзір / Главное меню / Main menu' },
            { command: 'help', description: 'Анықтама / Справка / Help' },
            { command: 'language', description: 'Тілді өзгерту / Сменить язык / Change language' },
            { command: 'history', description: 'Диалог жады / Память диалога / History status' },
            { command: 'reset', description: 'Диалогты тазалау / Очистить диалог / Reset dialog' },
        ]);
    } catch {
        // Non-fatal if offline or bot token is mocked
    }
}

module.exports = { createBot, registerBotCommands };
