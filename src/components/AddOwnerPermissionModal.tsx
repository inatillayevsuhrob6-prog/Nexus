import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Shield, UserPlus, X } from 'lucide-react';

export interface SelectableChannel {
  chatId: number;
  title: string;
  username?: string | null;
}

interface AddOwnerPermissionModalProps {
  open: boolean;
  telegramId: number | null;
  channels: SelectableChannel[];
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (perms: { canViewChannels: boolean; allowedChannelIds: number[] }) => void;
}

export const AddOwnerPermissionModal: React.FC<AddOwnerPermissionModalProps> = ({
  open,
  telegramId,
  channels,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const [mode, setMode] = useState<'isolated' | 'shared'>('isolated');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  useEffect(() => {
    if (open) {
      setMode('isolated');
      setSelectedIds([]);
    }
  }, [open, telegramId]);

  if (!open || !telegramId) return null;

  const toggleChannel = (chatId: number) => {
    setSelectedIds((prev) =>
      prev.includes(chatId) ? prev.filter((id) => id !== chatId) : [...prev, chatId]
    );
  };

  const handleConfirm = () => {
    if (mode === 'isolated') {
      onConfirm({ canViewChannels: false, allowedChannelIds: [] });
      return;
    }
    onConfirm({ canViewChannels: true, allowedChannelIds: selectedIds });
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-owner-perm-title"
        className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="add-owner-perm-title"
              className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"
            >
              <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>Kanal ruxsatini tanlang</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
              Yangi ADMIN ID: {telegramId}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Yopish"
            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5">
          {/* Option 1: Alohida (Faqat o'ziga) */}
          <button
            type="button"
            onClick={() => setMode('isolated')}
            className={`w-full text-left p-3.5 rounded-xl border transition-all min-h-[60px] flex items-start gap-3 ${
              mode === 'isolated'
                ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-blue-600/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <span
              className={`mt-0.5 w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                mode === 'isolated'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <EyeOff className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  Alohida (Faqat o‘ziga)
                </span>
                {mode === 'isolated' && (
                  <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Bizning ulangan kanallarimiz bu adminga umuman ko‘rinmaydi.
              </p>
            </div>
          </button>

          {/* Option 2: Bizning kanallarimiz ko'rinsin */}
          <button
            type="button"
            onClick={() => setMode('shared')}
            className={`w-full text-left p-3.5 rounded-xl border transition-all min-h-[60px] flex items-start gap-3 ${
              mode === 'shared'
                ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-600/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <span
              className={`mt-0.5 w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                mode === 'shared'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Eye className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">
                  Bizning kanallarimiz ko‘rinsin
                </span>
                {mode === 'shared' && (
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Barcha ulangan kanallarni yoki faqat tanlangan kanallarni ko‘rsatish.
              </p>
            </div>
          </button>
        </div>

        {mode === 'shared' && (
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
            {channels.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hozircha ulangan kanal yo‘q — kanal ulanganda barcha kanallar ko‘rinadi.
              </p>
            ) : (
              <>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Qaysi kanallar ko‘rinsin? (Hech biri belgilanmasa — barcha ulangan kanallar ko‘rinadi)
                </p>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {channels.map((ch) => {
                    const checked = selectedIds.includes(ch.chatId);
                    return (
                      <label
                        key={ch.chatId}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors min-h-[42px] ${
                          checked
                            ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-300 dark:border-emerald-800 text-slate-900 dark:text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleChannel(ch.chatId)}
                          className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="font-medium block truncate">{ch.title}</span>
                          {ch.username && (
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate block">
                              @{ch.username.replace(/^@/, '')}
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[42px] px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
          >
            Bekor
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className={`min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors disabled:opacity-50 ${
              mode === 'isolated'
                ? 'bg-blue-600 hover:bg-blue-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>{busy ? 'Qo‘shilmoqda...' : 'Tasdiqlab qo‘shish'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
