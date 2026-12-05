const TELEGRAM_MAX_LENGTH = 3600;
const DRAFT_MAX_LENGTH = 4096;

let draftCounter = 0;

function generateDraftId() {
    draftCounter = (draftCounter % 2147483646) + 1;
    return draftCounter;
}

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/**
 * Converts common LLM Markdown into safe Telegram HTML while preserving
 * underscores inside emails, usernames, and URLs.
 */
function markdownToTelegramHtml(input) {
    if (!input) return '';

    const placeholders = [];
    const stash = (html) => {
        const token = `\u0000TG${placeholders.length}\u0000`;
        placeholders.push(html);
        return token;
    };

    let text = String(input);

    // 1. Stash fenced code blocks
    text = text.replace(/```(?:[\w+-]*)\n?([\s\S]*?)```/g, (_, code) =>
        stash(`<pre><code>${escapeHtml(code.trimEnd())}</code></pre>`)
    );

    // 2. Stash inline code
    text = text.replace(/`([^`\n]+)`/g, (_, code) =>
        stash(`<code>${escapeHtml(code)}</code>`)
    );

    // 3. Stash markdown links [label](https://...)
    text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) =>
        stash(`<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`)
    );

    // 4. Escape remaining HTML characters
    text = escapeHtml(text);

    // 5. Convert markdown headings (# Title) to bold lines
    text = text.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>');

    // 6. Bold **text**
    text = text.replace(/\*\*([^\n*](?:[\s\S]*?[^\n*])?)\*\*/g, '<b>$1</b>');

    // 7. Italic *text* (avoid bullet lists starting with "* ")
    text = text.replace(/(^|[^\w*])\*([^\s*](?:[^\n*]*[^\s*])?)\*(?=[^\w*]|$)/gm, '$1<i>$2</i>');

    // 8. Restore stashed HTML blocks
    text = text.replace(/\u0000TG(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] || '');

    return text;
}

function splitMessage(text, maxLength = TELEGRAM_MAX_LENGTH) {
    const str = String(text || '');
    if (str.length <= maxLength) return [str];

    const chunks = [];
    let remaining = str;

    while (remaining.length > maxLength) {
        let splitIdx = remaining.lastIndexOf('\n\n', maxLength);
        if (splitIdx < Math.floor(maxLength * 0.4)) {
            splitIdx = remaining.lastIndexOf('\n', maxLength);
        }
        if (splitIdx < Math.floor(maxLength * 0.4)) {
            splitIdx = remaining.lastIndexOf(' ', maxLength);
        }
        if (splitIdx <= 0) {
            splitIdx = maxLength;
        }

        chunks.push(remaining.slice(0, splitIdx).trimEnd());
        remaining = remaining.slice(splitIdx).trimStart();
    }

    if (remaining.length > 0) {
        chunks.push(remaining);
    }

    return chunks;
}

async function sendFormattedReply(ctx, rawText) {
    const chunks = splitMessage(rawText);
    for (const plain of chunks) {
        const html = markdownToTelegramHtml(plain);
        try {
            await ctx.reply(html, {
                parse_mode: 'HTML',
                disable_web_page_preview: true,
            });
        } catch {
            await ctx.reply(plain, {
                disable_web_page_preview: true,
            });
        }
    }
}

async function editOrReplyFormatted(ctx, messageId, rawText) {
    const chunks = splitMessage(rawText);

    for (let i = 0; i < chunks.length; i += 1) {
        const plain = chunks[i];
        const html = markdownToTelegramHtml(plain);

        if (i === 0 && messageId) {
            try {
                await ctx.telegram.editMessageText(ctx.chat.id, messageId, null, html, {
                    parse_mode: 'HTML',
                    disable_web_page_preview: true,
                });
            } catch {
                await ctx.telegram.editMessageText(ctx.chat.id, messageId, null, plain, {
                    disable_web_page_preview: true,
                });
            }
        } else {
            try {
                await ctx.reply(html, {
                    parse_mode: 'HTML',
                    disable_web_page_preview: true,
                });
            } catch {
                await ctx.reply(plain, {
                    disable_web_page_preview: true,
                });
            }
        }
    }
}

function formatDraftPreview(text, maxLength = DRAFT_MAX_LENGTH) {
    const str = String(text || '');
    if (str.length <= maxLength) return str;
    return `${str.slice(0, maxLength - 3)}...`;
}

async function sendMessageDraft(ctx, draftId, text) {
    const payload = {
        chat_id: ctx.chat.id,
        draft_id: draftId,
        text: formatDraftPreview(text),
    };

    const threadId = ctx.message?.message_thread_id;
    if (threadId) {
        payload.message_thread_id = threadId;
    }

    return ctx.telegram.callApi('sendMessageDraft', payload);
}

/**
 * Streams live AI generation to Telegram:
 * - In private chats, uses Telegram Bot API `sendMessageDraft` for native animated typing drafts,
 *   then sends the finalized formatted `sendMessage` reply.
 * - Automatically falls back to placeholder + `editMessageText` in group chats or if `sendMessageDraft` fails.
 */
function createResponseStreamer(
    ctx,
    {
        thinkingText = 'Thinking...',
        errorText = 'Error',
        minIntervalMs = 300,
        minCharDelta = 32,
        nowFn = Date.now,
    } = {}
) {
    const canTryDraft =
        ctx.chat?.type === 'private' && typeof ctx.telegram?.callApi === 'function';

    let mode = canTryDraft ? 'draft' : 'edit';
    const draftId = generateDraftId();
    let placeholderMsg = null;
    let lastSentAt = 0;
    let lastSentLen = 0;
    let lastSentText = '';

    async function fallbackToEdit(initialText) {
        mode = 'edit';
        if (!placeholderMsg) {
            placeholderMsg = await ctx.reply(initialText);
            lastSentText = initialText;
            lastSentLen = initialText.length;
            lastSentAt = nowFn();
        }
    }

    return {
        get mode() {
            return mode;
        },
        get draftId() {
            return draftId;
        },
        async start() {
            if (typeof ctx.sendChatAction === 'function') {
                await ctx.sendChatAction('typing').catch(() => {});
            }

            if (mode === 'draft') {
                try {
                    await sendMessageDraft(ctx, draftId, thinkingText);
                    lastSentAt = nowFn();
                    lastSentText = thinkingText;
                    lastSentLen = 0;
                    return;
                } catch {
                    await fallbackToEdit(thinkingText);
                    return;
                }
            }

            await fallbackToEdit(thinkingText);
        },

        async push(currentText) {
            const text = String(currentText || '');
            if (!text || text === lastSentText) return;

            const now = nowFn();
            const isFirstRealChunk = lastSentLen === 0;
            if (
                !isFirstRealChunk &&
                (now - lastSentAt < minIntervalMs || text.length - lastSentLen < minCharDelta)
            ) {
                return;
            }

            if (mode === 'draft') {
                try {
                    await sendMessageDraft(ctx, draftId, text);
                    lastSentAt = now;
                    lastSentLen = text.length;
                    lastSentText = text;
                    return;
                } catch {
                    // If draft fails mid-stream, fall back cleanly to editable message
                    try {
                        await fallbackToEdit(formatDraftPreview(text));
                    } catch {
                        // Ignore transient edit errors during streaming; finish() will deliver full reply
                    }
                    return;
                }
            }

            if (placeholderMsg) {
                const preview = formatDraftPreview(text);
                if (preview === lastSentText) return;
                try {
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        placeholderMsg.message_id,
                        null,
                        preview,
                        { disable_web_page_preview: true }
                    );
                    lastSentAt = now;
                    lastSentLen = text.length;
                    lastSentText = preview;
                } catch {
                    // Ignore transient rate-limit / message-not-modified errors while streaming
                }
            }
        },

        async finish(finalText) {
            if (mode === 'draft') {
                await sendFormattedReply(ctx, finalText);
                return;
            }
            if (placeholderMsg) {
                await editOrReplyFormatted(ctx, placeholderMsg.message_id, finalText);
            } else {
                await sendFormattedReply(ctx, finalText);
            }
        },

        async fail(message) {
            const errMsg = message || errorText;
            if (mode === 'edit' && placeholderMsg) {
                try {
                    await ctx.telegram.editMessageText(
                        ctx.chat.id,
                        placeholderMsg.message_id,
                        null,
                        errMsg
                    );
                    return;
                } catch {
                    // Fall through to normal reply
                }
            }
            await ctx.reply(errMsg).catch(() => {});
        },
    };
}

module.exports = {
    TELEGRAM_MAX_LENGTH,
    DRAFT_MAX_LENGTH,
    generateDraftId,
    escapeHtml,
    markdownToTelegramHtml,
    splitMessage,
    sendFormattedReply,
    editOrReplyFormatted,
    sendMessageDraft,
    createResponseStreamer,
};
