const fs = require('fs');
const path = require('path');

function loadNodeSqlite() {
    try {
        return require('node:sqlite');
    } catch {
        return null;
    }
}

/**
 * Persistent conversation and user-preference storage.
 * Uses Node's built-in `node:sqlite` when available and falls back to an
 * atomic JSON file store on older Node versions.
 */
class MemoryStorage {
    constructor(options = {}) {
        this.dbPath = options.dbPath || path.join(process.cwd(), 'data', 'bot.db');
        this.defaultLang = options.defaultLang || 'kk';
        this.backend = null;
        this.db = null;
        this.jsonState = null;

        const dir = path.dirname(this.dbPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        const sqlite = options.forceJson ? null : loadNodeSqlite();
        if (sqlite && typeof sqlite.DatabaseSync === 'function') {
            this._initSqlite(sqlite.DatabaseSync);
        } else {
            this._initJson();
        }
    }

    _initSqlite(DatabaseSync) {
        this.backend = 'sqlite';
        this.db = new DatabaseSync(this.dbPath);
        this.db.exec(`
            PRAGMA journal_mode = WAL;
            PRAGMA synchronous = NORMAL;

            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                username TEXT DEFAULT '',
                first_name TEXT DEFAULT '',
                language TEXT NOT NULL DEFAULT 'kk',
                summary TEXT NOT NULL DEFAULT '',
                summary_upto_id INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_messages_user_id_id
                ON messages (user_id, id);
        `);

        this._stmtGetUser = this.db.prepare(
            'SELECT user_id, username, first_name, language, summary, summary_upto_id, created_at, updated_at FROM users WHERE user_id = ?'
        );
        this._stmtInsertUser = this.db.prepare(`
            INSERT INTO users (user_id, username, first_name, language, summary, summary_upto_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, '', 0, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                username = COALESCE(NULLIF(excluded.username, ''), users.username),
                first_name = COALESCE(NULLIF(excluded.first_name, ''), users.first_name),
                updated_at = excluded.updated_at
        `);
        this._stmtSetLang = this.db.prepare(`
            INSERT INTO users (user_id, username, first_name, language, summary, summary_upto_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, '', 0, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                language = excluded.language,
                username = COALESCE(NULLIF(excluded.username, ''), users.username),
                first_name = COALESCE(NULLIF(excluded.first_name, ''), users.first_name),
                updated_at = excluded.updated_at
        `);
        this._stmtInsertMsg = this.db.prepare(
            'INSERT INTO messages (user_id, role, content, created_at) VALUES (?, ?, ?, ?)'
        );
        this._stmtRecentMsgs = this.db.prepare(`
            SELECT id, user_id, role, content, created_at
            FROM messages
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT ?
        `);
        this._stmtOverflowMsgs = this.db.prepare(`
            SELECT id, role, content, created_at
            FROM messages
            WHERE user_id = ?
              AND id > ?
              AND id NOT IN (
                  SELECT id FROM messages WHERE user_id = ? ORDER BY id DESC LIMIT ?
              )
            ORDER BY id ASC
        `);
        this._stmtUpdateSummary = this.db.prepare(
            'UPDATE users SET summary = ?, summary_upto_id = ?, updated_at = ? WHERE user_id = ?'
        );
        this._stmtCountMsgs = this.db.prepare(
            'SELECT COUNT(*) AS cnt FROM messages WHERE user_id = ?'
        );
        this._stmtDeleteMsgs = this.db.prepare(
            'DELETE FROM messages WHERE user_id = ?'
        );
        this._stmtResetSummary = this.db.prepare(
            "UPDATE users SET summary = '', summary_upto_id = 0, updated_at = ? WHERE user_id = ?"
        );
    }

    _initJson() {
        this.backend = 'json';
        if (this.dbPath.endsWith('.db')) {
            this.jsonPath = `${this.dbPath.slice(0, -3)}.json`;
        } else {
            this.jsonPath = `${this.dbPath}.json`;
        }

        if (fs.existsSync(this.jsonPath)) {
            const raw = fs.readFileSync(this.jsonPath, 'utf-8');
            this.jsonState = JSON.parse(raw);
        } else {
            this.jsonState = { nextMessageId: 1, users: {}, messages: [] };
            this._flushJson();
        }
    }

    _flushJson() {
        const tmpPath = `${this.jsonPath}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(this.jsonState, null, 2), 'utf-8');
        fs.renameSync(tmpPath, this.jsonPath);
    }

    _now() {
        return new Date().toISOString();
    }

    _normalizeUserRow(row) {
        if (!row) return null;
        return {
            userId: String(row.user_id),
            username: row.username || '',
            firstName: row.first_name || '',
            language: row.language || this.defaultLang,
            summary: row.summary || '',
            summaryUptoId: Number(row.summary_upto_id || 0),
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        };
    }

    getUser(userId) {
        const key = String(userId);
        if (this.backend === 'sqlite') {
            return this._normalizeUserRow(this._stmtGetUser.get(key));
        }
        const u = this.jsonState.users[key];
        return u ? { ...u } : null;
    }

    ensureUser(userId, meta = {}) {
        const key = String(userId);
        const now = this._now();
        const username = meta.username || '';
        const firstName = meta.firstName || '';
        const lang = meta.language || this.defaultLang;

        if (this.backend === 'sqlite') {
            this._stmtInsertUser.run(key, username, firstName, lang, now, now);
            return this.getUser(key);
        }

        const existing = this.jsonState.users[key];
        if (!existing) {
            this.jsonState.users[key] = {
                userId: key,
                username,
                firstName,
                language: lang,
                summary: '',
                summaryUptoId: 0,
                createdAt: now,
                updatedAt: now,
            };
        } else {
            if (username) existing.username = username;
            if (firstName) existing.firstName = firstName;
            existing.updatedAt = now;
        }
        this._flushJson();
        return { ...this.jsonState.users[key] };
    }

    getLanguage(userId) {
        const user = this.getUser(userId);
        return user ? user.language : this.defaultLang;
    }

    setLanguage(userId, language, meta = {}) {
        const key = String(userId);
        const now = this._now();
        const username = meta.username || '';
        const firstName = meta.firstName || '';

        if (this.backend === 'sqlite') {
            this._stmtSetLang.run(key, username, firstName, language, now, now);
            return this.getUser(key);
        }

        const existing = this.ensureUser(key, meta);
        this.jsonState.users[key] = {
            ...existing,
            language,
            username: username || existing.username,
            firstName: firstName || existing.firstName,
            updatedAt: now,
        };
        this._flushJson();
        return { ...this.jsonState.users[key] };
    }

    appendMessage(userId, role, content, meta = {}) {
        const key = String(userId);
        const now = this._now();
        this.ensureUser(key, meta);

        if (this.backend === 'sqlite') {
            const info = this._stmtInsertMsg.run(key, role, content, now);
            return {
                id: Number(info.lastInsertRowid),
                userId: key,
                role,
                content,
                createdAt: now,
            };
        }

        const id = this.jsonState.nextMessageId++;
        const msg = { id, userId: key, role, content, createdAt: now };
        this.jsonState.messages.push(msg);
        this._flushJson();
        return { ...msg };
    }

    getRecentMessages(userId, limit = 20) {
        const key = String(userId);
        if (limit <= 0) return [];

        if (this.backend === 'sqlite') {
            const rows = this._stmtRecentMsgs.all(key, limit);
            return rows.reverse().map((r) => ({
                id: Number(r.id),
                userId: String(r.user_id),
                role: r.role,
                content: r.content,
                createdAt: r.created_at,
            }));
        }

        const userMsgs = this.jsonState.messages.filter((m) => m.userId === key);
        return userMsgs.slice(-limit).map((m) => ({ ...m }));
    }

    getUnsummarizedOverflow(userId, keepRecentCount = 20) {
        const key = String(userId);
        const user = this.getUser(key);
        const summaryUptoId = user ? user.summaryUptoId : 0;

        if (this.backend === 'sqlite') {
            const rows = this._stmtOverflowMsgs.all(key, summaryUptoId, key, keepRecentCount);
            return rows.map((r) => ({
                id: Number(r.id),
                role: r.role,
                content: r.content,
                createdAt: r.created_at,
            }));
        }

        const userMsgs = this.jsonState.messages.filter((m) => m.userId === key);
        if (userMsgs.length <= keepRecentCount) return [];
        const older = userMsgs.slice(0, userMsgs.length - keepRecentCount);
        return older.filter((m) => m.id > summaryUptoId).map((m) => ({ ...m }));
    }

    updateSummary(userId, summary, summaryUptoId) {
        const key = String(userId);
        const now = this._now();
        this.ensureUser(key);

        if (this.backend === 'sqlite') {
            this._stmtUpdateSummary.run(summary, summaryUptoId, now, key);
            return;
        }

        this.jsonState.users[key].summary = summary;
        this.jsonState.users[key].summaryUptoId = summaryUptoId;
        this.jsonState.users[key].updatedAt = now;
        this._flushJson();
    }

    getMessageCount(userId) {
        const key = String(userId);
        if (this.backend === 'sqlite') {
            const row = this._stmtCountMsgs.get(key);
            return row ? Number(row.cnt) : 0;
        }
        return this.jsonState.messages.filter((m) => m.userId === key).length;
    }

    clearHistory(userId) {
        const key = String(userId);
        const now = this._now();

        if (this.backend === 'sqlite') {
            this._stmtDeleteMsgs.run(key);
            this._stmtResetSummary.run(now, key);
            return;
        }

        this.jsonState.messages = this.jsonState.messages.filter((m) => m.userId !== key);
        if (this.jsonState.users[key]) {
            this.jsonState.users[key].summary = '';
            this.jsonState.users[key].summaryUptoId = 0;
            this.jsonState.users[key].updatedAt = now;
        }
        this._flushJson();
    }

    close() {
        if (this.db) {
            this.db.close();
            this.db = null;
        }
    }
}

module.exports = { MemoryStorage };
