export type SiteAccent = 'blue' | 'indigo' | 'emerald' | 'rose' | 'amber';
export type SiteGlassColor = 'ocean' | 'emerald' | 'violet' | 'amber' | 'rose' | 'slate';
export type BackdropStyle = 'aurora' | 'cosmic' | 'cyber' | 'prism' | 'matrix' | 'neural' | 'minimal';
export type AccountType = 'admin' | 'user';

export interface UserDesignPrefs {
  accent: SiteAccent;
  glassColor: SiteGlassColor;
  backdropStyle: BackdropStyle;
  defaultTheme: 'light' | 'dark';
  animationsEnabled: boolean;
  cursorEffectEnabled: boolean;
}

export interface BackdropOption {
  id: BackdropStyle;
  label: string;
  description: string;
  previewCss: string;
}

export const BACKDROP_OPTIONS: BackdropOption[] = [
  {
    id: 'aurora',
    label: 'Shimol yog‘dusi',
    description: 'Jonli zumrad, moviy va binafsha to‘lqinlar',
    previewCss: 'linear-gradient(135deg, #042f2e 0%, #0f172a 42%, #312e81 74%, #0d9488 100%)',
  },
  {
    id: 'cosmic',
    label: 'Kosmik tumanlik',
    description: 'Yulduzli koinot va chuqur nebula nurlari',
    previewCss: 'radial-gradient(circle at 25% 30%, #7c3aed 0%, #1e1b4b 45%, #020617 100%)',
  },
  {
    id: 'cyber',
    label: 'Kiber-to‘r',
    description: 'Futuristik ufq to‘ri va neon pulsatsiya',
    previewCss: 'linear-gradient(180deg, #09090b 0%, #172554 58%, #0284c7 100%)',
  },
  {
    id: 'prism',
    label: 'Suyuq prizma',
    description: 'Nur taratuvchi rangdor shisha sharlar',
    previewCss: 'linear-gradient(135deg, #ec4899 0%, #6366f1 50%, #06b6d4 100%)',
  },
  {
    id: 'matrix',
    label: 'Raqamli oqim',
    description: 'Sokinvor harakatlanuvchi neon zarrachalar',
    previewCss: 'linear-gradient(180deg, #022c22 0%, #064e3b 50%, #020617 100%)',
  },
  {
    id: 'neural',
    label: 'Neyron tarmoq',
    description: 'Kursorga ulanuvchi AI tugunlar',
    previewCss: 'radial-gradient(circle at 70% 35%, #2563eb 0%, #0f172a 60%, #020617 100%)',
  },
  {
    id: 'minimal',
    label: 'Toza minimal',
    description: 'Sokin va yengil klassik fon',
    previewCss: 'linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 50%, #94a3b8 100%)',
  },
];

export interface AiTopicItem {
  id: string;
  title: string;
  shortLabel: string;
  summary: string;
  details: string;
  examples: string[];
}

export interface AdvantageItem {
  title: string;
  description: string;
}

export interface SiteConfig {
  login: {
    badgeText: string;
    title: string;
    subtitle: string;
    pricingTitle: string;
    priceLabel: string;
    phoneLabel: string;
    phoneNumber: string;
    includesTitle: string;
    features: string[];
    imageDataUrl: string | null;
    showLoginFeatures: boolean;
  };
  home: {
    heroTitle: string;
    heroSubtitle: string;
    heroCtaLabel: string;
    heroSecondaryLabel: string;
    aboutHeading: string;
    aboutSubheading: string;
    advantages: AdvantageItem[];
  };
  aiTopics: AiTopicItem[];
  design: {
    accent: SiteAccent;
    glassColor?: SiteGlassColor;
    backdropStyle?: BackdropStyle;
    animationsEnabled: boolean;
    cursorEffectEnabled: boolean;
    defaultTheme: 'light' | 'dark';
  };
  updatedAt: string | null;
}

export interface OwnerPermissions {
  accountType?: AccountType;
  canViewChannels: boolean;
  allowedChannelIds: number[];
}

