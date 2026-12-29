import React, { useEffect, useState } from 'react';
import { Check, Eye, EyeOff, Shield, User, UserCog, UserPlus, X } from 'lucide-react';
import type { AccountType } from '../lib/siteConfig';

export interface SelectableChannel {
  chatId: number;
  title: string;
  username?: string | null;
}

export interface OwnerPermissionPayload {
  accountType: AccountType;
  canViewChannels: boolean;
  allowedChannelIds: number[];
}

interface AddOwnerPermissionModalProps {
  open: boolean;
  telegramId: number | null;
  displayName?: string | null;
  mode?: 'add' | 'edit';
  initialAccountType?: AccountType;
  initialCanViewChannels?: boolean;
  initialAllowedChannelIds?: number[];
  channels: SelectableChannel[];
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (perms: OwnerPermissionPayload) => void;
}

export const AddOwnerPermissionModal: React.FC<AddOwnerPermissionModalProps> = ({
  open,
  telegramId,
  displayName,
  mode = 'add',
  initialAccountType = 'user',
  initialCanViewChannels = false,
  initialAllowedChannelIds = [],
  channels,
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const [accountType, setAccountType] = useState<AccountType>(initialAccountType);
  const [visMode, setVisMode] = useState<'isolated' | 'shared'>(
    initialCanViewChannels ? 'shared' : 'isolated'
  );
  const [selectedIds, setSelectedIds] = useState<number[]>(initialAllowedChannelIds);

  useEffect(() => {
    if (open) {
      setAccountType(initialAccountType);
      setVisMode(initialCanViewChannels ? 'shared' : 'isolated');
      setSelectedIds(initialAllowedChannelIds);
    }
  }, [open, telegramId, initialAccountType, initialCanViewChannels, initialAllowedChannelIds]);

  if (!open || !telegramId) return null;

  const toggleChannel = (chatId: number) => {
    setSelectedIds((prev) =>
      prev.includes(chatId) ? prev.filter((id) => id !== chatId) : [...prev, chatId]
    );
  };

  const handleConfirm = () => {
    onConfirm({
      accountType,
      canViewChannels: visMode === 'shared',
      allowedChannelIds: visMode === 'shared' ? selectedIds : [],
    });
  };

  const isEdit = mode === 'edit';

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
              {isEdit ? (
                <UserCog className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              ) : (
                <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              )}
              <span>{isEdit ? 'Hisob va kanal ruxsatini tahrirlash' : 'Hisob turi va kanal ruxsati'}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums truncate">
              {displayName ? `${displayName} · ` : ''}ID: {telegramId}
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

        {/* Account type selector: ADMIN vs Foydalanuvchi */}
        <div className="space-y-2">
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
            Hisob turi
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAccountType('admin')}
              className={`text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 ${
                accountType === 'admin'
                  ? 'border-indigo-600 dark:border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35 ring-1 ring-indigo-600/25'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <Shield className={`w-4 h-4 mt-0.5 shrink-0 ${accountType === 'admin' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">ADMIN</div>
                <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5">
                  Admin panel ham ochiq
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAccountType('user')}
              className={`text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 ${
                accountType === 'user'
                  ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-blue-600/25'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <User className={`w-4 h-4 mt-0.5 shrink-0 ${accountType === 'user' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-white">Foydalanuvchi</div>
                <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 mt-0.5">
                  O‘ziga ADMIN, panel yopiq
                </p>
              </div>
            </button>
          </div>
          {accountType === 'user' && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Bu hisob egasiga o‘z sahifasida <strong>ADMIN</strong> deb ko‘rinadi, lekin <strong>Admin panel</strong> va boshqa admin ma’lumotlari umuman ko‘rinmaydi. Adminlar ro‘yxatida esa <strong>Foydalanuvchi</strong> deb chiqadi.
            </p>
          )}
        </div>

        {/* Channel visibility selector */}
        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
            Ulangan kanallar ko‘rinishi
          </p>
          <button
            type="button"
            onClick={() => setVisMode('isolated')}
            className={`w-full text-left p-3.5 rounded-xl border transition-all min-h-[58px] flex items-start gap-3 ${
              visMode === 'isolated'
                ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 ring-1 ring-blue-600/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <span
              className={`mt-0.5 w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                visMode === 'isolated'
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
                {visMode === 'isolated' && (
                  <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Bizning ulangan kanallarimiz umuman ko‘rinmaydi.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setVisMode('shared')}
            className={`w-full text-left p-3.5 rounded-xl border transition-all min-h-[58px] flex items-start gap-3 ${
              visMode === 'shared'
                ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-600/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <span
              className={`mt-0.5 w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                visMode === 'shared'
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
                {visMode === 'shared' && (
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Barcha ulangan kanallarni yoki faqat tanlangan kanallarni ko‘rsatish.
              </p>
            </div>
          </button>
        </div>

        {visMode === 'shared' && (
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
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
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
              visMode === 'isolated'
                ? 'bg-blue-600 hover:bg-blue-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {isEdit ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
            <span>{busy ? 'Saqlanmoqda...' : isEdit ? 'O‘zgarishni saqlash' : 'Tasdiqlab qo‘shish'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
