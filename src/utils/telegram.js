const TELEGRAM_MAX_LENGTH = 3600;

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

module.exports = {
    TELEGRAM_MAX_LENGTH,
    escapeHtml,
    markdownToTelegramHtml,
    splitMessage,
    editOrReplyFormatted,
};