export interface SiteStats {
  channelsCount: number;
  totalPublishedPosts: number;
  ownersCount: number;
  activeSessionsCount: number;
  scheduledPostsCount: number;
  remindersCount: number;
  globalStopAll: boolean;
  botLanguage: 'uz' | 'ru' | 'en';
  updatedAt: string | null;
  currentUserIsSuperAdmin?: boolean;
  currentUserIsRootOwner?: boolean;
  currentUserIsPanelAdmin?: boolean;
  currentUserAccountType?: AccountType;
  currentUserCanViewChannels?: boolean;
}

export interface GlassThemeTokens {
  label: string;
  swatch: string;
  dockBg: string;
  dockBorder: string;
  lensBg: string;
  lensBorder: string;
  lensGlow: string;
  activeIcon: string;
  activeDropShadow: string;
  inactiveIcon: string;
}

export const GLASS_THEME_MAP: Record<SiteGlassColor, GlassThemeTokens> = {
  ocean: {
    label: 'Ko‘k shisha',
    swatch: '#38bdf8',
    dockBg:
      'linear-gradient(145deg, rgba(28, 45, 68, 0.78) 0%, rgba(12, 22, 38, 0.86) 55%, rgba(22, 41, 66, 0.82) 100%)',
    dockBorder: 'rgba(241, 245, 249, 0.36)',
    lensBg:
      'radial-gradient(120% 90% at 30% 10%, rgba(255,255,255,0.28) 0%, rgba(125,211,252,0.12) 45%, rgba(15,23,42,0.36) 100%), linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(148,163,184,0.06) 50%, rgba(56,189,248,0.14) 100%)',
    lensBorder: 'rgba(241, 245, 249, 0.52)',
    lensGlow: 'rgba(125, 211, 252, 0.45)',
    activeIcon: '#7dd3fc',
    activeDropShadow: 'drop-shadow(0 0 10px rgba(125, 211, 252, 0.82))',
    inactiveIcon: 'rgba(226, 232, 240, 0.8)',
  },
  emerald: {
    label: 'Zumrad shisha',
    swatch: '#34d399',
    dockBg:
      'linear-gradient(145deg, rgba(16, 46, 42, 0.8) 0%, rgba(8, 24, 24, 0.88) 55%, rgba(14, 42, 36, 0.82) 100%)',
    dockBorder: 'rgba(209, 250, 229, 0.34)',
    lensBg:
      'radial-gradient(120% 90% at 30% 10%, rgba(255,255,255,0.26) 0%, rgba(110,231,183,0.14) 45%, rgba(6,28,24,0.38) 100%), linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(52,211,153,0.12) 100%)',
    lensBorder: 'rgba(209, 250, 229, 0.5)',
    lensGlow: 'rgba(52, 211, 153, 0.44)',
    activeIcon: '#6ee7b7',
    activeDropShadow: 'drop-shadow(0 0 10px rgba(110, 231, 183, 0.82))',
    inactiveIcon: 'rgba(226, 232, 240, 0.8)',
  },
  violet: {
    label: 'Binafsha shisha',
    swatch: '#a78bfa',
    dockBg:
      'linear-gradient(145deg, rgba(38, 30, 68, 0.8) 0%, rgba(18, 14, 38, 0.88) 55%, rgba(34, 26, 62, 0.82) 100%)',
    dockBorder: 'rgba(237, 233, 254, 0.36)',
    lensBg:
      'radial-gradient(120% 90% at 30% 10%, rgba(255,255,255,0.26) 0%, rgba(196,181,253,0.14) 45%, rgba(24,18,48,0.38) 100%), linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(167,139,250,0.14) 100%)',
    lensBorder: 'rgba(237, 233, 254, 0.52)',
    lensGlow: 'rgba(167, 139, 250, 0.46)',
    activeIcon: '#c4b5fd',
    activeDropShadow: 'drop-shadow(0 0 10px rgba(196, 181, 253, 0.84))',
    inactiveIcon: 'rgba(226, 232, 240, 0.8)',
  },
  amber: {
    label: 'Oltin shisha',
    swatch: '#fbbf24',
    dockBg:
      'linear-gradient(145deg, rgba(48, 36, 24, 0.82) 0%, rgba(24, 18, 14, 0.9) 55%, rgba(44, 32, 22, 0.84) 100%)',
    dockBorder: 'rgba(254, 243, 199, 0.34)',
    lensBg:
      'radial-gradient(120% 90% at 30% 10%, rgba(255,255,255,0.26) 0%, rgba(252,211,77,0.14) 45%, rgba(30,22,14,0.38) 100%), linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(251,191,36,0.14) 100%)',
    lensBorder: 'rgba(254, 243, 199, 0.5)',
    lensGlow: 'rgba(251, 191, 36, 0.42)',
    activeIcon: '#fcd34d',
    activeDropShadow: 'drop-shadow(0 0 10px rgba(252, 211, 77, 0.78))',
    inactiveIcon: 'rgba(241, 245, 249, 0.8)',
  },
  rose: {
    label: 'Yoqut shisha',
    swatch: '#fb7185',
    dockBg:
      'linear-gradient(145deg, rgba(52, 24, 36, 0.82) 0%, rgba(26, 12, 20, 0.9) 55%, rgba(48, 22, 34, 0.84) 100%)',
    dockBorder: 'rgba(255, 228, 230, 0.34)',
    lensBg:
      'radial-gradient(120% 90% at 30% 10%, rgba(255,255,255,0.26) 0%, rgba(253,164,175,0.14) 45%, rgba(34,14,24,0.38) 100%), linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(251,113,133,0.14) 100%)',
    lensBorder: 'rgba(255, 228, 230, 0.5)',
    lensGlow: 'rgba(251, 113, 133, 0.44)',
    activeIcon: '#fda4af',
    activeDropShadow: 'drop-shadow(0 0 10px rgba(253, 164, 175, 0.82))',
    inactiveIcon: 'rgba(241, 245, 249, 0.8)',
  },
  slate: {
    label: 'Kumush shisha',
    swatch: '#cbd5e1',
    dockBg:
      'linear-gradient(145deg, rgba(36, 44, 56, 0.78) 0%, rgba(16, 22, 30, 0.86) 55%, rgba(30, 38, 50, 0.82) 100%)',
    dockBorder: 'rgba(248, 250, 252, 0.4)',
    lensBg:
      'radial-gradient(120% 90% at 30% 10%, rgba(255,255,255,0.32) 0%, rgba(226,232,240,0.12) 45%, rgba(15,23,42,0.36) 100%), linear-gradient(180deg, rgba(255,255,255,0.16) 0%, rgba(226,232,240,0.12) 100%)',
    lensBorder: 'rgba(248, 250, 252, 0.58)',
    lensGlow: 'rgba(226, 232, 240, 0.42)',
    activeIcon: '#f8fafc',
    activeDropShadow: 'drop-shadow(0 0 10px rgba(248, 250, 252, 0.78))',
    inactiveIcon: 'rgba(203, 213, 225, 0.82)',
  },
};

