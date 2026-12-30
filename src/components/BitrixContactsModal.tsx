'use client';

import React, { useState, useCallback, useEffect } from 'react';
import { CallContactMatch, CallContactsResponse, CallBlacklistStatus } from '@/types/telephony';
import { useAuth } from './AuthContext';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { ExternalLink, X, Users, AlertCircle, Ban, RefreshCw, CheckCircle2 } from 'lucide-react';

export type CallContactsModalState = {
  callId?: number;
  callerLabel: string;
  items: CallContactMatch[];
  error?: string | null;
} | null;

export function useCallContactsLookup() {
  const [loadingCallId, setLoadingCallId] = useState<number | null>(null);
  const [loadingPhone, setLoadingPhone] = useState<string | null>(null);
  const [modalState, setModalState] = useState<CallContactsModalState>(null);

  const performLookup = useCallback(
    async (
      endpoint: string,
      opts: { callId?: number; callerLabel: string; phoneKey?: string }
    ) => {
      if (opts.callId !== undefined) setLoadingCallId(opts.callId);
      if (opts.phoneKey !== undefined) setLoadingPhone(opts.phoneKey);

      try {
        const res = await apiFetch(endpoint, { cache: 'no-store' });
        if (res.status === 403) {
          setModalState({
            callId: opts.callId,
            callerLabel: opts.callerLabel,
            items: [],
            error: 'Нет доступа к поиску контактов в Битрикс24',
          });
          return;
        }
        if (res.status === 502 || res.status === 503) {
          const msg = await extractApiError(
            res,
            `Поиск в Битрикс24 временно недоступен (${res.status})`
          );
          setModalState({
            callId: opts.callId,
            callerLabel: opts.callerLabel,
            items: [],
            error: msg,
          });
          return;
        }
        if (!res.ok) {
          const msg = await extractApiError(res, `Ошибка поиска в Битрикс24 (${res.status})`);
          setModalState({
            callId: opts.callId,
            callerLabel: opts.callerLabel,
            items: [],
            error: msg,
          });
          return;
        }

        const data: CallContactsResponse = await res.json();
        const items = Array.isArray(data?.items) ? data.items : [];

        setModalState({
          callId: opts.callId,
          callerLabel: opts.callerLabel,
          items,
        });
      } catch {
        setModalState({
          callId: opts.callId,
          callerLabel: opts.callerLabel,
          items: [],
          error: 'Не удалось выполнить поиск контактов в Битрикс24',
        });
      } finally {
        if (opts.callId !== undefined) {
          setLoadingCallId((prev) => (prev === opts.callId ? null : prev));
        }
        if (opts.phoneKey !== undefined) {
          setLoadingPhone((prev) => (prev === opts.phoneKey ? null : prev));
        }
      }
    },
    []
  );

  const lookupCallContacts = useCallback(
    (callId: number, callerLabel: string) => {
      return performLookup(`/api/calls/${callId}/contacts`, {
        callId,
        callerLabel,
      });
    },
    [performLookup]
  );

  const lookupPhoneContacts = useCallback(
    (phone: string) => {
      const params = new URLSearchParams({ phone });
      return performLookup(`/api/statistics/callers/contacts?${params.toString()}`, {
        phoneKey: phone,
        callerLabel: phone,
      });
    },
    [performLookup]
  );

  return {
    loadingCallId,
    loadingPhone,
    modalState,
    closeModal: () => setModalState(null),
    lookupCallContacts,
    lookupPhoneContacts,
  };
}

