'use client';

import React, { useState, useCallback } from 'react';
import { CallContactMatch, CallContactsResponse } from '@/types/telephony';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { ExternalLink, X, Users, AlertCircle } from 'lucide-react';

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

        if (items.length === 1 && items[0]?.url) {
          const opened = window.open(items[0].url, '_blank', 'noopener,noreferrer');
          if (opened) {
            return;
          }
          setModalState({
            callId: opts.callId,
            callerLabel: opts.callerLabel,
            items,
          });
          return;
        }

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
  if (!state) return null;

  return (
    <div
      className="drawer-overlay"
      style={{ alignItems: 'center', justifyContent: 'center', zIndex: 120 }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{ width: '100%', maxWidth: 460, margin: 16, padding: 24 }}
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
                {state.callId !== undefined ? ` (звонок #${state.callId})` : ''}
              </p>
            </div>
          </div>
          <button className="close-btn" onClick={onClose} title="Закрыть">
            <X size={16} />
          </button>
        </div>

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
                className="card"
                style={{
                  margin: 0,
                  padding: '12px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  textDecoration: 'none',
                  color: 'inherit',
                  transition: 'border-color .15s ease, background .15s ease',
                }}
              >
                <div>
                  <b style={{ fontSize: 14, color: 'var(--dark)', display: 'block' }}>
                    {item.name || `Контакт #${item.id ?? idx + 1}`}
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
