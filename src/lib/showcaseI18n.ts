import type { AppLang } from '../i18n';
import type { AdvantageItem, AiTopicItem } from './siteConfig';

export interface ShowcaseCopy {
  nav: {
    home: string;
    homeShort: string;
    homeTitle: string;
    homeSubtitle: string;
    admin: string;
    adminShort: string;
    adminTitle: string;
    adminSubtitle: string;
    signIn: string;
    backToSite: string;
  };
  hero: {
    eyebrowLeft: string;
    eyebrowRight: string;
    securedSession: string;
    title: string;
    subtitle: string;
    primaryCtaPublic: string;
    primaryCtaAuth: string;
    secondaryCta: string;
    visualCaption: string;
    visualTitle: string;
    visualBtnPublic: string;
    visualBtnAuth: string;
    statsPublic: Array<{ label: string; value: string; hint: string }>;
    statsAuthLabels: { channels: string; posts: string; admins: string };
    floatingChips: [string, string, string];
  };
  marquee: string[];
  quickActionsTitle: string;
  quickActions: Array<{
    target: 'chat' | 'console' | 'admin' | 'codebase';
    title: string;
    desc: string;
  }>;
  aiGuide: {
    eyebrow: string;
    heading: string;
    subheading: string;
    examplesHeading: string;
    copy: string;
    copied: string;
    tryPublic: string;
    tryAuth: string;
    topics: AiTopicItem[];
  };
  capabilities: {
    heading: string;
    subheading: string;
    openPublic: string;
    items: Array<{
      target: 'console' | 'chat' | 'admin' | 'architecture';
      span: 'wide' | 'side' | 'third';
      title: string;
      desc: string;
      cta: string;
    }>;
  };
  advantages: {
    heading: string;
    items: AdvantageItem[];
  };
  footer: {
    copyright: string;
    aboutLink: string;
    loginLink: string;
    chatLink: string;
    studioLink: string;
    adminLink: string;
  };
  robot: {
    hideTitle: string;
    showLabel: string;
    idleLines: string[];
    dragLines: string[];
    dropLines: string[];
    clickLines: string[];
  };
}

