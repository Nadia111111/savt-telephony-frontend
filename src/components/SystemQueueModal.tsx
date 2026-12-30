'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { SystemQueueItem, SystemQueueKind, SystemQueueResponse } from '@/types/telephony';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import {
  X,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  RotateCcw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Clock,
  Phone,
  Building2,
  Send,
  CheckCircle2,
} from 'lucide-react';

const PAGE_SIZE = 50;

type QueueMeta = {
  title: string;
  badgeClass: string;
  emptyText: string;
  retryLabel?: string;
  retryEndpoint?: (callId: number) => string;
  requiresConfirm?: boolean;
};

const QUEUE_META: Record<SystemQueueKind, QueueMeta> = {
  transcription_pending: {
    title: 'В очереди расшифровки',
    badgeClass: 'badge-neutral',
    emptyText: 'В очереди расшифровки сейчас нет задач.',
  },
  transcription_failed: {
    title: 'Сбои расшифровки',
    badgeClass: 'badge-danger',
    emptyText: 'Задач со сбоем расшифровки нет.',
    retryLabel: 'Повторить',
    retryEndpoint: (callId) => `/api/calls/${callId}/retry-transcription`,
  },
  summary_failed: {
    title: 'Сбои выжимок',
    badgeClass: 'badge-danger',
    emptyText: 'Задач со сбоем генерации выжимки нет.',
    retryLabel: 'Повторить',
    retryEndpoint: (callId) => `/api/calls/${callId}/retry-summary`,
  },
  bitrix_failed: {
    title: 'Сбои доставки в Bitrix24',
    badgeClass: 'badge-danger',
    emptyText: 'Сбойных доставок в Bitrix24 нет.',
    retryLabel: 'Повторить',
    retryEndpoint: (callId) => `/api/calls/${callId}/retry-bitrix`,
  },
  bitrix_uncertain: {
    title: 'Неподтверждённые доставки Bitrix24',
    badgeClass: 'badge-warning',
    emptyText: 'Неподтверждённых доставок в Bitrix24 нет.',
    retryLabel: 'Повторить',
    retryEndpoint: (callId) => `/api/calls/${callId}/retry-bitrix?include_uncertain=true`,
    requiresConfirm: true,
  },
};

const DESTINATION_LABELS: Record<string, string> = {
  chat: 'Сотрудник',
  contact: 'Контакт',
  company: 'Компания',
  deal: 'Сделка',
};

function formatMinskDateTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return isoString || '—';
    return new Intl.DateTimeFormat('ru-RU', {
      timeZone: 'Europe/Minsk',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(d);
  } catch {
    return isoString || '—';
  }
}

function getQueueRowKey(item: SystemQueueItem, idx: number): string {
  return `${item.call_id}-${item.destination ?? ''}-${item.target_id ?? ''}-${item.part ?? idx}`;
}

interface SystemQueueModalProps {
  kind: SystemQueueKind | null;
  isCallDrawerOpen?: boolean;
  refreshSignal?: number;
  onClose: () => void;
  onOpenCall: (callId: number) => void;
  onStatusChanged?: () => Promise<void> | void;
}

