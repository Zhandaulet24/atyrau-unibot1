const { getLocale } = require('./i18n');

class AssistantService {
    constructor({ groqClient, storage, knowledgeBase, config, logger = console }) {
        this.groq = groqClient;
        this.storage = storage;
        this.knowledgeBase = knowledgeBase;
        this.config = config;
        this.logger = logger;
    }

    buildSystemPrompt(lang, summary = '') {
        const locale = getLocale(lang);
        const parts = [
            this.knowledgeBase.getContent(),
            '',
            '# RUNTIME INSTRUCTIONS',
            `- User interface language preference: "${lang}" (${locale.name}).`,
            '- Reply in the language of the user’s latest message; if unclear, use the interface language preference.',
            `- If the knowledge base does not contain the requested fact, do not guess. Politely explain that it is unavailable and direct the user appropriately (fallback hint: "${locale.no_info}").`,
        ];

        if (summary && summary.trim()) {
            parts.push(
                '',
                '# EARLIER CONVERSATION SUMMARY',
                '<conversation_summary>',
                summary.trim(),
                '</conversation_summary>'
            );
        }

        return parts.join('\n');
    }

    trimMessagesByChars(messages, maxChars) {
        if (!Array.isArray(messages) || messages.length === 0) return [];
        const selected = [];
        let totalChars = 0;

        for (let i = messages.length - 1; i >= 0; i -= 1) {
            const msg = messages[i];
            const len = (msg.content || '').length;
            if (selected.length > 0 && totalChars + len > maxChars) {
                break;
            }
            selected.push({ role: msg.role, content: msg.content });
            totalChars += len;
        }

        return selected.reverse();
    }

    async _createCompletion(messages, options = {}) {
        const primaryModel = this.config.groqModel;
        const fallbackModel = this.config.groqFallbackModel;
        const payload = {
            messages,
            model: primaryModel,
            temperature: options.temperature ?? 0.3,
            max_tokens: options.maxTokens ?? 2048,
            ...(options.stream ? { stream: true } : {}),
        };

        try {
            return await this.groq.chat.completions.create(payload);
        } catch (primaryErr) {
            if (fallbackModel && fallbackModel !== primaryModel) {
                this.logger.warn(
                    `Primary Groq model "${primaryModel}" failed (${primaryErr.message}). Falling back to "${fallbackModel}".`
                );
                return await this.groq.chat.completions.create({
                    ...payload,
                    model: fallbackModel,
                });
            }
            throw primaryErr;
        }
    }

    async _consumeCompletionStream(messages, onUpdate, options = {}) {
        const runWithModel = async (model) => {
            const response = await this.groq.chat.completions.create({
                messages,
                model,
                temperature: options.temperature ?? 0.3,
                max_tokens: options.maxTokens ?? 2048,
                stream: true,
            });

            if (response && typeof response[Symbol.asyncIterator] === 'function') {
                let fullText = '';
                for await (const chunk of response) {
                    const delta = chunk?.choices?.[0]?.delta?.content || '';
                    if (!delta) continue;
                    fullText += delta;
                    if (typeof onUpdate === 'function') {
                        await onUpdate(fullText, delta);
                    }
                }
                return fullText.trim();
            }

            const nonStreamText = response?.choices?.[0]?.message?.content?.trim() || '';
            if (nonStreamText && typeof onUpdate === 'function') {
                await onUpdate(nonStreamText, nonStreamText);
            }
            return nonStreamText;
        };

        const primaryModel = this.config.groqModel;
        const fallbackModel = this.config.groqFallbackModel;

        try {
            return await runWithModel(primaryModel);
        } catch (primaryErr) {
            if (fallbackModel && fallbackModel !== primaryModel) {
                this.logger.warn(
                    `Primary Groq stream "${primaryModel}" failed (${primaryErr.message}). Falling back to "${fallbackModel}".`
                );
                return await runWithModel(fallbackModel);
            }
            throw primaryErr;
        }
    }

    async maybeSummarizeOverflow(userId) {
        const overflow = this.storage.getUnsummarizedOverflow(
            userId,
            this.config.maxContextMessages
        );

        if (overflow.length < this.config.summarizeBatchThreshold) {
            return;
        }

        const user = this.storage.getUser(userId);
        const existingSummary = user?.summary || '';
        const transcript = overflow
            .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
            .join('\n');

        const summaryPrompt = [
            {
                role: 'system',
                content:
                    'You maintain concise long-term memory for a university Telegram assistant. ' +
                    'Merge the existing summary (if any) with the new dialogue turns into a brief, factual summary (max 150 words). ' +
                    'Preserve user details (name, faculty, degree level, language, preferences) and key topics/questions resolved. ' +
                    'Do not invent anything.',
            },
            {
                role: 'user',
                content:
                    `Existing summary:\n${existingSummary || '(none)'}\n\n` +
                    `New turns to fold into summary:\n${transcript}`,
            },
        ];

        try {
            const completion = await this._createCompletion(summaryPrompt, {
                temperature: 0.1,
                maxTokens: 400,
            });
            const newSummary = completion?.choices?.[0]?.message?.content?.trim();
            if (newSummary) {
                const lastId = overflow[overflow.length - 1].id;
                this.storage.updateSummary(userId, newSummary, lastId);
            }
        } catch (err) {
            this.logger.warn(`Failed to summarize overflow for user ${userId}: ${err.message}`);
        }
    }

    async _prepareMessages(userId, question, meta = {}) {
        const user = this.storage.ensureUser(userId, meta);
        const lang = user.language || this.config.defaultLang;

        await this.maybeSummarizeOverflow(userId);

        const freshUser = this.storage.getUser(userId);
        const recent = this.storage.getRecentMessages(userId, this.config.maxContextMessages);
        const history = this.trimMessagesByChars(recent, this.config.maxContextChars);

        const systemPrompt = this.buildSystemPrompt(lang, freshUser?.summary || '');
        return [
            { role: 'system', content: systemPrompt },
            ...history,
            { role: 'user', content: question },
        ];
    }

    async answer(userId, question, meta = {}, { onUpdate } = {}) {
        const messages = await this._prepareMessages(userId, question, meta);

        let answerText = '';
        if (typeof onUpdate === 'function') {
            answerText = await this._consumeCompletionStream(messages, onUpdate);
        } else {
            const completion = await this._createCompletion(messages);
            answerText = completion?.choices?.[0]?.message?.content?.trim() || '';
        }

        if (!answerText) {
            throw new Error('Groq API returned an empty response');
        }

        this.storage.appendMessage(userId, 'user', question, meta);
        this.storage.appendMessage(userId, 'assistant', answerText, meta);

        return answerText;
    }

    recordStaticTurn(userId, userText, assistantText, meta = {}) {
        this.storage.appendMessage(userId, 'user', userText, meta);
        this.storage.appendMessage(userId, 'assistant', assistantText, meta);
    }
}

module.exports = { AssistantService };
