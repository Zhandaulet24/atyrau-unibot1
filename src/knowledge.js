const fs = require('fs');

class KnowledgeBase {
    constructor(filePath) {
        this.filePath = filePath;
        this.content = '';
        this.loadedAt = null;
        this.reload();
    }

    reload() {
        if (!fs.existsSync(this.filePath)) {
            throw new Error(`Knowledge base file not found: ${this.filePath}`);
        }
        this.content = fs.readFileSync(this.filePath, 'utf-8').trim();
        this.loadedAt = new Date();
        return this.content;
    }

    getContent() {
        return this.content;
    }
}

module.exports = { KnowledgeBase };
