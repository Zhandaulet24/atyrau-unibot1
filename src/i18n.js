const { Markup } = require('telegraf');

const SUPPORTED_LANGS = ['kk', 'ru', 'en'];

const LANG_DATA = {
    kk: {
        name: 'Қазақша',
        start: 'Сәлеметсіз бе! 👋 Мен — Халел Досмұхамедов атындағы Атырау университетінің AI-ассистентімін.\nСұрағыңызды жазыңыз немесе төмендегі мәзірден таңдаңыз:',
        help: 'Маған кез келген сұрақ қойыңыз, мен алдыңғы сөйлесуімізді есте сақтаймын 🧠\n\nМысалы:\n• Грантқа түсу үшін не істеу керек?\n• Platonus жүйесіне қалай кіремін?\n• Экономика факультетінің деканы кім?\n\nКомандалар:\n/start — Негізгі мәзір\n/help — Анықтама\n/language — Тілді өзгерту\n/history — Диалог статистикасы\n/reset — Диалог тарихын тазалау',
        thinking: 'Ойланудамын... 🧠',
        error: 'Кешіріңіз, жүйеде уақытша қате пайда болды. Сәл кейінірек қайталап көріңіз 🙏',
        no_info: 'Кешіріңіз, бұл сұрақ бойынша менде нақты ақпарат жоқ. Толығырақ ақпаратты университет канцеляриясынан (+7 (7122) 27-63-23) немесе факультетіңіздің деканатынан нақтылай аласыз.',
        reset: '🔄 Диалог тарихы тазаланды. Жаңа сұрақ қоя беріңіз!',
        lang_selected: '✅ Тіл орнатылды: Қазақша',
        busy: '⏳ Алдыңғы сұрағыңызға жауап дайындап жатырмын, сәл күте тұрыңыз...',
        history_status: (count, hasSummary) =>
            `💬 Сақталған хабарламалар саны: ${count}${hasSummary ? '\n📝 Ескі хабарламалардың қысқаша мазмұны сақталған.' : ''}\nТазалау үшін /reset басыңыз.`,
        reload_ok: '✅ Білім базасы сәтті жаңартылды.',
        reload_forbidden: '⛔ Бұл команда тек әкімшілерге арналған.',
        menu: {
            programs: '📚 Білім беру бағыттары',
            dates: '📅 Қабылдау мерзімі',
            price: '💰 Оқу ақысы',
            contact: '📞 Байланыс',
            clear: '🔄 Диалогты тазалау',
            lang: '🌐 Тілді өзгерту',
        },
        staticReplies: {
            programs:
                '📚 Университеттегі білім беру бағыттары:\n\n' +
                '• Педагогикалық ғылымдар\n' +
                '• Өнер және гуманитарлық ғылымдар\n' +
                '• Әлеуметтік ғылымдар, журналистика және ақпараттандыру\n' +
                '• Бизнес, басқару және құқық\n' +
                '• Жаратылыстану ғылымдары, математика және статистика\n' +
                '• Ақпараттық-коммуникациялық технологиялар\n' +
                '• Инженерлік, өңдеу және құрылыс салалары\n' +
                '• Ауыл шаруашылығы және биоресурстар\n' +
                '• Қызмет көрсету',
            dates:
                '📅 Құжаттарды қабылдау ағымдағы жылдың 20 маусымы мен 25 тамызы аралығында жүргізіледі.',
            price:
                '💰 Оқу ақысы (2025–2026 оқу жылы, мысалдар):\n\n' +
                '• Педагогикалық мамандықтар (6В017), IT, Математика, Физика, Стандартизация — 630 000 тг\n' +
                '• Гуманитарлық ғылымдар (6В023), Қолданбалы математика, Физик-зерттеуші — 560 000 тг\n' +
                '• Магистратура бағыттары — 660 000 тг\n\n' +
                'Басқа бағдарламалар бойынша нақты ақпарат: https://atyrau.edu.kz/ru',
            contact:
                '📞 Университет канцеляриясы және қабылдау:\n' +
                '📍 Атырау қ., Студенттер даңғылы, 1\n' +
                '☎️ +7 (7122) 27-63-23 (жалпы сұрақтар: 27-63-05, 27-63-21)\n' +
                '✉️ kense@asu.edu.kz',
        },
    },
    ru: {
        name: 'Русский',
        start: 'Здравствуйте! 👋 Я — AI-ассистент Атырауского университета имени Халела Досмухамедова.\nЗадайте свой вопрос или выберите пункт меню ниже:',
        help: 'Задавайте любые вопросы — я помню контекст нашего диалога даже после перезапуска 🧠\n\nПримеры:\n• Что нужно для поступления на грант?\n• Как войти в Platonus?\n• Кто декан факультета экономики и права?\n\nКоманды:\n/start — Главное меню\n/help — Справка\n/language — Сменить язык\n/history — Статистика диалога\n/reset — Очистить историю диалога',
        thinking: 'Думаю... 🧠',
        error: 'Извините, произошла временная ошибка. Попробуйте повторить запрос чуть позже 🙏',
        no_info: 'Извините, у меня нет точной информации по этому вопросу. Вы можете уточнить детали в канцелярии университета (+7 (7122) 27-63-23) или в деканате вашего факультета.',
        reset: '🔄 История диалога очищена. Можете начать новую тему!',
        lang_selected: '✅ Язык установлен: Русский',
        busy: '⏳ Я ещё готовлю ответ на ваше предыдущее сообщение, пожалуйста, подождите немного...',
        history_status: (count, hasSummary) =>
            `💬 Сообщений в памяти: ${count}${hasSummary ? '\n📝 Краткое содержание ранних сообщений также сохранено.' : ''}\nЧтобы очистить память, нажмите /reset.`,
        reload_ok: '✅ База знаний успешно перезагружена.',
        reload_forbidden: '⛔ Эта команда доступна только администраторам.',
        menu: {
            programs: '📚 Образовательные программы',
            dates: '📅 Сроки приёма',
            price: '💰 Стоимость обучения',
            contact: '📞 Контакты',
            clear: '🔄 Очистить диалог',
            lang: '🌐 Сменить язык',
        },
        staticReplies: {
            programs:
                '📚 Направления подготовки в университете:\n\n' +
                '• Педагогические науки\n' +
                '• Искусство и гуманитарные науки\n' +
                '• Социальные науки, журналистика и информация\n' +
                '• Бизнес, управление и право\n' +
                '• Естественные науки, математика и статистика\n' +
                '• Информационно-коммуникационные технологии\n' +
                '• Инженерные, обрабатывающие и строительные отрасли\n' +
                '• Сельское хозяйство и биоресурсы\n' +
                '• Услуги',
            dates:
                '📅 Приём документов осуществляется ежегодно с 20 июня по 25 августа.',
            price:
                '💰 Стоимость обучения (2025–2026 учебный год, основные направления):\n\n' +
                '• Педагогические специальности (6В017), IT, Математика, Физика, Стандартизация — 630 000 тг\n' +
                '• Гуманитарные науки (6В023), Прикладная математика, Физик-исследователь — 560 000 тг\n' +
                '• Направления магистратуры — 660 000 тг\n\n' +
                'Подробности по остальным программам: https://atyrau.edu.kz/ru',
            contact:
                '📞 Канцелярия и приёмная университета:\n' +
                '📍 г. Атырау, проспект Студенческий, 1\n' +
                '☎️ +7 (7122) 27-63-23 (общие вопросы: 27-63-05, 27-63-21)\n' +
                '✉️ kense@asu.edu.kz',
        },
    },
    en: {
        name: 'English',
        start: "Hello! 👋 I'm the AI Assistant of Khalel Dosmukhamedov Atyrau University.\nAsk me a question or choose an option from the menu below:",
        help: 'Ask me anything — I remember the context of our conversation across sessions 🧠\n\nExamples:\n• How do I apply for a state grant?\n• How can I log in to Platonus?\n• Who is the Dean of the Faculty of Economics and Law?\n\nCommands:\n/start — Main menu\n/help — Help\n/language — Change language\n/history — Conversation memory status\n/reset — Clear conversation history',
        thinking: 'Thinking... 🧠',
        error: 'Sorry, a temporary error occurred. Please try again shortly 🙏',
        no_info: "Sorry, I don't have specific information on that in my knowledge base. Please contact the university chancellery (+7 (7122) 27-63-23) or your faculty dean's office.",
        reset: '🔄 Conversation history cleared. Feel free to start a new topic!',
        lang_selected: '✅ Language set to: English',
        busy: '⏳ I am still finishing the reply to your previous message, please wait a moment...',
        history_status: (count, hasSummary) =>
            `💬 Messages saved in memory: ${count}${hasSummary ? '\n📝 A summary of earlier messages is also preserved.' : ''}\nUse /reset to clear your history.`,
        reload_ok: '✅ Knowledge base reloaded successfully.',
        reload_forbidden: '⛔ This command is restricted to administrators.',
        menu: {
            programs: '📚 Study Programs',
            dates: '📅 Admission Dates',
            price: '💰 Tuition Fee',
            contact: '📞 Contacts',
            clear: '🔄 Reset Dialog',
            lang: '🌐 Change Language',
        },
        staticReplies: {
            programs:
                '📚 Study fields at Atyrau University:\n\n' +
                '• Pedagogical Sciences\n' +
                '• Arts and Humanities\n' +
                '• Social Sciences, Journalism and Information\n' +
                '• Business, Management and Law\n' +
                '• Natural Sciences, Mathematics and Statistics\n' +
                '• Information and Communication Technologies\n' +
                '• Engineering, Manufacturing and Construction\n' +
                '• Agriculture and Bioresources\n' +
                '• Services',
            dates:
                '📅 Document submission runs annually from June 20 to August 25.',
            price:
                '💰 Tuition fees (2025–2026 academic year, key programs):\n\n' +
                '• Pedagogical specialties (6B017), IT, Mathematics, Physics, Standardization — 630,000 KZT\n' +
                '• Humanities (6B023), Applied Mathematics, Physics Researcher — 560,000 KZT\n' +
                '• Master’s degree programs — 660,000 KZT\n\n' +
                'Full details: https://atyrau.edu.kz/ru',
            contact:
                '📞 University Chancellery & Admissions:\n' +
                '📍 1 Studenchesky Ave, Atyrau\n' +
                '☎️ +7 (7122) 27-63-23 (general inquiries: 27-63-05, 27-63-21)\n' +
                '✉️ kense@asu.edu.kz',
        },
    },
};

function getLocale(lang) {
    return LANG_DATA[lang] || LANG_DATA.kk;
}

function getAllMenuLabels(key) {
    return SUPPORTED_LANGS.map((lang) => LANG_DATA[lang].menu[key]);
}

function getMainKeyboard(lang) {
    const m = getLocale(lang).menu;
    return Markup.keyboard([
        [m.programs],
        [m.dates, m.price],
        [m.contact, m.clear],
        [m.lang],
    ]).resize();
}

function getInlineLangKeyboard() {
    return Markup.inlineKeyboard([
        [Markup.button.callback('🇰🇿 Қазақша', 'lang_kk')],
        [Markup.button.callback('🇷🇺 Русский', 'lang_ru')],
        [Markup.button.callback('🇬🇧 English', 'lang_en')],
    ]);
}

module.exports = {
    SUPPORTED_LANGS,
    LANG_DATA,
    getLocale,
    getAllMenuLabels,
    getMainKeyboard,
    getInlineLangKeyboard,
};