export const ACCENT_THEME_MAP: Record<
  SiteAccent,
  {
    label: string;
    primaryBg: string;
    primaryHover: string;
    primaryText: string;
    softBg: string;
    softBorder: string;
    swatch: string;
    ring: string;
    glow: string;
  }
> = {
  blue: {
    label: 'Kobalt ko‘k',
    primaryBg: 'bg-blue-600',
    primaryHover: 'hover:bg-blue-700',
    primaryText: 'text-blue-600 dark:text-blue-400',
    softBg: 'bg-blue-50 dark:bg-blue-950/40',
    softBorder: 'border-blue-200 dark:border-blue-900/60',
    swatch: '#2563eb',
    ring: 'focus:ring-blue-500/40',
    glow: 'rgba(37, 99, 235, 0.22)',
  },
  indigo: {
    label: 'Chuqur indigo',
    primaryBg: 'bg-indigo-600',
    primaryHover: 'hover:bg-indigo-700',
    primaryText: 'text-indigo-600 dark:text-indigo-400',
    softBg: 'bg-indigo-50 dark:bg-indigo-950/40',
    softBorder: 'border-indigo-200 dark:border-indigo-900/60',
    swatch: '#4f46e5',
    ring: 'focus:ring-indigo-500/40',
    glow: 'rgba(79, 70, 229, 0.22)',
  },
  emerald: {
    label: 'Zumrad yashil',
    primaryBg: 'bg-emerald-600',
    primaryHover: 'hover:bg-emerald-700',
    primaryText: 'text-emerald-600 dark:text-emerald-400',
    softBg: 'bg-emerald-50 dark:bg-emerald-950/40',
    softBorder: 'border-emerald-200 dark:border-emerald-900/60',
    swatch: '#059669',
    ring: 'focus:ring-emerald-500/40',
    glow: 'rgba(5, 150, 105, 0.22)',
  },
  rose: {
    label: 'Yoqut qizil',
    primaryBg: 'bg-rose-600',
    primaryHover: 'hover:bg-rose-700',
    primaryText: 'text-rose-600 dark:text-rose-400',
    softBg: 'bg-rose-50 dark:bg-rose-950/40',
    softBorder: 'border-rose-200 dark:border-rose-900/60',
    swatch: '#e11d48',
    ring: 'focus:ring-rose-500/40',
    glow: 'rgba(225, 29, 72, 0.22)',
  },
  amber: {
    label: 'Issiq oltin',
    primaryBg: 'bg-amber-600',
    primaryHover: 'hover:bg-amber-700',
    primaryText: 'text-amber-600 dark:text-amber-400',
    softBg: 'bg-amber-50 dark:bg-amber-950/40',
    softBorder: 'border-amber-200 dark:border-amber-900/60',
    swatch: '#d97706',
    ring: 'focus:ring-amber-500/40',
    glow: 'rgba(217, 119, 6, 0.22)',
  },
};

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  login: {
    badgeText: 'Ruxsat yo‘q · Yopiq tizim',
    title: 'Kirish huquqiga ega emassiz',
    subtitle:
      'Ushbu sayt va Telegram bot begonalar uchun mutlaqo yopilgan. Kirish faqat tasdiqlangan ADMIN larga ruxsat etilgan.',
    pricingTitle: 'Admin bo‘lish va kirish huquqini olish',
    priceLabel: 'Admin huquqi: 100 000 so‘m',
    phoneLabel: 'To‘lov va ulanish uchun telefon qiling:',
    phoneNumber: '+998 91 070 73 38',
    includesTitle: '100 000 so‘m ichiga nimalar kiradi:',
    features: [
      'AI Suhbatdosh — O‘zbek, rus va ingliz tillarida shaxsiy yordamchi (sayt va Telegram botda)',
      'AI Kontent Generator va Rasmlar — kanalingiz mavzusiga mos tayyor postlar va rasmlar yaratish',
      'Kanalni Avtomatik Boshqarish — postlarni tahrirlash, vaqt belgilash va bir tugmada joylash',
      'Har kuni soat 07:00 Hisobot va PNG Grafik — obunachilar statistikasi va tonggi xabarnoma',
      'Sayt va Telegram Mini Ilovaga To‘liq Kirish — ID ingiz tasdiqlangan ADMIN ro‘yxatiga qo‘shiladi',
    ],
    imageDataUrl: null,
    showLoginFeatures: true,
  },
  home: {
    heroTitle: 'Telegram kanallar va AI kontent uchun yagona boshqaruv markazi',
    heroSubtitle:
      'Sun’iy intellekt yordamida matn yozish, rasm va 9:16 videolar tayyorlash, ovozli suhbat va Telegram bot avtomatizatsiyasi — barchasi bitta tezkor, himoyalangan tizimda.',
    heroCtaLabel: 'AI Studio va Suhbatni ochish',
    heroSecondaryLabel: 'AI haqida batafsil',
    aboutHeading: 'Sun’iy intellekt nima va u qanday ishlaydi?',
    aboutSubheading:
      'Murakkab texnologiyani oddiy tilda tushunib oling va har kuni biznesingiz, o‘qishingiz hamda ijodingizda unumli foydalaning.',
    advantages: [
      {
        title: 'Vaqt tejalishi',
        description: 'So‘rovdan tayyor post, rasm yoki 9:16 Reels videoga qadar atigi bir necha soniya.',
      },
      {
        title: 'Yopiq xavfsizlik',
        description: 'Har bir sessiya serverda tekshiriladi va 30 kun davomida ishonchli saqlanadi.',
      },
      {
        title: 'Sof o‘zbek tili',
        description: 'Matnlar va jonli AI ovoz (Madina & Sardor) tabiiy, tushunarli o‘zbek tilida ishlaydi.',
      },
      {
        title: 'Bitta ekotizim',
        description: 'Veb sayt, Telegram Mini App va Telegram bot yagona ma’lumotlar bazasida ishlaydi.',
      },
    ],
  },
  aiTopics: [
    {
      id: 'what-is-ai',
      title: 'Sun’iy intellekt (AI) nima?',
      shortLabel: 'AI nima?',
      summary:
        'Inson tafakkuriga o‘xshash tahlil, tushunish, yaratish va qaror qabul qilish qobiliyatiga ega zamonaviy dasturiy tizim.',
      details:
        'Sun’iy intellekt katta hajmdagi matn, rasm, ovoz va raqamlarni o‘rganib, inson bilan tabiiy tilda muloqot qiladi. U takroriy ishlarni avtomatlashtiradi va ijodiy hamda tahliliy vazifalarda tezkor yordamchi bo‘lib xizmat qiladi.',
      examples: [
        'Biznesingiz uchun kunlik post va g‘oyalar rejasini tuzadi',
        'Rasmga qarab mahsulotni aniqlab, sotuvchi tavsif yozadi',
        'Ovozli buyruqlarni tushunib, kanalni boshqaradi',
      ],
    },
    {
      id: 'how-ai-works',
      title: 'AI qanday ishlaydi?',
      shortLabel: 'Qanday ishlaydi',
      summary:
        'Neyron tarmoqlar so‘rov mazmunini kontekst bo‘yicha tahlil qilib, eng aniq va foydali javobni bosqichma-bosqich tuzadi.',
      details:
        'Siz savol yoki buyruq yuborganingizda, model matnni ma’no birliklariga ajratadi, oldingi suhbat konteksti bilan solishtiradi va eng mos tuzilmada javob, kod yoki kontent yaratadi. Natija qanchalik aniq bo‘lishi siz bergan maqsad va izohga bog‘liq.',
      examples: [
        'Savol → Kontekst tahlili → Aniq reja yoki tayyor javob',
        'Mahsulot rasmi → Vizual tahlil → Sarlavha, matn va chaqiruv',
        'Ovozli xabar → Matnga aylantirish → Telegram buyruq ijrosi',
      ],
    },
    {
      id: 'writing',
      title: 'Matn yozish va tahrirlash',
      shortLabel: 'Matn va post',
      summary:
        'Telegram postlar, reklama matnlari, maqolalar, xatlar va sotuvchi tavsiflarni soniyalarda yozib beradi va tahrirlaydi.',
      details:
        'AI o‘zbek, rus va ingliz tillarida grammatik toza, o‘quvchiga qiziq va harakatga undaydigan matnlar tayyorlaydi. Shuningdek mavjud matningizni qisqartiradi, rasmiylashtiradi yoki reklama uslubiga moslashtiradi.',
      examples: [
        '«Yangi tortlar to‘plami haqida qisqa sotuvchi post yoz»',
        '«Ushbu matnni yanada ishonarli va chiroyli tahrirla»',
        '«Postni rus va ingliz tillariga ham moslab tarjima qil»',
      ],
    },
    {
      id: 'qa',
      title: 'Savollarga aniq javob berish',
      shortLabel: 'Savol-javob',
      summary:
        'Biznes, marketing, texnologiya va kundalik masalalar bo‘yicha tezkor, tuzilgan va tushunarli javoblar.',
      details:
        'Murakkab mavzularni bir necha daqiqada qadam-baqadam tushuntirib beradi. Jonli ovozli suhbat orqali yozmasdan ham savol berish va tabiiy o‘zbek ovozida javob eshitish mumkin.',
      examples: [
        '«Telegram kanal obunachilarini qanday organik oshirsa bo‘ladi?»',
        '«Mijoz e’tiroziga muloyim javob matnini tayyorla»',
        '«Reels videosining dastlabki 3 soniyasida qanday sarlavha qo‘yay?»',
      ],
    },
    {
      id: 'coding',
      title: 'Dasturlashda yordam berish',
      shortLabel: 'Dasturlash',
      summary:
        'Kod yozish, xatolarni topish, algoritm tushuntirish va loyihani tezroq rivojlantirishda amaliy ko‘mak.',
      details:
        'Python, TypeScript, React, SQL, Bot API va boshqa ko‘plab texnologiyalar bo‘yicha tayyor namunalar tuzadi, murakkab xatolarning sababini izohlaydi va xavfsiz yechimlar taklif qiladi.',
      examples: [
        '«Ushbu Python funksiyadagi xatoni topib, tuzatib ber»',
        '«SQL so‘rovini tezroq ishlashi uchun optimallashtir»',
        '«Telegram bot uchun inline tugmalar namunasini yoz»',
      ],
    },
    {
      id: 'analytics',
      title: 'Ma’lumotlarni tahlil qilish',
      shortLabel: 'Tahlil',
      summary:
        'Raqamlar, statistika va hisobotlardan muhim xulosalarni ajratib, aniq qarorlar qabul qilishga yordam beradi.',
      details:
        'Kanal o‘sishi, postlar faolligi, eng ko‘p natija bergan mavzular va vaqtlarni tahlil qilib, keyingi haftalik kontent strategiyasini tavsiya etadi. Har kuni ertalabki avtomatik PNG grafikli hisobotlar bilan birga ishlaydi.',
      examples: [
        '«Qaysi turdagi postlar ko‘proq faollik keltirmoqda?»',
        '«Oxirgi 30 kunlik o‘sish tendensiyasini qisqa xulosa qil»',
        '«Keyingi hafta uchun eng maqbul nashr vaqtlarini belgilab ber»',
      ],
    },
    {
      id: 'education',
      title: 'Ta’lim va o‘rganishda yordam',
      shortLabel: 'Ta’lim',
      summary:
        'Yangi ko‘nikmalar, chet tillari va murakkab fanlarni shaxsiy repetitor kabi oddiy tilda o‘rgatadi.',
      details:
        'Har bir mavzuni boshlang‘ichdan chuqur darajagacha tushuntiradi, test savollari va amaliy mashqlar tuzadi. Foydalanuvchi tezligiga moslashib, tushunarsiz joylarni boshqacha misollar bilan qayta izohlaydi.',
      examples: [
        '«SMM asoslarini 5 ta oddiy bosqichda tushuntirib ber»',
        '«Ingliz tilida biznes yozishmalar uchun mashq savollari tuz»',
        '«Mavzu bo‘yicha 10 ta tezkor savol-javob tayyorla»',
      ],
    },
    {
      id: 'creativity',
      title: 'Ijodiy g‘oyalar va kelajak imkoniyatlari',
      shortLabel: 'Ijod & Kelajak',
      summary:
        'Brend nomlari, video ssenariylar, aksiyalar va kelajakda biznesni to‘liq avtomatlashtiradigan aqlli tizimlar.',
      details:
        'AI nafaqat bugungi kontentni tezlashtiradi, balki yangi g‘oyalar, mahsulot taqdimotlari va mijozlar bilan uzluksiz muloqot tizimlarini yaratishga yo‘l ochadi. Yaqin kelajakda shaxsiy AI agentlar rejalashtirish, tahlil va dizaynni yanada mustaqil bajaradi.',
      examples: [
        '«Chegirma aksiyasi uchun 5 ta noodatiy sarlavha o‘ylab top»',
        '«15 soniyali Reels videosi uchun ssenariy va chaqiruv tuz»',
        '«Yangi mahsulotni kanalga tanishtirish strategiyasini yarat»',
      ],
    },
  ],
  design: {
    accent: 'blue',
    glassColor: 'ocean',
    animationsEnabled: true,
    cursorEffectEnabled: true,
    defaultTheme: 'light',
  },
  updatedAt: null,
};

export function formatPhoneHref(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, '');
  return cleaned ? `tel:${cleaned}` : 'tel:+998910707338';
}
