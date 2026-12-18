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
    addOwnerBtn: string;
  };
  lock: {
    title: string;
    subtitle: string;
    accessDeniedTitle: string;
    accessDeniedSubtitle: string;
    accessDeniedBadge: string;
    ownerLoginToggle: string;
    backToLocked: string;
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
    strangerNote: string;
    becomeAdminTitle: string;
    becomeAdminPrice: string;
    becomeAdminPhoneLabel: string;
    becomeAdminIncludesTitle: string;
    becomeAdminFeatures: string[];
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
    sourceLinksLabel: string;
    sourceLinksPlaceholder: string;
    sourceLinksHelper: string;
    analyzedPrefix: string;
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
    kpiChannels: string;
    kpiSubscribers: string;
    kpiPosts: string;
    kpiAdmins: string;
    kpiTodayDelta: string;
    savedAutoSyncBadge: string;
    savedChannelsTitle: string;
    disconnectChannelBtn: string;
    confirmRemoveBtn: string;
    channelSavedToast: string;
    channelRemovedToast: string;
    subscribersLabel: string;
    postsCountLabel: string;
    growthChartTitle: string;
    growthChartEmpty: string;
    filterAll: string;
    filterPending: string;
    filterPublished: string;
    filterScheduled: string;
    filterCancelled: string;
    searchDraftsPlaceholder: string;
    copyPostBtn: string;
    copiedPostBtn: string;
    deleteDraftBtn: string;
    noMatchingDrafts: string;
    quickTemplatesLabel: string;
    quickTemplates: Array<{ label: string; topic: string; preset: string }>;
    cloudDbTitle: string;
    cloudDbDisconnectedDesc: string;
    cloudDbConnectedDesc: string;
    cloudDbConnectBtn: string;
    cloudDbDisconnectBtn: string;
    cloudDbSyncBtn: string;
    cloudDbSyncedPrefix: string;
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
      consoleSubtitle: '2-ADMIN nazorati · Majburiy tasdiqlash · Ovozli buyruq tahlili',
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
      addOwnerBtn: 'Admin qo‘shish',
    },
    lock: {
      title: 'ADMIN tasdiqlash',
      subtitle: 'Faqat tizimda belgilangan ADMIN Telegram ID orqali kiriladi.',
      accessDeniedTitle: 'Kirish huquqiga ega emassiz',
      accessDeniedSubtitle:
        'Ushbu sayt va Telegram bot begonalar uchun mutlaqo yopilgan. Kirish faqat tasdiqlangan ADMIN larga ruxsat etilgan.',
      accessDeniedBadge: 'Ruxsat yo‘q · Yopiq tizim',
      ownerLoginToggle: 'ADMIN kirishi',
      backToLocked: 'Orqaga',
      checkingTelegram: 'Telegram profili tekshirilmoqda...',
      telegramDeniedTitle: 'Kirish huquqiga ega emassiz',
      bootstrapTitle: 'Birinchi ADMIN ni ro‘yxatdan o‘tkazish',
      bootstrapDesc:
        'Hozircha birorta ADMIN ID kiritilmagan. Birinchi asosiy ADMIN Telegram ID ni kiriting:',
      bootstrapBtn: 'Asosiy ADMIN sifatida kirish',
      idLabel: 'ADMIN Telegram ID:',
      idPlaceholder: 'Telegram ID kiriting',
      requestCodeBtn: 'Telegram orqali tasdiqlash',
      sendingCode: 'Yuborilmoqda...',
      codeSentHint: (botUsername) =>
        `Telegram bot${botUsername ? ` (@${botUsername})` : ''} orqali sizga 6 xonali kod va “✅ Kirishni tasdiqlash” tugmasi yuborildi.`,
      codeLabel: '6 xonali tasdiqlash kodi:',
      codePlaceholder: '••••••',
      verifyCodeBtn: 'Tasdiqlash va kirish',
      verifying: 'Tekshirilmoqda...',
      changeIdBtn: 'Boshqa ID kiritish',
      waitingTelegramConfirm: 'Telegramda ✅ tasdiqlashingiz yoki kod kiritishingiz kutilmoqda...',
      strangerNote:
        'Begona foydalanuvchilar tizimga kira olmaydi.',
      becomeAdminTitle: 'Admin bo‘lish va kirish huquqini olish',
      becomeAdminPrice: 'Admin huquqi: 100 000 so‘m',
      becomeAdminPhoneLabel: 'To‘lov va ulanish uchun telefon qiling:',
      becomeAdminIncludesTitle: '100 000 so‘m ichiga nimalar kiradi:',
      becomeAdminFeatures: [
        'AI Suhbatdosh — O‘zbek, rus va ingliz tillarida shaxsiy yordamchi (sayt va Telegram botda)',
        'AI Kontent Generator va Rasmlar — kanalingiz mavzusiga mos tayyor postlar va rasmlar yaratish',
        'Kanalni Avtomatik Boshqarish — postlarni tahrirlash, vaqt belgilash va bir tugmada joylash',
        'Har kuni soat 07:00 Hisobot va PNG Grafik — obunachilar statistikasi va tonggi xabarnoma',
        'Sayt va Telegram Mini Ilovaga To‘liq Kirish — ID ingiz tasdiqlangan ADMIN ro‘yxatiga qo‘shiladi',
      ],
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
      ownersTitle: 'Admin qo‘shish va tasdiqlangan ADMIN lar',
      ownersDesc: 'Faqat shu ro‘yxatdagi Telegram ID egalari sayt va botga kira oladi. Begonalar uchun ekran ham, bot ham qulf.',
      addOwnerPlaceholder: 'Yangi ADMIN Telegram ID (masalan: 123456789)',
      addOwnerBtn: 'Admin qo‘shish',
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
      topicPlaceholder: 'Post mavzusini yoki sayt/bot havolasini kiriting...',
      sourceLinksLabel: 'Sayt va/yoki Telegram bot havolasi (ixtiyoriy)',
      sourceLinksPlaceholder: 'https://sayt.uz va/yoki https://t.me/bot (@bot)',
      sourceLinksHelper: 'Sayt yoki bot havolasini tashlasangiz, AI uni o‘rganib chiqib kanalga tayyor e’lon yozadi.',
      analyzedPrefix: 'O‘rganildi:',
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
      raceTestBtn: '2-Admin Race Test',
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
        'Har kuni soat 07:00 da bot ikkala adminga tonggi salomlashuv, hol-ahvol so‘rovi hamda ulangan kanal statistikasi va grafik PNG rasmini yuboradi.',
      reportLanguageLabel: 'Hisobot va Bot tili:',
      dailyCardBtn: '07:00 Hisobot & Grafikni hozir yuborish',
      dailyCardSending: 'Yuborilmoqda...',
      skippedOwnersNote: (ids) =>
        `ID ${ids.join(', ')} hali Telegram botga /start bosmagan. Ikkala adminga ham borishi uchun o‘sha profil botda bir marta /start bossin.`,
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
      initialAuditAction: 'Ertalabki salomlashish ADMIN #1 va ADMIN #2 ga yuborildi',
      initialAssistantGreeting:
        '☀️ XAYRLI TONG! Bugungi kuningiz omadli va barakali o‘tsin!\n😊 Kayfiyatingiz qanday? 📋 Bugungi rejalaringiz bormi?',
      initialVoicePhrase: 'Bugun soat 18:00 ga yangi post tayyorla.',
      kpiChannels: 'Ulangan kanallar',
      kpiSubscribers: 'Jami obunachilar',
      kpiPosts: 'Bot orqali postlar',
      kpiAdmins: 'ADMIN lar soni',
      kpiTodayDelta: 'bugun',
      savedAutoSyncBadge: 'Doimiy saqlangan',
      savedChannelsTitle: 'Saqlangan kanallar',
      disconnectChannelBtn: 'Uzish',
      confirmRemoveBtn: 'Tasdiqlash',
      channelSavedToast: 'Kanal saqlandi va endi o‘chib ketmaydi.',
      channelRemovedToast: 'Kanal ro‘yxatdan olib tashlandi.',
      subscribersLabel: 'obunachi',
      postsCountLabel: 'post',
      growthChartTitle: 'Obunachilar dinamikasi',
      growthChartEmpty: 'Grafik ma’lumoti kanal ulangach avtomatik yig‘iladi.',
      filterAll: 'Barchasi',
      filterPending: 'Kutilmoqda',
      filterPublished: 'Joylangan',
      filterScheduled: 'Rejalashtirilgan',
      filterCancelled: 'Bekor',
      searchDraftsPlaceholder: 'Postlardan qidirish...',
      copyPostBtn: 'Nusxalash',
      copiedPostBtn: 'Nusxalandi',
      deleteDraftBtn: 'O‘chirish',
      noMatchingDrafts: 'Tanlangan filtr bo‘yicha post topilmadi.',
      quickTemplatesLabel: 'Tezkor mavzular:',
      quickTemplates: [
        { label: 'Tonggi motivatsiya', topic: 'Yangi kunni samarali boshlash va maqsadlarga erishish bo‘yicha 3 ta amaliy qoida', preset: 'motivational' },
        { label: 'Foydali maslahat', topic: 'Vaqtni to‘g‘ri taqsimlash va diqqatni jamlash sirlari', preset: 'educational' },
        { label: 'Reklama e’lon', topic: 'Xizmat yoki mahsulotimiz uchun ishonchli va sotuvchi e’lon matni', preset: 'ad' },
        { label: 'Qiziqarli fakt', topic: 'Kundalik hayotda ko‘pchilik bilmaydigan qiziqarli ilmiy faktlar', preset: 'fact' },
      ],
      cloudDbTitle: 'Bulutli Ma’lumotlar Bazasi (Firestore)',
      cloudDbDisconnectedDesc: 'Kanallar, postlar va sozlamalarni doimiy saqlash uchun Google orqali ulang.',
      cloudDbConnectedDesc: 'Kanallar va ma’lumotlar bulutda saqlanadi hamda serverga avtomatik uzatiladi.',
      cloudDbConnectBtn: 'Bazaga ulash (Google)',
      cloudDbDisconnectBtn: 'Chiqish',
      cloudDbSyncBtn: 'Sinxronlash',
      cloudDbSyncedPrefix: 'Oxirgi sinxronlash:',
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
      setupTitle: 'Bot Token va 2 ta ADMIN ni Sozlash (Settings → Secrets / .env)',
      activeBotNote: (n) => `Telegram bot faol (${n} ta ADMIN ulangan).`,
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
      consoleSubtitle: 'Контроль 2 админов · Обязательное подтверждение · Голосовые команды',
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
      addOwnerBtn: 'Добавить ADMIN',
    },
    lock: {
      title: 'Вход только для ADMIN',
      subtitle: 'Вход разрешён только по Telegram ID, указанному как ADMIN.',
      accessDeniedTitle: 'У вас нет прав доступа',
      accessDeniedSubtitle:
        'Этот сайт и Telegram-бот полностью закрыты для посторонних. Доступ разрешён только подтверждённым ADMIN.',
      accessDeniedBadge: 'Доступ запрещён · Закрытая система',
      ownerLoginToggle: 'Вход для ADMIN',
      backToLocked: 'Назад',
      checkingTelegram: 'Проверка профиля Telegram...',
      telegramDeniedTitle: 'У вас нет прав доступа',
      bootstrapTitle: 'Регистрация первого ADMIN',
      bootstrapDesc:
        'В системе пока нет ADMIN ID. Укажите Telegram ID первого администратора:',
      bootstrapBtn: 'Войти как главный ADMIN',
      idLabel: 'ADMIN Telegram ID:',
      idPlaceholder: 'Введите Telegram ID',
      requestCodeBtn: 'Подтвердить через Telegram',
      sendingCode: 'Отправка...',
      codeSentHint: (botUsername) =>
        `Через Telegram-бот${botUsername ? ` (@${botUsername})` : ''} отправлен 6-значный код и кнопка «✅ Подтвердить вход».`,
      codeLabel: '6-значный код подтверждения:',
      codePlaceholder: '••••••',
      verifyCodeBtn: 'Подтвердить и войти',
      verifying: 'Проверка...',
      changeIdBtn: 'Ввести другой ID',
      waitingTelegramConfirm: 'Ожидание подтверждения в Telegram или ввода кода...',
      strangerNote:
        'Посторонние пользователи не могут войти в систему.',
      becomeAdminTitle: 'Как стать ADMIN и получить доступ',
      becomeAdminPrice: 'Стоимость прав ADMIN: 100 000 сум',
      becomeAdminPhoneLabel: 'Для оплаты и подключения звоните:',
      becomeAdminIncludesTitle: 'Что входит в 100 000 сум:',
      becomeAdminFeatures: [
        'ИИ Собеседник — персональный ассистент на узбекском, русском и английском (на сайте и в боте)',
        'Генератор постов и ИИ-картинок — готовый контент и изображения по теме вашего канала',
        'Управление каналом — редактирование, отложенная публикация и отправка в один клик',
        'Ежедневный отчёт и PNG-график в 07:00 — статистика подписчиков и утреннее приветствие',
        'Полный доступ к сайту и Telegram Mini App — ваш ID добавляется в список ADMIN',
      ],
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
      ownersTitle: 'Добавить ADMIN и список админов',
      ownersDesc: 'Только пользователи из этого списка имеют доступ к сайту и боту. Для посторонних всё заблокировано.',
      addOwnerPlaceholder: 'Новый Telegram ID админа (например: 123456789)',
      addOwnerBtn: 'Добавить ADMIN',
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
      topicPlaceholder: 'Введите тему поста или ссылку на сайт/бота...',
      sourceLinksLabel: 'Ссылка на сайт и/или Telegram-бот (необязательно)',
      sourceLinksPlaceholder: 'https://site.uz и/или https://t.me/bot (@bot)',
      sourceLinksHelper: 'Укажите ссылку на сайт или бот — ИИ изучит её и напишет готовое объявление для канала.',
      analyzedPrefix: 'Изучено:',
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
      raceTestBtn: 'Тест гонки 2 админов',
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
        'Каждый день в 07:00 бот отправляет обоим админам утреннее приветствие, опрос самочувствия, а также статистику каналов с PNG-графиком.',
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
      initialAuditAction: 'Утреннее приветствие отправлено ADMIN #1 и ADMIN #2',
      initialAssistantGreeting:
        '☀️ ДОБРОЕ УТРО! Пусть сегодняшний день будет удачным и продуктивным!\n😊 Как ваше настроение? 📋 Есть планы на сегодня?',
      initialVoicePhrase: 'Подготовь новый пост на сегодня на 18:00.',
      kpiChannels: 'Подключённые каналы',
      kpiSubscribers: 'Всего подписчиков',
      kpiPosts: 'Постов через бота',
      kpiAdmins: 'Всего ADMIN',
      kpiTodayDelta: 'сегодня',
      savedAutoSyncBadge: 'Сохранено навсегда',
      savedChannelsTitle: 'Сохранённые каналы',
      disconnectChannelBtn: 'Отключить',
      confirmRemoveBtn: 'Подтвердить',
      channelSavedToast: 'Канал сохранён и не пропадёт после перезапуска.',
      channelRemovedToast: 'Канал удалён из списка.',
      subscribersLabel: 'подписч.',
      postsCountLabel: 'постов',
      growthChartTitle: 'Динамика подписчиков',
      growthChartEmpty: 'Данные графика собираются автоматически после подключения канала.',
      filterAll: 'Все',
      filterPending: 'Ожидают',
      filterPublished: 'Опубликовано',
      filterScheduled: 'Запланировано',
      filterCancelled: 'Отменённые',
      searchDraftsPlaceholder: 'Поиск по постам...',
      copyPostBtn: 'Копировать',
      copiedPostBtn: 'Скопировано',
      deleteDraftBtn: 'Удалить',
      noMatchingDrafts: 'По выбранному фильтру постов нет.',
      quickTemplatesLabel: 'Быстрые темы:',
      quickTemplates: [
        { label: 'Утренняя мотивация', topic: '3 практических правила, как продуктивно начать день и достигать целей', preset: 'motivational' },
        { label: 'Полезный совет', topic: 'Секреты тайм-менеджмента и концентрации внимания', preset: 'educational' },
        { label: 'Рекламный пост', topic: 'Продающее и убедительное объявление о продукте или услуге', preset: 'ad' },
        { label: 'Интересный факт', topic: 'Удивительные научные факты, о которых многие не знают', preset: 'fact' },
      ],
      cloudDbTitle: 'Облачная база данных (Firestore)',
      cloudDbDisconnectedDesc: 'Подключите Google, чтобы каналы, посты и настройки сохранялись навсегда.',
      cloudDbConnectedDesc: 'Каналы и данные хранятся в облаке и автоматически передаются серверу.',
      cloudDbConnectBtn: 'Подключить (Google)',
      cloudDbDisconnectBtn: 'Выйти',
      cloudDbSyncBtn: 'Синхронизировать',
      cloudDbSyncedPrefix: 'Синхронизировано:',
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
      setupTitle: 'Настройка Bot Token и 2 админов (Settings → Secrets / .env)',
      activeBotNote: (n) => `Telegram-бот активен (подключено админов: ${n}).`,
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
      consoleSubtitle: '2-ADMIN access control · Mandatory approval · Voice intent parser',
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
      addOwnerBtn: 'Add ADMIN',
    },
    lock: {
      title: 'ADMIN Verification',
      subtitle: 'Access is granted only to configured ADMIN Telegram IDs.',
      accessDeniedTitle: 'You Do Not Have Access',
      accessDeniedSubtitle:
        'Both the website and Telegram bot are locked for unauthorized visitors. Only verified ADMINs may enter.',
      accessDeniedBadge: 'Access Denied · Restricted',
      ownerLoginToggle: 'ADMIN Sign-in',
      backToLocked: 'Back',
      checkingTelegram: 'Verifying Telegram profile...',
      telegramDeniedTitle: 'You Do Not Have Access',
      bootstrapTitle: 'Register First ADMIN',
      bootstrapDesc:
        'No ADMIN ID is configured yet. Enter the primary ADMIN Telegram ID:',
      bootstrapBtn: 'Enter as Primary ADMIN',
      idLabel: 'ADMIN Telegram ID:',
      idPlaceholder: 'Enter Telegram ID',
      requestCodeBtn: 'Verify via Telegram',
      sendingCode: 'Sending...',
      codeSentHint: (botUsername) =>
        `A 6-digit code and a “✅ Confirm Login” button were sent via Telegram bot${botUsername ? ` (@${botUsername})` : ''}.`,
      codeLabel: '6-digit verification code:',
      codePlaceholder: '••••••',
      verifyCodeBtn: 'Verify & Unlock',
      verifying: 'Verifying...',
      changeIdBtn: 'Use another ID',
      waitingTelegramConfirm: 'Waiting for code entry or ✅ approval in Telegram...',
      strangerNote:
        'Unauthorized users cannot access this system.',
      becomeAdminTitle: 'Become an ADMIN & Get Access',
      becomeAdminPrice: 'Admin access fee: 100,000 UZS',
      becomeAdminPhoneLabel: 'Call for payment & activation:',
      becomeAdminIncludesTitle: 'What is included in 100,000 UZS:',
      becomeAdminFeatures: [
        'AI Assistant — personal assistant in Uzbek, Russian, and English (web & Telegram bot)',
        'AI Post & Image Generator — topic-matched channel posts and visuals created automatically',
        'Channel Publishing & Scheduling — edit, schedule, and publish directly to your Telegram channel',
        'Daily 07:00 Report & PNG Chart — subscriber stats and morning briefing in Telegram',
        'Full Web Console & Mini App Access — your Telegram ID is activated as an authorized ADMIN',
      ],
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
      ownersTitle: 'Add ADMIN & Authorized Admins',
      ownersDesc: 'Only Telegram IDs listed here can access the site or bot. Strangers remain locked out everywhere.',
      addOwnerPlaceholder: 'New ADMIN Telegram ID (e.g. 123456789)',
      addOwnerBtn: 'Add ADMIN',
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
      topicPlaceholder: 'Enter post topic or website/bot link...',
      sourceLinksLabel: 'Website and/or Telegram bot link (optional)',
      sourceLinksPlaceholder: 'https://site.com and/or https://t.me/bot (@bot)',
      sourceLinksHelper: 'Paste a website or bot link and AI will inspect it to write a ready-to-post channel announcement.',
      analyzedPrefix: 'Analyzed:',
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
      raceTestBtn: '2-Admin Race Test',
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
        'Every day at 07:00 Tashkent time, the bot sends both admins a morning greeting, mood check-in, and connected channel stats with a PNG chart.',
      reportLanguageLabel: 'Report & Bot language:',
      dailyCardBtn: 'Send 07:00 Report & Chart Now',
      dailyCardSending: 'Sending...',
      skippedOwnersNote: (ids) =>
        `ID ${ids.join(', ')} hasn’t pressed /start in the Telegram bot yet. Open the bot from that account and press /start once so both admins receive graphics & reports.`,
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
      initialAuditAction: 'Morning greeting delivered to ADMIN #1 and ADMIN #2',
      initialAssistantGreeting:
        '☀️ GOOD MORNING! Wishing you a productive and joyful day ahead!\n😊 How are you feeling? 📋 Any plans for today?',
      initialVoicePhrase: 'Prepare a new post for today at 18:00.',
      kpiChannels: 'Connected channels',
      kpiSubscribers: 'Total subscribers',
      kpiPosts: 'Bot-published posts',
      kpiAdmins: 'Active ADMINs',
      kpiTodayDelta: 'today',
      savedAutoSyncBadge: 'Auto-saved',
      savedChannelsTitle: 'Saved channels',
      disconnectChannelBtn: 'Remove',
      confirmRemoveBtn: 'Confirm',
      channelSavedToast: 'Channel saved and protected across restarts.',
      channelRemovedToast: 'Channel removed from saved list.',
      subscribersLabel: 'subscribers',
      postsCountLabel: 'posts',
      growthChartTitle: 'Subscriber growth',
      growthChartEmpty: 'Growth snapshots are recorded automatically once a channel is connected.',
      filterAll: 'All',
      filterPending: 'Pending',
      filterPublished: 'Published',
      filterScheduled: 'Scheduled',
      filterCancelled: 'Cancelled',
      searchDraftsPlaceholder: 'Search posts...',
      copyPostBtn: 'Copy',
      copiedPostBtn: 'Copied',
      deleteDraftBtn: 'Delete',
      noMatchingDrafts: 'No posts match the current filter.',
      quickTemplatesLabel: 'Quick topics:',
      quickTemplates: [
        { label: 'Morning motivation', topic: '3 practical rules to start the day focused and reach your goals', preset: 'motivational' },
        { label: 'Helpful tip', topic: 'Simple time-management habits that boost daily focus', preset: 'educational' },
        { label: 'Promo post', topic: 'Clear and trustworthy promotional announcement for a product or service', preset: 'ad' },
        { label: 'Fun fact', topic: 'Surprising science facts most people have never heard before', preset: 'fact' },
      ],
      cloudDbTitle: 'Cloud Database (Firestore)',
      cloudDbDisconnectedDesc: 'Connect Google to persist channels, drafts, and settings across restarts.',
      cloudDbConnectedDesc: 'Channels and data are stored in the cloud and auto-synced to the bot server.',
      cloudDbConnectBtn: 'Connect (Google)',
      cloudDbDisconnectBtn: 'Sign out',
      cloudDbSyncBtn: 'Sync now',
      cloudDbSyncedPrefix: 'Last synced:',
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
      setupTitle: 'Bot Token & 2 Admins Setup (Settings → Secrets / .env)',
      activeBotNote: (n) => `Telegram bot active (${n} admins configured).`,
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
