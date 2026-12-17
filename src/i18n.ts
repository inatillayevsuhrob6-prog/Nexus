export type AppLang = 'uz' | 'ru' | 'en';

export interface Translations {
  tabs: {
    chat: string;
    chatShort: string;
    chatTitle: string;
    chatSubtitle: string;
    console: string;
    consoleShort: string;
    consoleTitle: string;
    consoleSubtitle: string;
    codebase: string;
    codebaseShort: string;
    codebaseTitle: string;
    codebaseSubtitle: string;
    architecture: string;
    architectureShort: string;
    architectureTitle: string;
    architectureSubtitle: string;
  };
  shell: {
    downloadZip: string;
    darkMode: string;
    lightMode: string;
    toggleThemeAria: string;
    mobileNavAria: string;
    lockNow: string;
  };
  lock: {
    title: string;
    subtitle: string;
    checkingTelegram: string;
    telegramDeniedTitle: string;
    bootstrapTitle: string;
    bootstrapDesc: string;
    bootstrapBtn: string;
    idLabel: string;
    idPlaceholder: string;
    requestCodeBtn: string;
    sendingCode: string;
    codeSentHint: (botUsername: string | null) => string;
    codeLabel: string;
    codePlaceholder: string;
    verifyCodeBtn: string;
    verifying: string;
    changeIdBtn: string;
    waitingTelegramConfirm: string;
    openBotLink: string;
    strangerNote: string;
  };
  chat: {
    title: string;
    clear: string;
    welcomeGeneric: string;
    welcomeNamed: (name: string) => string;
    welcomeReset: string;
    quickPrompts: string[];
    typing: string;
    placeholder: string;
    send: string;
    errorPrefix: string;
    noKey: string;
  };
  console: {
    activeProfile: string;
    strangerShort: string;
    strangerBanner: string;
    profileSlot1: string;
    profileSlot2: string;
    stopAllEnable: string;
    stopAllDisable: string;
    telegramIdLabel: string;
    telegramIdPlaceholder: string;
    detectProfile: string;
    detecting: string;
    detectHint: string;
    secretsHint: string;
    ownersTitle: string;
    ownersDesc: string;
    addOwnerPlaceholder: string;
    addOwnerBtn: string;
    addingOwner: string;
    removeOwnerBtn: string;
    envBadge: string;
    addedBadge: string;
    selfBadge: string;
    groqMissingPrefix: string;
    groqMissingSuffix: string;
    generatorTitle: string;
    noAutoPublishNote: string;
    connectedChannelLabel: string;
    noChannelOption: string;
    refreshTitle: string;
    refresh: string;
    channelPlaceholder: string;
    connectChannel: string;
    connecting: string;
    channelHelper: string;
    connectedBadgePrefix: string;
    contentType: string;
    postLanguageLabel: string;
    langNames: Record<AppLang, string>;
    presets: Record<string, string>;
    topicLabel: string;
    topicPlaceholder: string;
    generateBtn: string;
    generatingBtn: string;
    withImageOn: string;
    withImageOff: string;
    generatingImage: string;
    attachImageBtn: string;
    regenerateImageBtn: string;
    imageIncludedBadge: string;
    imageSkippedBadge: string;
    toggleIncludeImage: string;
    statusPending: string;
    statusPublished: string;
    statusScheduled: string;
    statusCancelled: string;
    viewInChannel: string;
    save: string;
    cancel: string;
    confirmSchedule: string;
    saving: string;
    approveBtn: string;
    publishingBtn: string;
    editBtn: string;
    cancelBtn: string;
    scheduleBtn: string;
    previewBtn: string;
    raceTestBtn: string;
    voiceTitle: string;
    voiceSubtitle: string;
    voiceAnalyzeBtn: string;
    voiceAnalyzing: string;
    voiceIntent: string;
    voiceSummary: string;
    voiceTime: string;
    voiceTimeUnset: string;
    voiceConfirm: string;
    voiceConfirmYes: string;
    voiceConfirmNo: string;
    assistantTitle: string;
    moods: string[];
    moodPromptPrefix: string;
    assistantPlaceholder: string;
    dailyCardTitle: string;
    dailyCardDesc: string;
    reportLanguageLabel: string;
    dailyCardBtn: string;
    dailyCardSending: string;
    skippedOwnersNote: (ids: number[]) => string;
    analyticsTitle: string;
    analyticsDesc: string;
    auditTitle: string;
    auditOk: string;
    auditDenied: string;
    previewTitle: (id: number) => string;
    close: string;
    needChannelToPublish: string;
    needChannelToSchedule: string;
    defaultDraftChannel: string;
    defaultDraftContent: string;
    initialAuditAction: string;
    initialAssistantGreeting: string;
    initialVoicePhrase: string;
  };
  codebase: {
    searchPlaceholder: string;
    filesCount: (n: number) => string;
    noMatch: string;
    loading: string;
    copy: string;
    copied: string;
  };
  architecture: {
    setupTitle: string;
    activeBotNote: (n: number) => string;
    inactiveBotNote: string;
    viewEnvBtn: string;
    schemaTitle: string;
    tableCol: string;
    purposeCol: string;
    schedulerTitle: string;
    dockerTitle: string;
  };
}

