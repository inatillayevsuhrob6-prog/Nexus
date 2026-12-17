import React, { useEffect, useState } from 'react';
import { FileCode2 } from 'lucide-react';
import type { AppLang, Translations } from '../i18n';

const DB_TABLES: Record<AppLang, Array<[string, string]>> = {
  uz: [
    ['owners', 'Ikki nafar ADMIN profili, tili, 07:00/21:00 hisobot sozlamalari'],
    ['channels', 'Cheksiz ulangan kanallar, Chat ID, admin huquqlari va muhokama guruhi ID'],
    ['channel_settings', 'Har bir kanalning mavzusi, yozish uslubi, hashtag va imzosi'],
    ['posts', 'Matn, rasm, video, album, tugmali postlar, reja va nashr holati'],
    ['post_approvals', 'UniqueConstraint(post_id, decision) bilan 2-admin race-condition qulfi'],
    ['scheduled_tasks', 'APScheduler vazifalari va server restartidan keyingi tiklash'],
    ['statistics', 'Kunlik/haftalik/oylik obunachilar dinamikasi va Bot API cheklov izohi'],
    ['comments', 'Muhokama guruhidagi izohlar, spam/savol tahlili va javob tasdiqlash'],
    ['ai_conversations', 'Har bir ADMIN uchun alohida ajratilgan suhbat tarixi'],
    ['ai_memory', 'Foydalanuvchi ruxsati bilan shifrlanadigan uzoq muddatli xotira'],
    ['reminders', 'Shaxsiy eslatmalar va vaqti'],
    ['audit_logs', 'Barcha ADMIN harakatlari va begona kirish urinishlari jurnali'],
    ['system_settings', 'STOP ALL global favqulodda to‘xtatish holati va tizim sozlamari'],
  ],
  ru: [
    ['owners', 'Профили двух админов, язык, настройки отчётов 07:00/21:00'],
    ['channels', 'Безлимитное число каналов, Chat ID, права администратора и группа обсуждения'],
    ['channel_settings', 'Тематика каждого канала, стиль письма, хэштеги и подпись'],
    ['posts', 'Тексты, фото, видео, альбомы, кнопки, статус одобрения и публикации'],
    ['post_approvals', 'Блокировка гонки 2 админов через UniqueConstraint(post_id, decision)'],
    ['scheduled_tasks', 'Задачи APScheduler и восстановление после перезапуска сервера'],
    ['statistics', 'Динамика подписчиков и пояснение ограничений Telegram Bot API'],
    ['comments', 'Комментарии из группы обсуждения, анализ спама/вопросов и одобрение ответов'],
    ['ai_conversations', 'Изолированная история диалогов для каждого ADMIN'],
    ['ai_memory', 'Долговременная память с шифрованием по согласию админа'],
    ['reminders', 'Личные напоминания и расписание'],
    ['audit_logs', 'Журнал всех действий ADMIN и попыток несанкционированного доступа'],
    ['system_settings', 'Состояние экстренной остановки STOP ALL и системные параметры'],
  ],
  en: [
    ['owners', 'Two ADMIN profiles, language, and 07:00/21:00 reporting preferences'],
    ['channels', 'Unlimited connected channels, Chat ID, admin rights, and discussion group'],
    ['channel_settings', 'Per-channel topic, writing style, hashtags, and footer signature'],
    ['posts', 'Text, image, video, album, button posts, schedule, and approval status'],
    ['post_approvals', '2-admin race-condition lock via UniqueConstraint(post_id, decision)'],
    ['scheduled_tasks', 'APScheduler jobs persisted across server restarts'],
    ['statistics', 'Daily/weekly/monthly subscriber trends and Bot API limitation notes'],
    ['comments', 'Discussion comments, spam/question triage, and reply approval'],
    ['ai_conversations', 'Isolated AI conversation history per ADMIN'],
    ['ai_memory', 'Long-term memory encrypted only with explicit user permission'],
    ['reminders', 'Personal reminders and trigger times'],
    ['audit_logs', 'Complete audit log of ADMIN actions and unauthorized attempts'],
    ['system_settings', 'Global STOP ALL emergency halt state and system settings'],
  ],
};