export function SystemQueueModal({
  kind,
  isCallDrawerOpen = false,
  refreshSignal = 0,
  onClose,
  onOpenCall,
  onStatusChanged,
}: SystemQueueModalProps) {
  const [items, setItems] = useState<SystemQueueItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [offset, setOffset] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryingKey, setRetryingKey] = useState<string | null>(null);
  const [confirmRowKey, setConfirmRowKey] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const fetchQueue = useCallback(
    async (targetKind: SystemQueueKind, targetOffset: number, opts?: { silent?: boolean }) => {
      const seq = ++requestSeqRef.current;
      const silent = opts?.silent ?? false;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const params = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String(targetOffset),
        });
        const res = await apiFetch(`/api/system/queues/${targetKind}?${params.toString()}`, {
          cache: 'no-store',
        });
        if (seq !== requestSeqRef.current) return;

        if (res.status === 403) {
          setError('Нет доступа к списку очередей (требуется роль admin)');
          setItems([]);
          setTotal(0);
          return;
        }
        if (!res.ok) {
          if (!silent) {
            setError(await extractApiError(res, `Ошибка загрузки очереди (${res.status})`));
          }
          return;
        }

        const data: SystemQueueResponse = await res.json();
        if (seq !== requestSeqRef.current) return;
        const nextItems = Array.isArray(data?.items) ? data.items : [];
        const nextTotal = typeof data?.total === 'number' ? data.total : nextItems.length;

        if (targetOffset > 0 && nextItems.length === 0 && nextTotal > 0) {
          const prevOffset = Math.max(0, Math.floor((nextTotal - 1) / PAGE_SIZE) * PAGE_SIZE);
          setOffset(prevOffset);
          return;
        }

        setItems(nextItems);
        setTotal(nextTotal);
        setError(null);
      } catch {
        if (seq !== requestSeqRef.current) return;
        if (!silent) {
          setError('Не удалось загрузить задачи очереди');
        }
      } finally {
        if (seq === requestSeqRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    if (!kind) {
      requestSeqRef.current += 1;
      return;
    }
    setOffset(0);
    setItems([]);
    setTotal(0);
    setError(null);
    setActionError(null);
    setConfirmRowKey(null);
    setRetryingKey(null);
  }, [kind]);

  useEffect(() => {
    if (!kind) return;
    void fetchQueue(kind, offset);
  }, [kind, offset, fetchQueue]);

  useEffect(() => {
    if (!kind || refreshSignal === 0) return;
    void fetchQueue(kind, offset, { silent: true });
  }, [kind, offset, refreshSignal, fetchQueue]);

  useAutoRefresh(
    async () => {
      if (!kind) return;
      await fetchQueue(kind, offset, { silent: true });
    },
    {
      enabled: Boolean(kind) && !isCallDrawerOpen && !retryingKey && !confirmRowKey,
      intervalMs: 15000,
      minFocusGapMs: 2000,
    }
  );

  useEffect(() => {
    if (!kind || isCallDrawerOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [kind, isCallDrawerOpen, onClose]);

  if (!kind) return null;

  const meta = QUEUE_META[kind];
  const isBitrixKind = kind === 'bitrix_failed' || kind === 'bitrix_uncertain';

  const executeRetry = async (item: SystemQueueItem, rowKey: string) => {
    if (!meta.retryEndpoint || retryingKey) return;
    setRetryingKey(rowKey);
    setActionError(null);
    setConfirmRowKey(null);

    try {
      const res = await apiFetch(meta.retryEndpoint(item.call_id), { method: 'POST' });

      if (res.status === 409) {
        setActionError(
          await extractApiError(res, `Невозможно перезапустить задачу для звонка #${item.call_id}`)
        );
        return;
      }
      if (res.status === 404) {
        setActionError(await extractApiError(res, `Звонок #${item.call_id} или задача не найдены`));
        return;
      }
      if (res.status === 403) {
        setActionError('Нет прав для перезапуска задачи');
        return;
      }
      if (!res.ok && res.status !== 204) {
        setActionError(await extractApiError(res, `Ошибка перезапуска (${res.status})`));
        return;
      }

      await Promise.all([fetchQueue(kind, offset), Promise.resolve(onStatusChanged?.())]);
    } catch {
      setActionError('Не удалось выполнить запрос на повторную обработку');
    } finally {
      setRetryingKey(null);
    }
  };

  return (
    <div
      className="drawer-overlay"
      style={{ alignItems: 'center', justifyContent: 'center', zIndex: 95 }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 840,
          maxHeight: '88vh',
          margin: 16,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          borderColor: 'rgba(59, 130, 246, 0.35)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Шапка модального окна */}
        <div
          style={{
            padding: '18px 22px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 17, fontWeight: 600, color: 'var(--dark)' }}>{meta.title}</h2>
            <span className={`badge ${meta.badgeClass}`} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {total}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="btn"
              style={{ padding: '6px 12px', fontSize: 12 }}
              disabled={loading}
              onClick={() => fetchQueue(kind, offset)}
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Обновить
            </button>
            <button type="button" className="close-btn" onClick={onClose} title="Закрыть">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Тело модального окна */}
        <div style={{ padding: '16px 22px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {actionError && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: 'var(--miss)',
                fontSize: 12,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                {actionError}
              </span>
              <button
                type="button"
                className="btn"
                style={{ padding: '2px 6px', fontSize: 11, border: 'none' }}
                onClick={() => setActionError(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

          {error ? (
            <div
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: 'var(--miss)',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          ) : loading && items.length === 0 ? (
            <div style={{ padding: '42px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              <RefreshCw size={22} className="animate-spin" style={{ margin: '0 auto 10px' }} />
              Загрузка списка задач...
            </div>
          ) : items.length === 0 ? (
            <div style={{ padding: '42px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
              <CheckCircle2 size={24} style={{ margin: '0 auto 10px', color: 'var(--out)' }} />
              <div>{meta.emptyText}</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {items.map((item, idx) => {
                const rowKey = getQueueRowKey(item, idx);
                const isRetryingThis = retryingKey === rowKey;
                const isConfirmingThis = confirmRowKey === rowKey;
                const sectorLabel =
                  item.sector_name?.trim() ||
                  (item.sector !== null && item.sector !== undefined ? `Сектор ${item.sector}` : '—');
                const destLabel = item.destination
                  ? DESTINATION_LABELS[item.destination] || item.destination
                  : null;
                const hasPartInfo =
                  item.part !== null &&
                  item.part !== undefined &&
                  item.parts !== null &&
                  item.parts !== undefined;

                return (
                  <div
                    key={rowKey}
                    className="queue-item-row"
                    onClick={() => onOpenCall(item.call_id)}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, flex: 1 }}>
                        {/* Верхняя строка: ID, дата, клиент, отдел */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span
                            className="badge badge-neutral"
                            style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}
                          >
                            Звонок #{item.call_id}
                          </span>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              color: 'var(--muted)',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            <Clock size={12} />
                            {formatMinskDateTime(item.started_at)}
                          </span>
                          {item.status && (
                            <span className={`badge ${meta.badgeClass}`} style={{ fontSize: 11 }}>
                              {item.status}
                            </span>
                          )}
                          <span className="badge badge-neutral" style={{ fontSize: 11 }}>
                            Попыток: {item.retry_count ?? 0}
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 13 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--dark)' }}>
                            <Phone size={13} style={{ color: 'var(--primary)' }} />
                            {item.caller || 'Номер не определён'}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--muted)', fontSize: 12 }}>
                            <Building2 size={13} />
                            {sectorLabel}
                          </span>
                        </div>

                        {/* Данные доставки Bitrix24 */}
                        {isBitrixKind && (destLabel || item.target_id !== undefined || hasPartInfo) && (
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              flexWrap: 'wrap',
                              fontSize: 12,
                              color: 'var(--dark)',
                            }}
                          >
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--muted)' }}>
                              <Send size={12} style={{ color: 'var(--primary)' }} />
                              Доставка:
                            </span>
                            {destLabel && (
                              <span style={{ fontWeight: 500 }}>
                                {destLabel}
                                {item.target_id !== null && item.target_id !== undefined && item.target_id !== ''
                                  ? ` (ID: ${item.target_id})`
                                  : ''}
                              </span>
                            )}
                            {!destLabel && item.target_id !== null && item.target_id !== undefined && (
                              <span style={{ fontWeight: 500 }}>ID: {item.target_id}</span>
                            )}
                            {hasPartInfo && (
                              <span className="badge badge-neutral" style={{ fontSize: 11 }}>
                                Часть {item.part} из {item.parts}
                              </span>
                            )}
                          </div>
                        )}

                        {/* Текст ошибки */}
                        {item.error && (
                          <div
                            style={{
                              marginTop: 2,
                              padding: '7px 10px',
                              borderRadius: 8,
                              background:
                                kind === 'bitrix_uncertain'
                                  ? 'rgba(245, 158, 11, 0.08)'
                                  : 'rgba(239, 68, 68, 0.08)',
                              border:
                                kind === 'bitrix_uncertain'
                                  ? '1px solid rgba(245, 158, 11, 0.25)'
                                  : '1px solid rgba(239, 68, 68, 0.25)',
                              color: kind === 'bitrix_uncertain' ? 'var(--wait)' : 'var(--miss)',
                              fontSize: 12,
                              lineHeight: 1.4,
                              wordBreak: 'break-word',
                            }}
                          >
                            {item.error}
                          </div>
                        )}
                      </div>

                      {/* Кнопки действий */}
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {meta.retryEndpoint && (
                          <button
                            type="button"
                            className="btn"
                            style={{
                              padding: '6px 11px',
                              fontSize: 12,
                              borderColor: meta.requiresConfirm ? 'rgba(245, 158, 11, 0.5)' : undefined,
                              color: meta.requiresConfirm ? 'var(--wait)' : undefined,
                            }}
                            disabled={!!retryingKey}
                            onClick={() => {
                              if (meta.requiresConfirm) {
                                setConfirmRowKey((prev) => (prev === rowKey ? null : rowKey));
                              } else {
                                executeRetry(item, rowKey);
                              }
                            }}
                          >
                            {isRetryingThis ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <RotateCcw size={13} />
                            )}
                            {isRetryingThis ? 'Запуск...' : meta.retryLabel}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '6px 11px', fontSize: 12 }}
                          onClick={() => onOpenCall(item.call_id)}
                        >
                          Звонок <ExternalLink size={12} />
                        </button>
                      </div>
                    </div>

                    {/* Подтверждение для bitrix_uncertain */}
                    {isConfirmingThis && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: '10px 12px',
                          borderRadius: 10,
                          background: 'rgba(245, 158, 11, 0.1)',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--wait)', flex: 1, minWidth: 220 }}>
                          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                          <span>
                            Проверьте диалог или карточку в Bitrix24 перед повторной отправкой, чтобы избежать дублирования.
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '5px 10px', fontSize: 12 }}
                            disabled={!!retryingKey}
                            onClick={() => setConfirmRowKey(null)}
                          >
                            Отмена
                          </button>
                          <button
                            type="button"
                            className="btn"
                            style={{
                              padding: '5px 12px',
                              fontSize: 12,
                              borderColor: 'rgba(245, 158, 11, 0.6)',
                              background: 'rgba(245, 158, 11, 0.16)',
                              color: 'var(--wait)',
                              fontWeight: 600,
                            }}
                            disabled={!!retryingKey}
                            onClick={() => executeRetry(item, rowKey)}
                          >
                            Подтвердить повтор
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Подвал с пагинацией */}
        {total > PAGE_SIZE && (
          <div
            style={{
              padding: '12px 22px',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              Показано {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} из {total}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn"
                style={{ padding: '6px 12px', fontSize: 12 }}
                disabled={offset === 0 || loading}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              >
                <ChevronLeft size={14} /> Назад
              </button>
              <button
                type="button"
                className="btn"
                style={{ padding: '6px 12px', fontSize: 12 }}
                disabled={offset + PAGE_SIZE >= total || loading}
                onClick={() => setOffset(offset + PAGE_SIZE)}
              >
                Вперёд <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