export const I18N: Record<AppLang, Translations> = {
  uz: {
    tabs: {
      chat: 'AI Suhbatdosh',
      chatShort: 'Suhbat',
      chatTitle: 'NEXUS AI Suhbatdosh',
      chatSubtitle: 'Groq AI bilan to‘g‘ridan-to‘g‘ri suhbat · O‘zbek, Rus, Ingliz tillari',
      console: 'Interaktiv Studio',
      consoleShort: 'Studio',
      consoleTitle: 'NEXUS AI MANAGER Konsoli',
      consoleSubtitle: '2-OWNER nazorati · Majburiy tasdiqlash · Ovozli buyruq tahlili',
      codebase: 'Kodlar Bazasi',
      codebaseShort: 'Kodlar',
      codebaseTitle: 'To‘liq Python 3.12 Loyiha Fayllari',
      codebaseSubtitle: 'Aiogram 3 · Groq API · SQLAlchemy 2 · Alembic · Redis · APScheduler · Pytest',
      architecture: 'Arxitektura',
      architectureShort: 'Tizim',
      architectureTitle: 'Tizim Arxitekturasi va Docker Compose',
      architectureSubtitle: '13 ta PostgreSQL jadvali · Asia/Tashkent jadvali · Backup va Restore',
    },
    shell: {
      downloadZip: 'Loyihani yuklab olish (.zip)',
      darkMode: 'Tungi rejim',
      lightMode: 'Yorug‘ rejim',
      toggleThemeAria: 'Mavzuni almashtirish',
      mobileNavAria: 'Mobil navigatsiya',
      lockNow: 'Ekran qulfi',
    },
    lock: {
      title: 'Kirish qulflangan · Faqat OWNER',
      subtitle:
        'Sayt va bot begona foydalanuvchilar uchun mutlaqo ishlamaydi. Kirish uchun tasdiqlangan OWNER Telegram ID ingizni kiriting.',
      checkingTelegram: 'Telegram profili tekshirilmoqda...',
      telegramDeniedTitle: 'Kirish taqiqlangan (Begona)',
      bootstrapTitle: 'Birinchi OWNER ni ro‘yxatdan o‘tkazish',
      bootstrapDesc:
        'Hozircha birorta OWNER ID kiritilmagan. Birinchi asosiy OWNER Telegram ID ni kiriting:',
      bootstrapBtn: 'Asosiy OWNER sifatida kirish',
      idLabel: 'Tasdiqlangan OWNER Telegram ID:',
      idPlaceholder: 'Masalan: 8317982282',
      requestCodeBtn: 'Telegram orqali kirish kodi olish',
      sendingCode: 'Yuborilmoqda...',
      codeSentHint: (botUsername) =>
        `Telegram bot${botUsername ? ` (@${botUsername})` : ''} orqali sizga 6 xonali kod va “✅ Kirishni tasdiqlash” tugmasi yuborildi.`,
      codeLabel: '6 xonali tasdiqlash kodi:',
      codePlaceholder: '123456',
      verifyCodeBtn: 'Tasdiqlash va kirish',
      verifying: 'Tekshirilmoqda...',
      changeIdBtn: 'Boshqa ID kiritish',
      waitingTelegramConfirm: 'Telegramda ✅ tasdiqlashingiz yoki kod kiritishingiz kutilmoqda...',
      openBotLink: 'Telegram botni ochish',
      strangerNote:
        'Begona foydalanuvchilar sayt va botdan foydalana olmaydi. Faqat mavjud OWNER “Owner qo‘shish” bo‘limidan sizning ID ingizni qo‘shsa kirish ochiladi.',
    },
    chat: {
      title: 'NEXUS AI Suhbatdosh',
      clear: 'Tozalash',
      welcomeGeneric:
        "Assalomu alaykum! Men NEXUS AI MANAGER shaxsiy yordamchisiman. Men bilan o'zbek, rus yoki ingliz tillarida erkin suhbatlashishingiz, kunlik reja tuzishingiz yoki kanallaringiz bo'yicha maslahat olishingiz mumkin.",
      welcomeNamed: (name) =>
        `Assalomu alaykum, ${name}! Men NEXUS AI MANAGER shaxsiy yordamchisiman. Botdagi kabi bu yerda ham men bilan erkin suhbatlashishingiz, reja tuzishingiz yoki post g'oyalarini muhokama qilishingiz mumkin.`,
      welcomeReset: 'Yangi suhbat boshlandi. Qanday savol yoki vazifangiz bor?',
      quickPrompts: [
        'Bugungi kunlik rejamni tuzib ber',
        'Telegram kanalim uchun 3 ta kuchli post g‘oyasi ber',
        'Yaxshiman, bugun kayfiyatim zo‘r!',
        'Menga qisqa motivatsion fikr ayt',
      ],
      typing: 'Javob yozilmoqda...',
      placeholder: 'Savol yoki xabar yozing...',
      send: 'Yuborish',
      errorPrefix: 'Xatolik',
      noKey: 'GROQ_API_KEY sozlanmagan',
    },
    console: {
      activeProfile: 'Faol profil:',
      strangerShort: 'Begona',
      strangerBanner:
        'Kirish taqiqlangan: NEXUS AI MANAGER faqat Secrets / .env da belgilangan ikkita OWNER_ID uchun ishlaydi. Har qanday urinish audit logga yoziladi.',
      profileSlot1: '1-profil',
      profileSlot2: '2-profil',
      stopAllEnable: 'STOP ALL (Favqulodda to‘xtatish)',
      stopAllDisable: 'Tizimni qayta yoqish',
      telegramIdLabel: 'Telegram ID:',
      telegramIdPlaceholder: 'Masalan: 123456789',
      detectProfile: 'Profilni aniqlash',
      detecting: 'Aniqlanmoqda...',
      detectHint: 'Telegram ID kiriting — profil rasmi va ma’lumotlari avtomatik chiqadi',
      secretsHint: 'OWNER_ID_1 va OWNER_ID_2 ni Settings → Secrets da kiriting',
      ownersTitle: 'Owner qo‘shish va tasdiqlangan OWNER lar',
      ownersDesc: 'Faqat shu ro‘yxatdagi Telegram ID egalari sayt va botga kira oladi. Begonalar uchun ekran ham, bot ham qulf.',
      addOwnerPlaceholder: 'Yangi OWNER Telegram ID (masalan: 123456789)',
      addOwnerBtn: 'Owner qo‘shish',
      addingOwner: 'Qo‘shilmoqda...',
      removeOwnerBtn: 'O‘chirish',
      envBadge: 'Asosiy (.env)',
      addedBadge: 'Qo‘shilgan',
      selfBadge: 'Siz',
      groqMissingPrefix: 'Groq AI hozircha ulanmagan: AI Studio’ning Settings → Secrets bo‘limiga',
      groqMissingSuffix: 'ni qo‘shing.',
      generatorTitle: 'AI Kontent Generator va Tasdiqlash Navbati',
      noAutoPublishNote: 'Tasdiqsiz kanalga chiqmaydi',
      connectedChannelLabel: 'Ulangan Telegram kanal:',
      noChannelOption: 'Kanal ulanmagan',
      refreshTitle: 'Kanallar ro‘yxatini yangilash',
      refresh: 'Yangilash',
      channelPlaceholder: 'https://t.me/kanal, @username yoki -100... ID',
      connectChannel: 'Kanalni ulash',
      connecting: 'Ulanmoqda...',
      channelHelper:
        'Botni Telegram kanalingizga admin qiling, so‘ng https://t.me/kanal_nomi havolasi yoki @username ni kiriting (yoki botga kanal postini forward qiling).',
      connectedBadgePrefix: 'Ulangan:',
      contentType: 'Kontent turi',
      postLanguageLabel: 'Post tili',
      langNames: { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' },
      presets: {
        professional: 'Professional post',
        motivational: 'Motivatsion post',
        ad: 'Reklama matni',
        news: 'Yangilik',
        educational: 'Ta’limiy post',
        fact: 'Qiziqarli fakt',
      },
      topicLabel: 'Mavzu yoki g‘oya',
      topicPlaceholder: 'Post mavzusini kiriting...',
      generateBtn: 'AI bilan yaratish',
      generatingBtn: 'Yaratilmoqda...',
      withImageOn: 'AI rasm bilan: YOQILGAN',
      withImageOff: 'AI rasm bilan: O‘CHIRILGAN',
      generatingImage: 'Rasm chizilmoqda...',
      attachImageBtn: 'Mavzuga mos AI rasm qo‘shish',
      regenerateImageBtn: 'Yangi rasm yaratish',
      imageIncludedBadge: 'Rasm bilan joylanadi',
      imageSkippedBadge: 'Faqat matn joylanadi (rasm o‘chirilgan)',
      toggleIncludeImage: 'Rasmni yoqish / o‘chirish',
      statusPending: 'Tasdiqlash kutilmoqda',
      statusPublished: 'Kanalga joylandi',
      statusScheduled: 'Rejalashtirildi',
      statusCancelled: 'Bekor qilingan',
      viewInChannel: 'Kanalda ko‘rish',
      save: 'Saqlash',
      cancel: 'Bekor qilish',
      confirmSchedule: 'Vaqtni tasdiqlash',
      saving: 'Saqlanmoqda...',
      approveBtn: 'TASDIQLASH',
      publishingBtn: 'Joylanmoqda...',
      editBtn: 'TAHRIRLASH',
      cancelBtn: 'BEKOR QILISH',
      scheduleBtn: 'VAQT BELGILASH',
      previewBtn: 'PREVIEW',
      raceTestBtn: '2-Owner Race Test',
      voiceTitle: 'Ovozli Boshqaruv Buyruq Analizatori',
      voiceSubtitle: 'STT + Intent Confirmation',
      voiceAnalyzeBtn: 'Buyruqni tahlil qilish',
      voiceAnalyzing: 'Tahlil...',
      voiceIntent: 'Intent',
      voiceSummary: 'Izoh',
      voiceTime: 'Vaqt',
      voiceTimeUnset: 'Belgilanmagan',
      voiceConfirm: 'Qo‘shimcha tasdiq',
      voiceConfirmYes: 'Majburiy (Ha)',
      voiceConfirmNo: 'Talab qilinmaydi',
      assistantTitle: 'Shaxsiy AI Suhbatdosh',
      moods: ['Yaxshiman', 'O‘rtacha', 'Kayfiyatim yo‘q', 'Bugungi rejalar', 'Suhbatlashamiz'],
      moodPromptPrefix: '07:00 salomlashuv javobi',
      assistantPlaceholder: 'Suhbatdoshga xabar yozing...',
      dailyCardTitle: 'Har kuni 07:00 (Toshkent) — Salomlashuv, Statistika va Grafik',
      dailyCardDesc:
        'Har kuni soat 07:00 da bot ikkala egaga tonggi salomlashuv, hol-ahvol so‘rovi hamda ulangan kanal statistikasi va grafik PNG rasmini yuboradi.',
      reportLanguageLabel: 'Hisobot va Bot tili:',
      dailyCardBtn: '07:00 Hisobot & Grafikni hozir yuborish',
      dailyCardSending: 'Yuborilmoqda...',
      skippedOwnersNote: (ids) =>
        `ID ${ids.join(', ')} hali Telegram botga /start bosmagan. Ikkala egaga ham borishi uchun o‘sha profil botda bir marta /start bossin.`,
      analyticsTitle: 'Telegram Bot API Statistika Shaffofligi',
      analyticsDesc:
        'Bot API obunachilar soni va bot orqali chiqarilgan postlar sonini aniq oladi. Post ko‘rishlari (views) va forwards Bot API tomonidan berilmagani sababli, tizim ularni sun’iy ko‘rsatmaydi va hisobotda aniq izohlaydi.',
      auditTitle: 'Faoliyat va Audit Jurnali',
      auditOk: 'OK',
      auditDenied: 'RAD',
      previewTitle: (id) => `Post #${id} To‘liq Ko‘rinishi (Preview)`,
      close: 'Yopish',
      needChannelToPublish:
        'Postni kanalga joylash uchun avval yuqorida Telegram kanalingizni ulang (masalan: https://t.me/kanal_nomi) yoki botni kanalga admin qiling.',
      needChannelToSchedule: 'Rejalashtirish uchun avval yuqoridan Telegram kanalni ulang yoki tanlang.',
      defaultDraftChannel: 'Kanal posti',
      defaultDraftContent:
        '<b>Bugungi foydali tavsiya</b>\n\nKanalingiz uchun yangi mavzu kiriting va AI tayyorlagan matnni tasdiqlab to‘g‘ridan-to‘g‘ri Telegram kanalingizga joylang.',
      initialAuditAction: 'Ertalabki salomlashish OWNER #1 va OWNER #2 ga yuborildi',
      initialAssistantGreeting:
        '☀️ XAYRLI TONG! Bugungi kuningiz omadli va barakali o‘tsin!\n😊 Kayfiyatingiz qanday? 📋 Bugungi rejalaringiz bormi?',
      initialVoicePhrase: 'Bugun soat 18:00 ga yangi post tayyorla.',
    },
    codebase: {
      searchPlaceholder: 'Fayl qidirish...',
      filesCount: (n) => `${n} ta fayl`,
      noMatch: 'Mos fayl topilmadi.',
      loading: 'Yuklanmoqda...',
      copy: 'Nusxa olish',
      copied: 'Nusxalandi',
    },
    architecture: {
      setupTitle: 'Bot Token va 2 ta OWNER ni Sozlash (Settings → Secrets / .env)',
      activeBotNote: (n) => `Telegram bot faol (${n} ta OWNER ulangan).`,
      inactiveBotNote:
        'AI Studio dagi Settings → Secrets bo‘limiga BOT_TOKEN, OWNER_ID_1, OWNER_ID_2 va GROQ_API_KEY kiriting — bot shu serverdan ham darhol ishga tushadi.',
      viewEnvBtn: '.env.example faylini ko‘rish',
      schemaTitle: 'PostgreSQL Ma’lumotlar Bazasi Sxemasi (13 ta jadval)',
      tableCol: 'Jadval nomi',
      purposeCol: 'Vazifasi va Xavfsizlik',
      schedulerTitle: 'Avtomatik Rejalashtiruvchi (APScheduler)',
      dockerTitle: 'Production Ishga Tushirish (Docker Compose)',
    },
  },
  ru: {
    tabs: {
      chat: 'ИИ Собеседник',
      chatShort: 'Чат',
      chatTitle: 'NEXUS ИИ Собеседник',
      chatSubtitle: 'Прямой диалог с Groq AI · Узбекский, Русский, Английский',
      console: 'Интерактив Студия',
      consoleShort: 'Студия',
      consoleTitle: 'Консоль управления NEXUS AI MANAGER',
      consoleSubtitle: 'Контроль 2 владельцев · Обязательное подтверждение · Голосовые команды',
      codebase: 'База кода',
      codebaseShort: 'Код',
      codebaseTitle: 'Полный исходный код Python 3.12',
      codebaseSubtitle: 'Aiogram 3 · Groq API · SQLAlchemy 2 · Alembic · Redis · APScheduler · Pytest',
      architecture: 'Архитектура',
      architectureShort: 'Система',
      architectureTitle: 'Архитектура системы и Docker Compose',
      architectureSubtitle: '13 таблиц PostgreSQL · Расписание Asia/Tashkent · Бэкап и восстановление',
    },
    shell: {
      downloadZip: 'Скачать проект (.zip)',
      darkMode: 'Тёмная тема',
      lightMode: 'Светлая тема',
      toggleThemeAria: 'Переключить тему',
      mobileNavAria: 'Мобильная навигация',
      lockNow: 'Заблокировать',
    },
    lock: {
      title: 'Экран заблокирован · Только OWNER',
      subtitle:
        'Сайт и бот полностью отключены для посторонних. Для входа введите подтверждённый Telegram ID владельца.',
      checkingTelegram: 'Проверка профиля Telegram...',
      telegramDeniedTitle: 'Доступ запрещён',
      bootstrapTitle: 'Регистрация первого OWNER',
      bootstrapDesc:
        'В системе пока нет OWNER ID. Укажите Telegram ID первого владельца:',
      bootstrapBtn: 'Войти как главный OWNER',
      idLabel: 'Telegram ID владельца (OWNER):',
      idPlaceholder: 'Например: 8317982282',
      requestCodeBtn: 'Получить код через Telegram',
      sendingCode: 'Отправка...',
      codeSentHint: (botUsername) =>
        `Через Telegram-бот${botUsername ? ` (@${botUsername})` : ''} отправлен 6-значный код и кнопка «✅ Подтвердить вход».`,
      codeLabel: '6-значный код подтверждения:',
      codePlaceholder: '123456',
      verifyCodeBtn: 'Подтвердить и войти',
      verifying: 'Проверка...',
      changeIdBtn: 'Ввести другой ID',
      waitingTelegramConfirm: 'Ожидание подтверждения в Telegram или ввода кода...',
      openBotLink: 'Открыть Telegram-бота',
      strangerNote:
        'Посторонние не могут пользоваться сайтом и ботом. Доступ возможен только после добавления вашего ID действующим OWNER в разделе «Owner qo‘shish».',
    },
    chat: {
      title: 'NEXUS ИИ Собеседник',
      clear: 'Очистить',
      welcomeGeneric:
        'Здравствуйте! Я персональный ассистент NEXUS AI MANAGER. Вы можете свободно общаться со мной на узбекском, русском или английском языке, составлять планы дня и обсуждать идеи для каналов.',
      welcomeNamed: (name) =>
        `Здравствуйте, ${name}! Я персональный ассистент NEXUS AI MANAGER. Как и в боте, здесь вы можете свободно общаться со мной, планировать день или готовить посты для каналов.`,
      welcomeReset: 'Новый диалог начат. Какой у вас вопрос или задача?',
      quickPrompts: [
        'Составь план моего дня на сегодня',
        'Предложи 3 сильные идеи постов для Telegram-канала',
        'Всё отлично, сегодня прекрасное настроение!',
        'Дай короткую мотивирующую мысль',
      ],
      typing: 'Печатает ответ...',
      placeholder: 'Напишите вопрос или сообщение...',
      send: 'Отправить',
      errorPrefix: 'Ошибка',
      noKey: 'GROQ_API_KEY не настроен',
    },
    console: {
      activeProfile: 'Активный профиль:',
      strangerShort: 'Чужой',
      strangerBanner:
        'Доступ запрещён: NEXUS AI MANAGER работает только для двух OWNER_ID из Secrets / .env. Все попытки фиксируются в журнале.',
      profileSlot1: 'Профиль 1',
      profileSlot2: 'Профиль 2',
      stopAllEnable: 'STOP ALL (Экстренная остановка)',
      stopAllDisable: 'Включить систему снова',
      telegramIdLabel: 'Telegram ID:',
      telegramIdPlaceholder: 'Например: 123456789',
      detectProfile: 'Определить профиль',
      detecting: 'Определение...',
      detectHint: 'Введите Telegram ID — фото и данные профиля загрузятся автоматически',
      secretsHint: 'Укажите OWNER_ID_1 и OWNER_ID_2 в Settings → Secrets',
      ownersTitle: 'Добавить OWNER и список владельцев',
      ownersDesc: 'Только пользователи из этого списка имеют доступ к сайту и боту. Для посторонних всё заблокировано.',
      addOwnerPlaceholder: 'Новый Telegram ID владельца (например: 123456789)',
      addOwnerBtn: 'Добавить OWNER',
      addingOwner: 'Добавление...',
      removeOwnerBtn: 'Удалить',
      envBadge: 'Основной (.env)',
      addedBadge: 'Добавлен',
      selfBadge: 'Вы',
      groqMissingPrefix: 'Groq AI пока не подключён: добавьте в Settings → Secrets ключ',
      groqMissingSuffix: '.',
      generatorTitle: 'Генератор Контента и Очередь Одобрения',
      noAutoPublishNote: 'Без подтверждения в канал не выходит',
      connectedChannelLabel: 'Подключённый канал:',
      noChannelOption: 'Канал не подключён',
      refreshTitle: 'Обновить список каналов',
      refresh: 'Обновить',
      channelPlaceholder: 'https://t.me/канал, @username или -100... ID',
      connectChannel: 'Подключить канал',
      connecting: 'Подключение...',
      channelHelper:
        'Добавьте бота администратором в канал, затем введите ссылку https://t.me/... или @username (либо перешлите боту пост из канала).',
      connectedBadgePrefix: 'Подключён:',
      contentType: 'Тип контента',
      postLanguageLabel: 'Язык поста',
      langNames: { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' },
      presets: {
        professional: 'Профессиональный пост',
        motivational: 'Мотивационный пост',
        ad: 'Рекламный текст',
        news: 'Новость',
        educational: 'Обучающий пост',
        fact: 'Интересный факт',
      },
      topicLabel: 'Тема или идея',
      topicPlaceholder: 'Введите тему поста...',
      generateBtn: 'Создать с ИИ',
      generatingBtn: 'Создаётся...',
      withImageOn: 'ИИ-картинка: ВКЛ',
      withImageOff: 'ИИ-картинка: ВЫКЛ',
      generatingImage: 'Рисуем картинку...',
      attachImageBtn: 'Добавить ИИ-картинку по теме',
      regenerateImageBtn: 'Новая картинка',
      imageIncludedBadge: 'Будет отправлен с картинкой',
      imageSkippedBadge: 'Только текст (картинка выключена)',
      toggleIncludeImage: 'Включить / выключить картинку',
      statusPending: 'Ожидает подтверждения',
      statusPublished: 'Опубликовано в канале',
      statusScheduled: 'Запланировано',
      statusCancelled: 'Отменено',
      viewInChannel: 'Открыть в канале',
      save: 'Сохранить',
      cancel: 'Отмена',
      confirmSchedule: 'Подтвердить время',
      saving: 'Сохранение...',
      approveBtn: 'ОДОБРИТЬ',
      publishingBtn: 'Публикация...',
      editBtn: 'ИЗМЕНИТЬ',
      cancelBtn: 'ОТМЕНИТЬ',
      scheduleBtn: 'ЗАПЛАНИРОВАТЬ',
      previewBtn: 'ПРЕВЬЮ',
      raceTestBtn: 'Тест гонки 2 владельцев',
      voiceTitle: 'Анализатор голосовых команд',
      voiceSubtitle: 'STT + Подтверждение действия',
      voiceAnalyzeBtn: 'Анализировать команду',
      voiceAnalyzing: 'Анализ...',
      voiceIntent: 'Команда',
      voiceSummary: 'Описание',
      voiceTime: 'Время',
      voiceTimeUnset: 'Не указано',
      voiceConfirm: 'Подтверждение',
      voiceConfirmYes: 'Обязательно (Да)',
      voiceConfirmNo: 'Не требуется',
      assistantTitle: 'Персональный ИИ Собеседник',
      moods: ['Отлично', 'Нормально', 'Нет настроения', 'Планы на день', 'Поговорим'],
      moodPromptPrefix: 'Ответ на утреннее приветствие 07:00',
      assistantPlaceholder: 'Напишите собеседнику...',
      dailyCardTitle: 'Ежедневно в 07:00 (Ташкент) — Приветствие, Статистика и График',
      dailyCardDesc:
        'Каждый день в 07:00 бот отправляет обоим владельцам утреннее приветствие, опрос самочувствия, а также статистику каналов с PNG-графиком.',
      reportLanguageLabel: 'Язык отчётов и бота:',
      dailyCardBtn: 'Отправить отчёт и график сейчас',
      dailyCardSending: 'Отправка...',
      skippedOwnersNote: (ids) =>
        `ID ${ids.join(', ')} ещё не нажал /start в Telegram-боте. Чтобы отчёты и графики доходили обоим, откройте бота с этого аккаунта и нажмите /start.`,
      analyticsTitle: 'Прозрачность статистики Telegram Bot API',
      analyticsDesc:
        'Bot API точно получает число подписчиков и количество постов через бота. Просмотры (views) и пересылки Bot API не предоставляет, поэтому система не выдумывает цифры.',
      auditTitle: 'Журнал действий и аудита',
      auditOk: 'OK',
      auditDenied: 'ОТКАЗ',
      previewTitle: (id) => `Предпросмотр поста #${id}`,
      close: 'Закрыть',
      needChannelToPublish:
        'Чтобы опубликовать пост, сначала подключите Telegram-канал выше (например, https://t.me/channel) или сделайте бота администратором канала.',
      needChannelToSchedule: 'Сначала выберите или подключите Telegram-канал выше.',
      defaultDraftChannel: 'Пост канала',
      defaultDraftContent:
        '<b>Полезная рекомендация дня</b>\n\nВведите тему поста и нажмите «Создать с ИИ», затем подтвердите публикацию в ваш Telegram-канал.',
      initialAuditAction: 'Утреннее приветствие отправлено OWNER #1 и OWNER #2',
      initialAssistantGreeting:
        '☀️ ДОБРОЕ УТРО! Пусть сегодняшний день будет удачным и продуктивным!\n😊 Как ваше настроение? 📋 Есть планы на сегодня?',
      initialVoicePhrase: 'Подготовь новый пост на сегодня на 18:00.',
    },
    codebase: {
      searchPlaceholder: 'Поиск файла...',
      filesCount: (n) => `${n} файлов`,
      noMatch: 'Совпадений не найдено.',
      loading: 'Загрузка...',
      copy: 'Копировать',
      copied: 'Скопировано',
    },
    architecture: {
      setupTitle: 'Настройка Bot Token и 2 владельцев (Settings → Secrets / .env)',
      activeBotNote: (n) => `Telegram-бот активен (подключено владельцев: ${n}).`,
      inactiveBotNote:
        'Укажите BOT_TOKEN, OWNER_ID_1, OWNER_ID_2 и GROQ_API_KEY в Settings → Secrets — бот сразу запустится с этого сервера.',
      viewEnvBtn: 'Открыть .env.example',
      schemaTitle: 'Схема базы данных PostgreSQL (13 таблиц)',
      tableCol: 'Таблица',
      purposeCol: 'Назначение и безопасность',
      schedulerTitle: 'Автоматический планировщик (APScheduler)',
      dockerTitle: 'Запуск в Production (Docker Compose)',
    },
  },
  en: {
    tabs: {
      chat: 'AI Assistant',
      chatShort: 'Chat',
      chatTitle: 'NEXUS AI Assistant',
      chatSubtitle: 'Direct chat with Groq AI · Uzbek, Russian, English',
      console: 'Interactive Studio',
      consoleShort: 'Studio',
      consoleTitle: 'NEXUS AI MANAGER Console',
      consoleSubtitle: '2-OWNER access control · Mandatory approval · Voice intent parser',
      codebase: 'Codebase',
      codebaseShort: 'Code',
      codebaseTitle: 'Complete Python 3.12 Project Files',
      codebaseSubtitle: 'Aiogram 3 · Groq API · SQLAlchemy 2 · Alembic · Redis · APScheduler · Pytest',
      architecture: 'Architecture',
      architectureShort: 'System',
      architectureTitle: 'System Architecture & Docker Compose',
      architectureSubtitle: '13 PostgreSQL tables · Asia/Tashkent schedule · Backup & Restore',
    },
    shell: {
      downloadZip: 'Download Project (.zip)',
      darkMode: 'Dark mode',
      lightMode: 'Light mode',
      toggleThemeAria: 'Toggle theme',
      mobileNavAria: 'Mobile navigation',
      lockNow: 'Lock Screen',
    },
    lock: {
      title: 'Access Locked · OWNER Only',
      subtitle:
        'Both the website and Telegram bot are completely disabled for strangers. Sign in with an authorized OWNER Telegram ID.',
      checkingTelegram: 'Verifying Telegram profile...',
      telegramDeniedTitle: 'Access Denied',
      bootstrapTitle: 'Register First OWNER',
      bootstrapDesc:
        'No OWNER ID is configured yet. Enter the primary OWNER Telegram ID:',
      bootstrapBtn: 'Enter as Primary OWNER',
      idLabel: 'Authorized OWNER Telegram ID:',
      idPlaceholder: 'Example: 8317982282',
      requestCodeBtn: 'Send Login Code via Telegram',
      sendingCode: 'Sending...',
      codeSentHint: (botUsername) =>
        `A 6-digit code and a “✅ Confirm Login” button were sent via Telegram bot${botUsername ? ` (@${botUsername})` : ''}.`,
      codeLabel: '6-digit verification code:',
      codePlaceholder: '123456',
      verifyCodeBtn: 'Verify & Unlock',
      verifying: 'Verifying...',
      changeIdBtn: 'Use another ID',
      waitingTelegramConfirm: 'Waiting for code entry or ✅ approval in Telegram...',
      openBotLink: 'Open Telegram Bot',
      strangerNote:
        'Strangers cannot access the site or bot. An existing OWNER must add your Telegram ID in the “Add OWNER” panel first.',
    },
    chat: {
      title: 'NEXUS AI Assistant',
      clear: 'Clear',
      welcomeGeneric:
        'Hello! I am your NEXUS AI MANAGER personal assistant. Chat with me naturally in Uzbek, Russian, or English, plan your day, or brainstorm posts for your Telegram channels.',
      welcomeNamed: (name) =>
        `Hello, ${name}! I am your NEXUS AI MANAGER personal assistant. Just like in the bot, you can chat with me here, organize your day, or plan channel posts.`,
      welcomeReset: 'Started a fresh chat. What would you like to work on?',
      quickPrompts: [
        'Plan my schedule for today',
        'Give me 3 strong Telegram post ideas',
        'Doing great, feeling energized today!',
        'Share a short motivating thought',
      ],
      typing: 'Writing reply...',
      placeholder: 'Type a question or message...',
      send: 'Send',
      errorPrefix: 'Error',
      noKey: 'GROQ_API_KEY not configured',
    },
    console: {
      activeProfile: 'Active profile:',
      strangerShort: 'Stranger',
      strangerBanner:
        'Access denied: NEXUS AI MANAGER only allows the two configured OWNER_IDs in Secrets / .env. Every attempt is logged.',
      profileSlot1: 'Profile 1',
      profileSlot2: 'Profile 2',
      stopAllEnable: 'STOP ALL (Emergency Halt)',
      stopAllDisable: 'Resume System',
      telegramIdLabel: 'Telegram ID:',
      telegramIdPlaceholder: 'Example: 123456789',
      detectProfile: 'Detect Profile',
      detecting: 'Detecting...',
      detectHint: 'Enter a Telegram ID to automatically load avatar and profile details',
      secretsHint: 'Set OWNER_ID_1 and OWNER_ID_2 in Settings → Secrets',
      ownersTitle: 'Add OWNER & Authorized Owners',
      ownersDesc: 'Only Telegram IDs listed here can access the site or bot. Strangers remain locked out everywhere.',
      addOwnerPlaceholder: 'New OWNER Telegram ID (e.g. 123456789)',
      addOwnerBtn: 'Add OWNER',
      addingOwner: 'Adding...',
      removeOwnerBtn: 'Remove',
      envBadge: 'Core (.env)',
      addedBadge: 'Added',
      selfBadge: 'You',
      groqMissingPrefix: 'Groq AI is not connected yet: add',
      groqMissingSuffix: 'in Settings → Secrets.',
      generatorTitle: 'AI Content Generator & Approval Queue',
      noAutoPublishNote: 'Never posts without approval',
      connectedChannelLabel: 'Connected Telegram channel:',
      noChannelOption: 'No channel connected',
      refreshTitle: 'Refresh channel list',
      refresh: 'Refresh',
      channelPlaceholder: 'https://t.me/channel, @username or -100... ID',
      connectChannel: 'Connect channel',
      connecting: 'Connecting...',
      channelHelper:
        'Make the bot an admin in your Telegram channel, then enter its https://t.me/... link or @username (or forward a channel post to the bot).',
      connectedBadgePrefix: 'Connected:',
      contentType: 'Content type',
      postLanguageLabel: 'Post language',
      langNames: { uz: 'O‘zbekcha', ru: 'Русский', en: 'English' },
      presets: {
        professional: 'Professional post',
        motivational: 'Motivational post',
        ad: 'Ad copy',
        news: 'News update',
        educational: 'Educational post',
        fact: 'Interesting fact',
      },
      topicLabel: 'Topic or idea',
      topicPlaceholder: 'Enter post topic...',
      generateBtn: 'Generate with AI',
      generatingBtn: 'Generating...',
      withImageOn: 'AI Image: ON',
      withImageOff: 'AI Image: OFF',
      generatingImage: 'Generating image...',
      attachImageBtn: 'Generate topic image',
      regenerateImageBtn: 'Regenerate image',
      imageIncludedBadge: 'Will publish with image',
      imageSkippedBadge: 'Text only (image disabled)',
      toggleIncludeImage: 'Toggle image on/off',
      statusPending: 'Pending approval',
      statusPublished: 'Published to channel',
      statusScheduled: 'Scheduled',
      statusCancelled: 'Cancelled',
      viewInChannel: 'View in channel',
      save: 'Save',
      cancel: 'Cancel',
      confirmSchedule: 'Confirm time',
      saving: 'Saving...',
      approveBtn: 'APPROVE',
      publishingBtn: 'Publishing...',
      editBtn: 'EDIT',
      cancelBtn: 'CANCEL',
      scheduleBtn: 'SCHEDULE',
      previewBtn: 'PREVIEW',
      raceTestBtn: '2-Owner Race Test',
      voiceTitle: 'Voice Command Intent Parser',
      voiceSubtitle: 'STT + Intent Confirmation',
      voiceAnalyzeBtn: 'Analyze command',
      voiceAnalyzing: 'Analyzing...',
      voiceIntent: 'Intent',
      voiceSummary: 'Summary',
      voiceTime: 'Time',
      voiceTimeUnset: 'Not specified',
      voiceConfirm: 'Confirmation',
      voiceConfirmYes: 'Required (Yes)',
      voiceConfirmNo: 'Not required',
      assistantTitle: 'Personal AI Companion',
      moods: ['Great', 'Okay', 'Low mood', "Today's plans", "Let's chat"],
      moodPromptPrefix: '07:00 greeting reply',
      assistantPlaceholder: 'Message assistant...',
      dailyCardTitle: 'Daily 07:00 (Tashkent) — Greeting, Stats & Chart',
      dailyCardDesc:
        'Every day at 07:00 Tashkent time, the bot sends both owners a morning greeting, mood check-in, and connected channel stats with a PNG chart.',
      reportLanguageLabel: 'Report & Bot language:',
      dailyCardBtn: 'Send 07:00 Report & Chart Now',
      dailyCardSending: 'Sending...',
      skippedOwnersNote: (ids) =>
        `ID ${ids.join(', ')} hasn’t pressed /start in the Telegram bot yet. Open the bot from that account and press /start once so both owners receive graphics & reports.`,
      analyticsTitle: 'Telegram Bot API Stats Transparency',
      analyticsDesc:
        'Telegram Bot API provides exact subscriber counts and bot-published post counts. Views and forwards are not exposed by Bot API, so no fake numbers are shown.',
      auditTitle: 'Activity & Audit Log',
      auditOk: 'OK',
      auditDenied: 'DENIED',
      previewTitle: (id) => `Post #${id} Full Preview`,
      close: 'Close',
      needChannelToPublish:
        'Connect or select a Telegram channel above first (e.g. https://t.me/channel) before publishing.',
      needChannelToSchedule: 'Connect or select a Telegram channel above before scheduling.',
      defaultDraftChannel: 'Channel post',
      defaultDraftContent:
        '<b>Daily tip</b>\n\nEnter a topic above to generate a new post and publish it directly to your Telegram channel.',
      initialAuditAction: 'Morning greeting delivered to OWNER #1 and OWNER #2',
      initialAssistantGreeting:
        '☀️ GOOD MORNING! Wishing you a productive and joyful day ahead!\n😊 How are you feeling? 📋 Any plans for today?',
      initialVoicePhrase: 'Prepare a new post for today at 18:00.',
    },
    codebase: {
      searchPlaceholder: 'Search files...',
      filesCount: (n) => `${n} files`,
      noMatch: 'No matching files.',
      loading: 'Loading...',
      copy: 'Copy',
      copied: 'Copied',
    },
    architecture: {
      setupTitle: 'Bot Token & 2 Owners Setup (Settings → Secrets / .env)',
      activeBotNote: (n) => `Telegram bot active (${n} owners configured).`,
      inactiveBotNote:
        'Add BOT_TOKEN, OWNER_ID_1, OWNER_ID_2, and GROQ_API_KEY under Settings → Secrets to run the bot directly from this server.',
      viewEnvBtn: 'View .env.example',
      schemaTitle: 'PostgreSQL Database Schema (13 Tables)',
      tableCol: 'Table',
      purposeCol: 'Purpose & Security',
      schedulerTitle: 'Automatic Scheduler (APScheduler)',
      dockerTitle: 'Production Deployment (Docker Compose)',
    },
  },
};