const SCHEDULES: Record<AppLang, Array<[string, string]>> = {
  uz: [
    ['07:00 (Har kuni · Asia/Tashkent)', 'Ikkala ADMIN ga tonggi salomlashuv, hol-ahvol tugmalari, kanal statistikasi va grafik PNG'],
    ['21:00 (Har kuni · Asia/Tashkent)', 'Barcha ulangan kanallar bo‘yicha kechki kunlik statistika va grafik'],
    ['20:00 (Har yakshanba · Asia/Tashkent)', 'Haftalik tahliliy hisobot va obunachilar o‘sish dinamikasi'],
    ['Doimiy (SQLAlchemyJobStore)', 'Tasdiqlangan rejalashtirilgan postlar va eslatmalar'],
  ],
  ru: [
    ['07:00 (Ежедневно · Asia/Tashkent)', 'Утреннее приветствие, кнопки настроения, статистика каналов и PNG-график'],
    ['21:00 (Ежедневно · Asia/Tashkent)', 'Вечерняя сводка и графики по всем подключённым каналам'],
    ['20:00 (Каждое воскресенье · Asia/Tashkent)', 'Еженедельный аналитический отчёт и динамика подписчиков'],
    ['Постоянно (SQLAlchemyJobStore)', 'Одобренные отложенные посты и напоминания'],
  ],
  en: [
    ['07:00 (Daily · Asia/Tashkent)', 'Morning greeting, mood buttons, channel stats, and PNG chart to both admins'],
    ['21:00 (Daily · Asia/Tashkent)', 'Evening daily statistics and charts across all connected channels'],
    ['20:00 (Every Sunday · Asia/Tashkent)', 'Weekly analytics report and subscriber growth trend'],
    ['Persistent (SQLAlchemyJobStore)', 'Approved scheduled posts and personal reminders'],
  ],
};

interface ArchitectureViewProps {
  onOpenEnvFile?: () => void;
  authToken?: string;
  lang: AppLang;
  t: Translations['architecture'];
}

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({ onOpenEnvFile, authToken, lang, t }) => {
  const [status, setStatus] = useState<{ telegramBotActive: boolean; ownersConfigured: number }>({
    telegramBotActive: false,
    ownersConfigured: 0,
  });

  useEffect(() => {
    fetch('/api/studio/provider', {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setStatus({
          telegramBotActive: Boolean(data.telegramBotActive),
          ownersConfigured: Number(data.ownersConfigured ?? 0),
        });
      })
      .catch(() => {});
  }, [authToken]);

  return (
    <div className="space-y-6">
      {/* Bot Token & 2 Owners Configuration Guide */}
      <section className="p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {t.setupTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {status.telegramBotActive ? t.activeBotNote(status.ownersConfigured) : t.inactiveBotNote}
            </p>
          </div>
          {onOpenEnvFile && (
            <button
              type="button"
              onClick={onOpenEnvFile}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
              <span>{t.viewEnvBtn}</span>
            </button>
          )}
        </div>

        <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
{`# AI Studio (Settings -> Secrets) / nexus_ai_manager/.env:
BOT_TOKEN=1234567890:AAH...       # @BotFather Telegram Bot Token
OWNER_ID_1=123456789              # Admin #1 Telegram ID (@userinfobot)
OWNER_ID_2=987654321              # Admin #2 Telegram ID
GROQ_API_KEY=gsk_...              # Groq API Key (console.groq.com)
GEMINI_API_KEY=...                # Gemini API Key (AI topic image generation)`}
        </pre>
      </section>

      <section className="p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {t.schemaTitle}
          </h2>
          <span className="text-xs text-slate-500">SQLAlchemy 2 Async + Alembic</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 pr-4 font-medium">{t.tableCol}</th>
                <th className="py-2 font-medium">{t.purposeCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {DB_TABLES[lang].map(([name, desc]) => (
                <tr key={name} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4 font-mono font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">
                    {name}
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-300">{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t.schedulerTitle}
          </h3>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            {SCHEDULES[lang].map(([time, desc]) => (
              <div key={time} className="py-2.5 space-y-1">
                <div className="font-mono font-medium text-slate-900 dark:text-slate-100">{time}</div>
                <div className="text-slate-600 dark:text-slate-400">{desc}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            {t.dockerTitle}
          </h3>
          <pre className="p-3.5 bg-slate-950 text-slate-100 rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
{`cd nexus_ai_manager
cp .env.example .env
docker compose up -d --build

# Run test suite:
pytest -v

# Create backup:
./scripts/backup.sh`}
          </pre>
        </section>
      </div>
    </div>
  );
};
