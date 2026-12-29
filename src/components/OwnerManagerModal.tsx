import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Trash2, UserPlus, Users, X } from 'lucide-react';
import type { Translations } from '../i18n';
import type { AuthOwnerProfile } from './LockScreen';
import { AddOwnerPermissionModal, type SelectableChannel } from './AddOwnerPermissionModal';

interface OwnerEntry extends AuthOwnerProfile {
  isSelf?: boolean;
}

interface OwnerManagerModalProps {
  open: boolean;
  onClose: () => void;
  authToken: string;
  onAuthExpired: () => void;
  onOwnersUpdated?: () => void;
  t: Translations['console'];
}

const ModalAvatar: React.FC<{
  owner: OwnerEntry;
  authToken: string;
}> = ({ owner, authToken }) => {
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const initial = (owner.fullName || owner.username || 'A').trim().slice(0, 1).toUpperCase();

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setBlobSrc(null);
    if (!owner.avatarUrl || !authToken) {
      return () => {
        active = false;
      };
    }

    fetch(owner.avatarUrl, {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobSrc(objectUrl);
      })
      .catch(() => {});

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [owner.avatarUrl, owner.id, authToken]);

  if (blobSrc) {
    return (
      <img
        src={blobSrc}
        alt={owner.fullName || 'Admin'}
        referrerPolicy="no-referrer"
        onError={() => setBlobSrc(null)}
        className="w-7 h-7 rounded-full object-cover shrink-0 bg-slate-200 dark:bg-slate-700"
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center shrink-0"
    >
      {initial}
    </span>
  );
};

export const OwnerManagerModal: React.FC<OwnerManagerModalProps> = ({
  open,
  onClose,
  authToken,
  onAuthExpired,
  onOwnersUpdated,
  t,
}) => {
  const [owners, setOwners] = useState<OwnerEntry[]>([]);
  const [availableChannels, setAvailableChannels] = useState<SelectableChannel[]>([]);
  const [viewerIsSuperAdmin, setViewerIsSuperAdmin] = useState<boolean>(false);
  const [loadingList, setLoadingList] = useState<boolean>(false);
  const [newOwnerId, setNewOwnerId] = useState<string>('');
  const [pendingOwnerId, setPendingOwnerId] = useState<number | null>(null);
  const [adding, setAdding] = useState<boolean>(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadOwners = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch('/api/studio/owners', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as {
        owners?: OwnerEntry[];
        availableChannels?: SelectableChannel[];
        currentUserIsSuperAdmin?: boolean;
      };
      if (res.ok && Array.isArray(data.owners)) {
        setOwners(data.owners);
        setAvailableChannels(Array.isArray(data.availableChannels) ? data.availableChannels : []);
        setViewerIsSuperAdmin(Boolean(data.currentUserIsSuperAdmin));
      }
    } catch {
      // Non-fatal
    } finally {
      setLoadingList(false);
    }
  }, [authToken, onAuthExpired]);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      void loadOwners();
    }
  }, [open, loadOwners]);

  if (!open) return null;

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const numericId = Number(newOwnerId.trim());
    if (!Number.isInteger(numericId) || numericId <= 0) {
      setFeedback({ type: 'err', text: t.telegramIdPlaceholder });
      return;
    }
    setFeedback(null);
    setPendingOwnerId(numericId);
  };

  const handleConfirmAdd = async (perms: { canViewChannels: boolean; allowedChannelIds: number[] }) => {
    if (!pendingOwnerId) return;
    const numericId = pendingOwnerId;
    setAdding(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/studio/owners/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          telegramId: numericId,
          canViewChannels: perms.canViewChannels,
          allowedChannelIds: perms.allowedChannelIds,
        }),
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as {
        owner?: OwnerEntry;
        owners?: OwnerEntry[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Error');
      if (Array.isArray(data.owners)) setOwners(data.owners);
      setNewOwnerId('');
      setPendingOwnerId(null);
      const namePart = data.owner?.fullName || `ID ${numericId}`;
      const chNote = perms.canViewChannels
        ? perms.allowedChannelIds.length > 0
          ? `(${perms.allowedChannelIds.length} ta tanlangan kanal ochiq)`
          : '(barcha kanallar ochiq)'
        : '(alohida — bizning kanallar yopiq)';
      setFeedback({ type: 'ok', text: `✓ ${namePart} ADMIN sifatida qo‘shildi ${chNote}` });
      onOwnersUpdated?.();
    } catch (err) {
      setPendingOwnerId(null);
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (targetId: number) => {
    setRemovingId(targetId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/studio/owners/${targetId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onAuthExpired();
        return;
      }
      const data = (await res.json()) as { owners?: OwnerEntry[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Error');
      if (Array.isArray(data.owners)) setOwners(data.owners);
      onOwnersUpdated?.();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error' });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
              <span>{viewerIsSuperAdmin ? `${t.ownersTitle} (${owners.length})` : 'ADMIN profili'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {viewerIsSuperAdmin
                ? `Asosiy: ${owners.filter((o) => o.source === 'env' || o.isSuperAdmin).length} · Qo‘shilgan: ${owners.filter((o) => o.source !== 'env' && !o.isSuperAdmin).length} · Jami: ${owners.length}`
                : t.ownersDesc}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {viewerIsSuperAdmin && (
          <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={newOwnerId}
              onChange={(e) => setNewOwnerId(e.target.value)}
              placeholder={t.addOwnerPlaceholder}
              className="flex-1 px-3 py-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <button
              type="submit"
              disabled={adding}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{adding ? t.addingOwner : t.addOwnerBtn}</span>
            </button>
          </form>
        )}

        {feedback && (
          <p
            className={`text-xs ${
              feedback.type === 'ok'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {feedback.text}
          </p>
        )}

        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          {loadingList ? (
            <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>...</span>
            </div>
          ) : (
            owners.map((owner) => {
              const isMain = Boolean(owner.source === 'env' || owner.isSuperAdmin);
              return (
                <div
                  key={owner.id}
                  className="px-3 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ModalAvatar owner={owner} authToken={authToken} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        <span className="truncate">
                          {owner.fullName || (owner.username ? `@${owner.username}` : `ID ${owner.id}`)}
                        </span>
                        {owner.isSelf && (
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                            · {t.selfBadge}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 tabular-nums">
                        <span>{owner.id}</span>
                        <span>·</span>
                        <span>{viewerIsSuperAdmin && isMain ? t.envBadge : t.addedBadge}</span>
                      </div>
                    </div>
                  </div>

                  {viewerIsSuperAdmin && !isMain && !owner.isSelf && (
                    <button
                      type="button"
                      disabled={removingId === owner.id}
                      onClick={() => void handleRemove(owner.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded border border-rose-200 dark:border-rose-900/50 shrink-0 disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t.removeOwnerBtn}</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      <AddOwnerPermissionModal
        open={pendingOwnerId !== null}
        telegramId={pendingOwnerId}
        channels={availableChannels}
        busy={adding}
        onCancel={() => setPendingOwnerId(null)}
        onConfirm={(perms) => void handleConfirmAdd(perms)}
      />
    </div>
  );
};