export const SHOWCASE_I18N: Record<AppLang, ShowcaseCopy> = {
  uz: {
    nav: {
      home: 'Bosh sahifa',
      homeShort: 'Bosh',
      homeTitle: 'NEXUS AI MANAGER',
      homeSubtitle: 'Sun’iy intellekt, Telegram boshqaruvi va kontent studiyasi.',
      admin: 'Admin Panel',
      adminShort: 'Admin',
      adminTitle: 'Admin CMS va Sayt Boshqaruvi',
      adminSubtitle: 'Kirish rasmi, matnlar, AI qo‘llanmasi, dizayn, adminlar va jonli statistika.',
      signIn: 'Kirish',
      backToSite: 'Saytga qaytish',
    },
    hero: {
      eyebrowLeft: 'Yopiq AI Platforma',
      eyebrowRight: 'Telegram ekotizimi',
      securedSession: 'Himoyalangan sessiya',
      title: 'Telegram kanallar va AI kontent uchun yagona boshqaruv markazi',
      subtitle:
        'Sun’iy intellekt yordamida matn yozish, rasm va 9:16 videolar tayyorlash, ovozli suhbat va Telegram bot avtomatizatsiyasi — barchasi bitta tezkor, himoyalangan tizimda.',
      primaryCtaPublic: 'Tizimga kirish',
      primaryCtaAuth: 'AI Studio va Suhbatni ochish',
      secondaryCta: 'AI haqida batafsil',
      visualCaption: 'Jonli tizim imkoniyatlari',
      visualTitle: 'Ovoz, rasm va 9:16 video studiyasi',
      visualBtnPublic: 'Kirish',
      visualBtnAuth: 'Studiyaga o‘tish',
      statsPublic: [
        { label: 'Qo‘llab-quvvatlanadigan til', value: '3 til', hint: 'O‘zbek · Rus · Ingliz' },
        { label: 'AI Ovoz va Video', value: '9:16 MP4', hint: 'Madina & Sardor' },
        { label: 'Xavfsizlik', value: '30 kun', hint: 'Yopiq admin sessiyasi' },
      ],
      statsAuthLabels: {
        channels: 'Ulangan kanallar',
        posts: 'Nashr qilingan post',
        admins: 'Faol adminlar',
      },
      floatingChips: ['9:16 H.264 Video', 'Jonli O‘zbek Ovoz', '07:00 Hisobot'],
    },
    marquee: [
      'AI Suhbatdosh',
      '9:16 Video Studiya',
      'CapCut Shablonlar',
      'Neural O‘zbek Ovoz',
      'Avtomatik Telegram Post',
      'PNG Grafik Hisobot',
      'Ko‘p Tillilik (UZ · RU · EN)',
      'Xavfsiz Admin Sessiyasi',
    ],
    quickActionsTitle: 'Tezkor amallar',
    quickActions: [
      { target: 'chat', title: 'AI Suhbat & Ovoz', desc: 'Savol bering yoki ovozli boshqaring' },
      { target: 'console', title: 'Kontent & Video', desc: 'Rasm, post va 9:16 video tayyorlash' },
      { target: 'admin', title: 'Admin CMS Panel', desc: 'Login rasmi, matnlar va statistika' },
      { target: 'codebase', title: 'Arxitektura & Kod', desc: 'Loyiha fayllari va .zip yuklab olish' },
    ],
    aiGuide: {
      eyebrow: 'Interaktiv qo‘llanma',
      heading: 'Sun’iy intellekt nima va u qanday ishlaydi?',
      subheading:
        'Murakkab texnologiyani oddiy tilda tushunib oling va har kuni biznesingiz, o‘qishingiz hamda ijodingizda unumli foydalaning.',
      examplesHeading: 'Amaliy misollar (nusxalash uchun bosing):',
      copy: 'Nusxalash',
      copied: 'Nusxalandi',
      tryPublic: 'Kirish va sinash',
      tryAuth: 'AI da sinash',
      topics: [],
    },
    capabilities: {
      heading: 'Platforma imkoniyatlari',
      subheading: 'Har bir modul to‘g‘ridan-to‘g‘ri ishlaydigan vositaga ulangan.',
      openPublic: 'Kirish orqali ochish',
      items: [
        {
          target: 'console',
          span: 'wide',
          title: 'Telegram Post, Rasm va 9:16 Video Studiyasi',
          desc: 'Rasmlardan yoki qisqa videolardan 8 xil silliq effekt, trend musiqa va haqiqiy H.264 MP4 formatida Telegram uchun tayyor videolar yarating. Rasmiy CapCut shablon havolalari bilan birga ishlaydi.',
          cta: 'Studiyani ochish',
        },
        {
          target: 'chat',
          span: 'side',
          title: 'Jonli O‘zbek AI Ovoz',
          desc: 'Tabiiy Madina va Sardor ovozlari bilan yozmasdan suhbatlashing va ovozli buyruqlar yuboring.',
          cta: 'AI suhbatga o‘tish',
        },
        {
          target: 'admin',
          span: 'third',
          title: 'Avtomatik Hisobot va Grafik',
          desc: 'Har kuni soat 07:00 da obunachilar statistikasi va PNG grafik Telegramga yuboriladi.',
          cta: 'Statistikani ko‘rish',
        },
        {
          target: 'admin',
          span: 'third',
          title: 'Yopiq Xavfsizlik va 30 kunlik Sessiya',
          desc: 'Har bir kirish serverda tasdiqlanadi. Chiqish tugmasi bosilmaguncha qaytadan login so‘ralmaydi.',
          cta: 'Adminlarni boshqarish',
        },
        {
          target: 'architecture',
          span: 'third',
          title: 'Tizim Arxitekturasi va Kod',
          desc: 'Python, React va Express backend tuzilmasini ko‘ring hamda loyihani .zip qilib yuklab oling.',
          cta: 'Arxitekturani ochish',
        },
      ],
    },
    advantages: {
      heading: 'Platforma afzalliklari',
      items: [],
    },
    footer: {
      copyright: 'Barcha huquqlar himoyalangan · Telegram AI ekotizimi',
      aboutLink: 'AI haqida',
      loginLink: 'Tizimga kirish',
      chatLink: 'AI Suhbat',
      studioLink: 'Studio',
      adminLink: 'Admin Panel',
    },
    robot: {
      hideTitle: 'Robotchani yashirish',
      showLabel: 'AI Robotcha',
      idleLines: [
        'Salom! Meni mishka bilan sudrab ko‘ring',
        'Yordam kerakmi? Kirish tugmasini bosing',
        'AI studiya bilan video yasash oson!',
      ],
      dragLines: ['Uchdik!', 'Voy-voy, tezroq!', 'Qayerga olib ketyapsiz?'],
      dropLines: ['Zo‘r joy ekan!', 'Yana o‘ynaymizmi?', 'Men tayyorman!'],
      clickLines: ['Salom do‘stim!', 'NEXUS AI ishga tayyor!', 'Bepul sinab ko‘rish uchun kiring!'],
    },
  },
  ru: {
    nav: {
      home: 'Главная',
      homeShort: 'Главная',
      homeTitle: 'NEXUS AI MANAGER',
      homeSubtitle: 'Искусственный интеллект, управление Telegram и контент-студия.',
      admin: 'Админ-панель',
      adminShort: 'Админ',
      adminTitle: 'Админ CMS и управление сайтом',
      adminSubtitle: 'Изображение входа, тексты, справочник AI, дизайн, админы и статистика.',
      signIn: 'Войти',
      backToSite: 'Назад на сайт',
    },
    hero: {
      eyebrowLeft: 'Закрытая AI-платформа',
      eyebrowRight: 'Экосистема Telegram',
      securedSession: 'Защищённая сессия',
      title: 'Единый центр управления Telegram-каналами и AI-контентом',
      subtitle:
        'Создание текстов, изображений и видео 9:16 с помощью ИИ, живой голосовой чат и автоматизация Telegram-бота — всё в одной быстрой и защищённой системе.',
      primaryCtaPublic: 'Войти в систему',
      primaryCtaAuth: 'Открыть AI-студию и чат',
      secondaryCta: 'Подробнее об AI',
      visualCaption: 'Живые возможности системы',
      visualTitle: 'Студия голоса, фото и видео 9:16',
      visualBtnPublic: 'Войти',
      visualBtnAuth: 'Перейти в студию',
      statsPublic: [
        { label: 'Поддерживаемые языки', value: '3 языка', hint: 'Узбекский · Русский · Английский' },
        { label: 'AI Голос и Видео', value: '9:16 MP4', hint: 'Madina & Sardor' },
        { label: 'Безопасность', value: '30 дней', hint: 'Закрытая админ-сессия' },
      ],
      statsAuthLabels: {
        channels: 'Подключённые каналы',
        posts: 'Опубликовано постов',
        admins: 'Активные админы',
      },
      floatingChips: ['9:16 H.264 Видео', 'Живой AI Голос', 'Отчёт 07:00'],
    },
    marquee: [
      'AI Собеседник',
      'Видеостудия 9:16',
      'Шаблоны CapCut',
      'Нейронный AI Голос',
      'Автопостинг в Telegram',
      'PNG-график отчётов',
      '3 языка (UZ · RU · EN)',
      'Защищённая сессия',
    ],
    quickActionsTitle: 'Быстрые действия',
    quickActions: [
      { target: 'chat', title: 'AI Чат и Голос', desc: 'Задавайте вопросы или управляйте голосом' },
      { target: 'console', title: 'Контент и Видео', desc: 'Создание фото, постов и видео 9:16' },
      { target: 'admin', title: 'Админ CMS Панель', desc: 'Фото входа, тексты и статистика' },
      { target: 'codebase', title: 'Архитектура и Код', desc: 'Файлы проекта и загрузка .zip' },
    ],
    aiGuide: {
      eyebrow: 'Интерактивный гид',
      heading: 'Что такое искусственный интеллект и как он работает?',
      subheading:
        'Разберитесь в сложной технологии простым языком и ежедневно применяйте её в бизнесе, учёбе и творчестве.',
      examplesHeading: 'Практические примеры (нажмите, чтобы скопировать):',
      copy: 'Копировать',
      copied: 'Скопировано',
      tryPublic: 'Войти и попробовать',
      tryAuth: 'Попробовать в AI',
      topics: [
        {
          id: 'what-is-ai',
          title: 'Что такое искусственный интеллект (AI)?',
          shortLabel: 'Что такое AI',
          summary:
            'Современная программная система, способная анализировать, понимать, создавать контент и помогать в принятии решений.',
          details:
            'Искусственный интеллект обучается на огромных массивах текста, изображений, голоса и чисел и общается с человеком на естественном языке. Он автоматизирует рутину и ускоряет творческие и аналитические задачи.',
          examples: [
            'Составляет ежедневный контент-план и идеи для бизнеса',
            'По фото определяет товар и пишет продающее описание',
            'Понимает голосовые команды и управляет каналом',
          ],
        },
        {
          id: 'how-ai-works',
          title: 'Как работает AI?',
          shortLabel: 'Как работает',
          summary:
            'Нейросети анализируют смысл запроса в контексте и пошагово формируют максимально точный и полезный ответ.',
          details:
            'Когда вы отправляете вопрос или задачу, модель разбивает текст на смысловые единицы, сопоставляет их с контекстом диалога и создаёт ответ, код или контент в нужной структуре. Чем точнее цель, тем сильнее результат.',
          examples: [
            'Вопрос → Анализ контекста → Чёткий план или готовый ответ',
            'Фото товара → Визуальный разбор → Заголовок, текст и призыв',
            'Голосовое сообщение → Текст → Выполнение команды в Telegram',
          ],
        },
        {
          id: 'writing',
          title: 'Написание и редактирование текстов',
          shortLabel: 'Тексты и посты',
          summary:
            'За секунды пишет и редактирует посты для Telegram, рекламу, статьи, письма и продающие описания.',
          details:
            'AI создаёт грамотные, живые и вовлекающие тексты на узбекском, русском и английском языках. Он также сокращает, улучшает стиль или адаптирует готовый текст под вашу аудиторию.',
          examples: [
            '«Напиши короткий продающий пост о новой коллекции тортов»',
            '«Сделай этот текст более убедительным и аккуратным»',
            '«Адаптируй и переведи пост на английский и узбекский»',
          ],
        },
        {
          id: 'qa',
          title: 'Точные ответы на вопросы',
          shortLabel: 'Вопросы-ответы',
          summary:
            'Быстрые, структурированные и понятные ответы по бизнесу, маркетингу, технологиям и повседневным задачам.',
          details:
            'Сложные темы разбираются по шагам за считаные минуты. В живом голосовом чате можно задавать вопросы без ввода текста и слышать естественный голосовой ответ.',
          examples: [
            '«Как органически увеличить подписчиков в Telegram-канале?»',
            '«Подготовь вежливый ответ на возражение клиента»',
            '«Какой цепляющий заголовок поставить на первые 3 секунды Reels?»',
          ],
        },
        {
          id: 'coding',
          title: 'Помощь в программировании',
          shortLabel: 'Программирование',
          summary:
            'Практическая помощь с написанием кода, поиском ошибок, разбором алгоритмов и ускорением разработки.',
          details:
            'Создаёт готовые примеры на Python, TypeScript, React, SQL, Bot API и других технологиях, объясняет причины сбоев и предлагает безопасные решения.',
          examples: [
            '«Найди и исправь ошибку в этой функции Python»',
            '«Оптимизируй SQL-запрос, чтобы он работал быстрее»',
            '«Напиши пример inline-кнопок для Telegram-бота»',
          ],
        },
        {
          id: 'analytics',
          title: 'Анализ данных и отчётов',
          shortLabel: 'Аналитика',
          summary:
            'Выделяет главные выводы из цифр, статистики и отчётов, помогая принимать точные решения.',
          details:
            'Анализирует рост канала, активность постов, лучшие темы и время публикаций и предлагает стратегию на следующую неделю. Работает вместе с ежедневными PNG-отчётами.',
          examples: [
            '«Какой тип постов приносит больше всего активности?»',
            '«Сделай краткий вывод по росту за последние 30 дней»',
            '«Подбери оптимальное расписание публикаций на неделю»',
          ],
        },
        {
          id: 'education',
          title: 'Помощь в обучении',
          shortLabel: 'Обучение',
          summary:
            'Объясняет новые навыки, иностранные языки и сложные предметы простым языком, как личный наставник.',
          details:
            'Подстраивается под ваш темп: объясняет тему от базы до продвинутого уровня, составляет тесты и практические задания и приводит понятные примеры.',
          examples: [
            '«Объясни основы SMM за 5 простых шагов»',
            '«Составь упражнения для деловой переписки на английском»',
            '«Подготовь 10 быстрых проверочных вопросов по теме»',
          ],
        },
        {
          id: 'creativity',
          title: 'Креативные идеи и будущее AI',
          shortLabel: 'Идеи и будущее',
          summary:
            'Названия брендов, сценарии видео, акции и умные агенты, которые в будущем автоматизируют бизнес.',
          details:
            'AI не только ускоряет создание контента сегодня, но и открывает новые форматы общения с клиентами. Персональные AI-агенты будут всё более самостоятельно планировать, анализировать и оформлять проекты.',
          examples: [
            '«Придумай 5 необычных заголовков для акции со скидкой»',
            '«Напиши сценарий и призыв для 15-секундного Reels»',
            '«Создай стратегию запуска нового товара в канале»',
          ],
        },
      ],
    },
    capabilities: {
      heading: 'Возможности платформы',
      subheading: 'Каждый модуль подключён к реальному рабочему инструменту.',
      openPublic: 'Открыть после входа',
      items: [
        {
          target: 'console',
          span: 'wide',
          title: 'Студия постов, фото и видео 9:16 для Telegram',
          desc: 'Создавайте готовые видео для Telegram в формате H.264 MP4 из фото или клипов с 8 плавными переходами и трендовой музыкой. Поддержка официальных шаблонов CapCut.',
          cta: 'Открыть студию',
        },
        {
          target: 'chat',
          span: 'side',
          title: 'Живой нейронный AI-голос',
          desc: 'Общайтесь без ввода текста и отправляйте голосовые команды с естественным звучанием Madina и Sardor.',
          cta: 'Перейти в AI-чат',
        },
        {
          target: 'admin',
          span: 'third',
          title: 'Автоотчёты и графики',
          desc: 'Каждый день в 07:00 статистика подписчиков и PNG-график приходят в Telegram.',
          cta: 'Смотреть статистику',
        },
        {
          target: 'admin',
          span: 'third',
          title: 'Закрытый доступ и сессия 30 дней',
          desc: 'Каждый вход проверяется сервером. Повторный логин не требуется до нажатия кнопки выхода.',
          cta: 'Управление админами',
        },
        {
          target: 'architecture',
          span: 'third',
          title: 'Архитектура и исходный код',
          desc: 'Изучайте структуру Python, React и Express и скачивайте проект в формате .zip.',
          cta: 'Открыть архитектуру',
        },
      ],
    },
    advantages: {
      heading: 'Преимущества платформы',
      items: [
        { title: 'Экономия времени', description: 'От запроса до готового поста, фото или Reels 9:16 — всего несколько секунд.' },
        { title: 'Закрытая защита', description: 'Каждая сессия проверяется сервером и надёжно хранится 30 дней.' },
        { title: 'Живой AI-голос', description: 'Естественное общение и чистая речь (Madina & Sardor) на нескольких языках.' },
        { title: 'Единая экосистема', description: 'Сайт, Telegram Mini App и Telegram-бот работают в общей базе.' },
      ],
    },
    footer: {
      copyright: 'Все права защищены · AI-экосистема для Telegram',
      aboutLink: 'Об AI',
      loginLink: 'Войти в систему',
      chatLink: 'AI Чат',
      studioLink: 'Студия',
      adminLink: 'Админ-панель',
    },
    robot: {
      hideTitle: 'Спрятать робота',
      showLabel: 'AI Робот',
      idleLines: [
        'Привет! Попробуй перетащить меня мышкой',
        'Нужна помощь? Нажми «Войти»',
        'Собирать видео в студии очень просто!',
      ],
      dragLines: ['Полетели!', 'Ого, как быстро!', 'Куда мы летим?'],
      dropLines: ['Отличное место!', 'Поиграем ещё?', 'Я готов к работе!'],
      clickLines: ['Привет, друг!', 'NEXUS AI готов помочь!', 'Войди, чтобы попробовать всё!'],
    },
  },
  en: {
    nav: {
      home: 'Home',
      homeShort: 'Home',
      homeTitle: 'NEXUS AI MANAGER',
      homeSubtitle: 'Artificial intelligence, Telegram management, and content studio.',
      admin: 'Admin Panel',
      adminShort: 'Admin',
      adminTitle: 'Admin CMS & Site Control',
      adminSubtitle: 'Login image, copy, AI guide, design, admins, and live statistics.',
      signIn: 'Sign in',
      backToSite: 'Back to site',
    },
    hero: {
      eyebrowLeft: 'Private AI Platform',
      eyebrowRight: 'Telegram ecosystem',
      securedSession: 'Secured session',
      title: 'One command center for Telegram channels and AI content',
      subtitle:
        'Write posts, create images and 9:16 videos, talk with natural AI voice, and automate your Telegram bot — all inside one fast, protected workspace.',
      primaryCtaPublic: 'Sign in',
      primaryCtaAuth: 'Open AI Studio & Chat',
      secondaryCta: 'Explore AI Guide',
      visualCaption: 'Live platform capabilities',
      visualTitle: 'Voice, image & 9:16 video studio',
      visualBtnPublic: 'Sign in',
      visualBtnAuth: 'Open studio',
      statsPublic: [
        { label: 'Supported languages', value: '3 langs', hint: 'Uzbek · Russian · English' },
        { label: 'AI Voice & Video', value: '9:16 MP4', hint: 'Madina & Sardor' },
        { label: 'Session security', value: '30 days', hint: 'Private admin access' },
      ],
      statsAuthLabels: {
        channels: 'Connected channels',
        posts: 'Published posts',
        admins: 'Active admins',
      },
      floatingChips: ['9:16 H.264 Video', 'Live Neural Voice', '07:00 Daily Report'],
    },
    marquee: [
      'AI Assistant',
      '9:16 Video Studio',
      'CapCut Templates',
      'Neural AI Voice',
      'Auto Telegram Posts',
      'PNG Chart Reports',
      'Multilingual (UZ · RU · EN)',
      'Secured Admin Session',
    ],
    quickActionsTitle: 'Quick actions',
    quickActions: [
      { target: 'chat', title: 'AI Chat & Voice', desc: 'Ask anything or control by voice' },
      { target: 'console', title: 'Content & Video', desc: 'Generate posts, visuals & 9:16 reels' },
      { target: 'admin', title: 'Admin CMS Panel', desc: 'Login image, copy & live stats' },
      { target: 'codebase', title: 'Architecture & Code', desc: 'Inspect files and download .zip' },
    ],
    aiGuide: {
      eyebrow: 'Interactive guide',
      heading: 'What is artificial intelligence and how does it work?',
      subheading:
        'Understand complex technology in plain language and use it daily for business, learning, and creative work.',
      examplesHeading: 'Practical examples (click to copy):',
      copy: 'Copy',
      copied: 'Copied',
      tryPublic: 'Sign in to try',
      tryAuth: 'Try in AI',
      topics: [
        {
          id: 'what-is-ai',
          title: 'What is Artificial Intelligence (AI)?',
          shortLabel: 'What is AI',
          summary:
            'A modern software system capable of analyzing, understanding, creating, and assisting with decisions like a smart partner.',
          details:
            'AI learns from vast amounts of text, images, voice, and data to communicate in natural language. It automates repetitive tasks and speeds up both creative and analytical work.',
          examples: [
            'Builds daily content plans and campaign ideas for your brand',
            'Recognizes products in photos and writes sales captions',
            'Understands voice commands to manage your channel',
          ],
        },
        {
          id: 'how-ai-works',
          title: 'How does AI work?',
          shortLabel: 'How it works',
          summary:
            'Neural networks analyze the meaning and context of your request to compose accurate, useful results step by step.',
          details:
            'When you send a prompt, the model breaks text into semantic tokens, compares it against conversation context, and crafts an answer, code snippet, or post. Clear goals produce sharper results.',
          examples: [
            'Question → Context analysis → Structured plan or final answer',
            'Product photo → Visual analysis → Headline, caption & CTA',
            'Voice note → Speech to text → Instant Telegram action',
          ],
        },
        {
          id: 'writing',
          title: 'Writing and editing text',
          shortLabel: 'Writing',
          summary:
            'Drafts and polishes Telegram posts, ad copy, articles, emails, and product descriptions in seconds.',
          details:
            'Produces clear, engaging writing in Uzbek, Russian, and English. It can also shorten, formalize, localize, or adapt existing drafts to match your tone.',
          examples: [
            '“Write a short promo post for a new cake collection”',
            '“Rewrite this caption to sound sharper and more trustworthy”',
            '“Adapt this post into Russian and Uzbek versions”',
          ],
        },
        {
          id: 'qa',
          title: 'Clear answers to questions',
          shortLabel: 'Q&A',
          summary:
            'Fast, structured, easy-to-follow answers across business, marketing, tech, and everyday workflows.',
          details:
            'Breaks down difficult topics step by step in minutes. Use live voice chat to ask questions hands-free and hear natural spoken answers.',
          examples: [
            '“How can I grow a Telegram channel organically?”',
            '“Draft a polite reply to a customer pricing question”',
            '“Give me a strong hook for the first 3 seconds of a Reel”',
          ],
        },
        {
          id: 'coding',
          title: 'Coding assistance',
          shortLabel: 'Coding',
          summary:
            'Practical help writing code, debugging errors, explaining algorithms, and shipping projects faster.',
          details:
            'Generates working examples in Python, TypeScript, React, SQL, Bot API, and more — explaining why bugs happen and suggesting safe fixes.',
          examples: [
            '“Find and fix the bug inside this Python function”',
            '“Optimize this SQL query for faster execution”',
            '“Show an inline keyboard example for a Telegram bot”',
          ],
        },
        {
          id: 'analytics',
          title: 'Data & report analysis',
          shortLabel: 'Analytics',
          summary:
            'Turns numbers, metrics, and reports into clear insights so you can make confident decisions.',
          details:
            'Tracks channel growth, top-performing formats, and best posting times to recommend your next content strategy. Pairs with automated daily PNG chart reports.',
          examples: [
            '“Which post topics drive the highest engagement?”',
            '“Summarize the last 30 days of subscriber growth”',
            '“Suggest optimal posting times for next week”',
          ],
        },
        {
          id: 'education',
          title: 'Learning & education',
          shortLabel: 'Learning',
          summary:
            'Acts as a personal tutor, explaining new skills, languages, and concepts in simple steps.',
          details:
            'Adapts to your pace, guides you from basics to advanced depth, creates quizzes, and explains tricky ideas through fresh examples.',
          examples: [
            '“Teach me SMM fundamentals in 5 simple steps”',
            '“Create practice prompts for business English emails”',
            '“Generate a 10-question quick quiz on this topic”',
          ],
        },
        {
          id: 'creativity',
          title: 'Creative ideas & future possibilities',
          shortLabel: 'Future & Ideas',
          summary:
            'Brand names, video scripts, campaigns, and autonomous AI agents that streamline entire workflows.',
          details:
            'AI accelerates today’s content and unlocks smarter customer conversations tomorrow. Personal AI agents will increasingly handle planning, analysis, and creative production end to end.',
          examples: [
            '“Brainstorm 5 bold headlines for a weekend discount”',
            '“Write a punchy 15-second Reels script and CTA”',
            '“Build a launch plan for introducing a new product”',
          ],
        },
      ],
    },
    capabilities: {
      heading: 'Platform capabilities',
      subheading: 'Every module connects directly to a live working tool.',
      openPublic: 'Sign in to open',
      items: [
        {
          target: 'console',
          span: 'wide',
          title: 'Telegram Post, Image & 9:16 Video Studio',
          desc: 'Turn photos or short clips into ready-to-play H.264 MP4 Telegram videos with 8 smooth transitions and trend music. Works seamlessly with official CapCut templates.',
          cta: 'Open studio',
        },
        {
          target: 'chat',
          span: 'side',
          title: 'Live Neural AI Voice',
          desc: 'Speak naturally without typing and trigger voice commands powered by Madina & Sardor voices.',
          cta: 'Go to AI chat',
        },
        {
          target: 'admin',
          span: 'third',
          title: 'Automated Reports & Charts',
          desc: 'Daily 07:00 subscriber metrics and PNG growth charts delivered straight to Telegram.',
          cta: 'View statistics',
        },
        {
          target: 'admin',
          span: 'third',
          title: 'Private Security & 30-Day Session',
          desc: 'Every login is verified server-side and stays remembered until you explicitly sign out.',
          cta: 'Manage admins',
        },
        {
          target: 'architecture',
          span: 'third',
          title: 'System Architecture & Source',
          desc: 'Explore Python, React, and Express source files and download the project as .zip.',
          cta: 'Open architecture',
        },
      ],
    },
    advantages: {
      heading: 'Platform advantages',
      items: [
        { title: 'Saves hours daily', description: 'Go from prompt to finished post, visual, or 9:16 Reel in seconds.' },
        { title: 'Private by design', description: 'Server-verified sessions remain securely active for 30 days.' },
        { title: 'Natural AI voice', description: 'Smooth speech and text across Uzbek, Russian, and English.' },
        { title: 'One ecosystem', description: 'Web app, Telegram Mini App, and bot share the same backend.' },
      ],
    },
    footer: {
      copyright: 'All rights reserved · Telegram AI ecosystem',
      aboutLink: 'About AI',
      loginLink: 'Sign in',
      chatLink: 'AI Chat',
      studioLink: 'Studio',
      adminLink: 'Admin Panel',
    },
    robot: {
      hideTitle: 'Hide robot buddy',
      showLabel: 'AI Buddy',
      idleLines: [
        'Hi! Try dragging me around with your mouse',
        'Ready to explore? Click Sign in',
        'Making 9:16 videos in Studio is super fun!',
      ],
      dragLines: ['Wheee! Flying!', 'Whoa, so fast!', 'Where are we going?'],
      dropLines: ['Nice spot!', 'Wanna play again?', 'Systems energized!'],
      clickLines: ['Hey friend!', 'NEXUS AI is online!', 'Sign in to try everything!'],
    },
  },
};