export function BitrixContactsModal({
  state,
  onClose,
}: {
  state: CallContactsModalState;
  onClose: () => void;
}) {
  const { hasRole } = useAuth();
  const canManage = hasRole('manager', 'admin');

  const [blacklist, setBlacklist] = useState<CallBlacklistStatus | null>(null);
  const [blacklistLoading, setBlacklistLoading] = useState(false);
  const [blacklistActionLoading, setBlacklistActionLoading] = useState(false);
  const [blacklistError, setBlacklistError] = useState<string | null>(null);

  const fetchCallBlacklist = useCallback(
    async (callId: number) => {
      if (!canManage) return;
      setBlacklistLoading(true);
      setBlacklistError(null);
      try {
        const res = await apiFetch(`/api/calls/${callId}/blacklist`, { cache: 'no-store' });
        if (res.status === 403 || res.status === 404) {
          setBlacklist(null);
          return;
        }
        if (res.status === 503) {
          setBlacklistError('Не удалось связаться с АТС');
          return;
        }
        if (!res.ok) {
          setBlacklistError(await extractApiError(res, `Ошибка проверки блокировки (${res.status})`));
          return;
        }
        const data: CallBlacklistStatus = await res.json();
        setBlacklist({
          number: data?.number ?? null,
          blocked_keys: Array.isArray(data?.blocked_keys) ? data.blocked_keys : [],
        });
      } catch {
        setBlacklistError('Не удалось связаться с АТС');
      } finally {
        setBlacklistLoading(false);
      }
    },
    [canManage]
  );

  useEffect(() => {
    setBlacklist(null);
    setBlacklistError(null);
    setBlacklistActionLoading(false);
    if (state?.callId !== undefined && canManage) {
      fetchCallBlacklist(state.callId);
    }
  }, [state?.callId, canManage, fetchCallBlacklist]);

  useEffect(() => {
    if (!state) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state, onClose]);

  if (!state) return null;

  const handleBlock = async () => {
    if (!state.callId || !blacklist?.number || blacklistActionLoading) return;
    setBlacklistActionLoading(true);
    setBlacklistError(null);

    try {
      const res = await apiFetch('/api/settings/blacklist', {
        method: 'POST',
        body: JSON.stringify({ number: blacklist.number }),
      });

      if (res.status === 422) {
        setBlacklistError('Укажите полный телефонный номер');
        return;
      }
      if (res.status === 503) {
        setBlacklistError('Не удалось связаться с АТС');
        return;
      }
      if (res.status === 403) {
        setBlacklistError('Нет доступа для блокировки номера');
        return;
      }
      if (!res.ok) {
        setBlacklistError(await extractApiError(res, `Ошибка блокировки (${res.status})`));
        return;
      }

      await fetchCallBlacklist(state.callId);
    } catch {
      setBlacklistError('Не удалось связаться с АТС');
    } finally {
      setBlacklistActionLoading(false);
    }
  };

  const handleUnblock = async () => {
    if (!state.callId || !blacklist || blacklist.blocked_keys.length === 0 || blacklistActionLoading) {
      return;
    }
    setBlacklistActionLoading(true);
    setBlacklistError(null);

    try {
      for (const key of blacklist.blocked_keys) {
        const res = await apiFetch(`/api/settings/blacklist/${encodeURIComponent(key)}`, {
          method: 'DELETE',
        });
        if (res.status === 503) {
          setBlacklistError('Не удалось связаться с АТС');
          break;
        }
        if (res.status === 403) {
          setBlacklistError('Нет доступа для разблокировки номера');
          break;
        }
        if (!res.ok && res.status !== 204 && res.status !== 404) {
          setBlacklistError(await extractApiError(res, `Ошибка разблокировки (${res.status})`));
          break;
        }
      }
      await fetchCallBlacklist(state.callId);
    } catch {
      setBlacklistError('Не удалось связаться с АТС');
    } finally {
      setBlacklistActionLoading(false);
    }
  };

  const showBlacklistBar =
    canManage &&
    state.callId !== undefined &&
    (blacklistLoading || blacklistError !== null || (blacklist !== null && blacklist.number !== null));

  const isBlocked = Boolean(blacklist && blacklist.blocked_keys.length > 0);

  return (
    <div
      className="drawer-overlay"
      style={{ alignItems: 'center', justifyContent: 'center', zIndex: 120 }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 460,
          margin: 16,
          padding: 24,
          borderColor: 'rgba(59, 130, 246, 0.35)',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.45)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Users size={18} style={{ color: 'var(--primary)' }} />
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--dark)' }}>
                Карточки Битрикс24
              </h2>
              <p style={{ fontSize: 12, color: 'var(--muted)' }}>
                Номер: {state.callerLabel}
              </p>
            </div>
          </div>
          <button className="close-btn" onClick={onClose} title="Закрыть">
            <X size={16} />
          </button>
        </div>

        {/* Блокировка номера (отдельно от списка CRM-карточек) */}
        {showBlacklistBar && (
          <div
            style={{
              marginBottom: 14,
              padding: '10px 12px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              background: 'var(--soft)',
            }}
          >
            {blacklistLoading && !blacklist ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--muted)' }}>
                <RefreshCw size={13} className="animate-spin" /> Проверка блокировки номера...
              </div>
            ) : blacklist?.number ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                {isBlocked ? (
                  <>
                    <span
                      className="badge badge-danger"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}
                    >
                      <Ban size={12} /> Номер заблокирован
                    </span>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '6px 12px', fontSize: 12 }}
                      disabled={blacklistActionLoading || blacklistLoading}
                      onClick={handleUnblock}
                    >
                      {blacklistActionLoading ? (
                        <RefreshCw size={13} className="animate-spin" />
                      ) : (
                        <CheckCircle2 size={13} />
                      )}
                      {' '}Разблокировать
                    </button>
                  </>
                ) : (
                  <>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      Блокировка входящих звонков
                    </span>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '6px 12px', fontSize: 12, color: 'var(--miss)' }}
                      disabled={blacklistActionLoading || blacklistLoading}
                      onClick={handleBlock}
                    >
                      {blacklistActionLoading ? (
                        <RefreshCw size={13} className="animate-spin" />
                      ) : (
                        <Ban size={13} />
                      )}
                      {' '}Заблокировать номер
                    </button>
                  </>
                )}
              </div>
            ) : null}

            {blacklistError && (
              <div
                style={{
                  marginTop: blacklist?.number ? 8 : 0,
                  fontSize: 12,
                  color: 'var(--miss)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <AlertCircle size={13} style={{ flexShrink: 0 }} />
                <span>{blacklistError}</span>
              </div>
            )}
          </div>
        )}

        {state.error ? (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 8,
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: 'var(--miss)',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{state.error}</span>
          </div>
        ) : state.items.length === 0 ? (
          <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
            Контакт по номеру не найден.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {state.items.map((item, idx) => (
              <a
                key={item.id ?? idx}
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="bitrix-contact-card"
              >
                <div>
                  <b style={{ fontSize: 14, color: 'var(--dark)', display: 'block' }}>
                    {item.name || 'Контакт'}
                  </b>
                  {item.phones && item.phones.length > 0 && (
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                      {item.phones.join(', ')}
                    </span>
                  )}
                </div>
                <span className="btn btn-primary" style={{ padding: '6px 12px', fontSize: 12 }}>
                  Открыть <ExternalLink size={13} />
                </span>
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
