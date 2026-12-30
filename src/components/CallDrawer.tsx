'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { CallDetail, CallOutputsSettingsResponse } from '@/types/telephony';
import { useAudioPlayer } from './AudioPlayerContext';
import { useAuth } from './AuthContext';
import { formatDuration, formatDateTimeFull, formatTime } from '@/lib/date-utils';
import { getEmployeeLabel } from '@/lib/departments-filter';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { exportSingleCall, CallExportFormat } from '@/lib/call-export';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import { BitrixContactsModal, useCallContactsLookup } from './BitrixContactsModal';
import {
  X,
  Play,
  Volume2,
  Bot,
  MessageSquare,
  Send,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Search,
  ExternalLink,
  Download,
} from 'lucide-react';

interface CallDrawerProps {
  callId: number | null;
  onClose: () => void;
  onCallUpdated?: () => void;
}

const RECIPIENT_LABELS: Record<'chat' | 'contact' | 'company' | 'deal', string> = {
  chat: 'Сотрудник',
  contact: 'Контакт',
  company: 'Компания',
  deal: 'Сделка',
};

const KNOWN_BOT_STAGE_LABELS: Record<string, string> = {
  started: 'Запуск',
  transferred: 'Перевод на сотрудника',
  timeout: 'Превышено время ожидания',
  api_error: 'Ошибка запроса',
};

const OBJECT_STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  found: { label: 'Найден объект', badgeClass: 'badge-success' },
  ambiguous: { label: 'Несколько совпадений', badgeClass: 'badge-warning' },
  not_found: { label: 'Совпадений нет', badgeClass: 'badge-neutral' },
};

function getOutcomeBadge(detail: CallDetail): { label: string; badgeClass: string } {
  if (detail.ended_at === null) {
    return { label: 'В процессе', badgeClass: 'badge-warning' };
  }
  switch (detail.outcome) {
    case 'bot_answered':
      return { label: 'Принято Асей', badgeClass: 'badge-success' };
    case 'answered':
      return { label: 'Принято', badgeClass: 'badge-success' };
    case 'abandoned_menu':
    case 'abandoned_queue':
    case 'message_afterhours':
    case 'message_queue_full':
    case 'message_no_answer':
      return { label: 'Пропущен', badgeClass: 'badge-danger' };
    case 'blocked':
      return { label: 'Заблокирован', badgeClass: 'badge-neutral' };
    case 'outgoing_no_answer':
    case 'outgoing_busy':
    case 'outgoing_cancelled':
    case 'outgoing_failed':
      return { label: 'Исходящий', badgeClass: 'badge-neutral' };
    default:
      return { label: 'Завершён', badgeClass: 'badge-neutral' };
  }
}

type ParsedTranscriptResult =
  | { mode: 'dialogue'; lines: Array<{ id: number; time: string; speaker: string; text: string }> }
  | { mode: 'plain'; text: string };

function parseTranscriptContent(rawText: string): ParsedTranscriptResult {
  const rawLines = rawText.split('\n').filter((line) => line.trim().length > 0);
  const dialogueLines: Array<{ id: number; time: string; speaker: string; text: string }> = [];
  let hasStructuredSpeaker = false;

  rawLines.forEach((line, idx) => {
    const withTime = line.match(/^\[(\d{2}:\d{2}(?::\d{2})?)\]\s*([^:\n]{1,40}?):\s*(.+)$/);
    if (withTime) {
      hasStructuredSpeaker = true;
      dialogueLines.push({
        id: idx,
        time: `[${withTime[1]}]`,
        speaker: withTime[2].trim(),
        text: withTime[3],
      });
      return;
    }

    const noTime = line.match(/^(Клиент|Ася(?:\s*\/\s*АТС(?:\s*\/\s*сотрудник)?)?|Сотрудник|Оператор|АТС):\s*(.+)$/i);
    if (noTime) {
      hasStructuredSpeaker = true;
      dialogueLines.push({
        id: idx,
        time: '',
        speaker: noTime[1].trim(),
        text: noTime[2],
      });
      return;
    }

    dialogueLines.push({
      id: idx,
      time: '',
      speaker: '',
      text: line,
    });
  });

  if (!hasStructuredSpeaker) {
    return { mode: 'plain', text: rawText };
  }
  return { mode: 'dialogue', lines: dialogueLines };
}

const IN_PROGRESS_STATUSES = new Set(['pending', 'submitting', 'processing']);

function isCallStillProcessing(d: CallDetail): boolean {
  return (
    d.ended_at === null ||
    IN_PROGRESS_STATUSES.has(d.transcription_status || '') ||
    IN_PROGRESS_STATUSES.has(d.full_transcription_status || '') ||
    d.summary_status === 'pending' ||
    d.bitrix_routing_status === 'pending' ||
    Boolean(d.bitrix_deliveries?.some((del) => del.status === 'pending' || del.status === 'sending'))
  );
}

type RetrySection = 'transcription' | 'summary' | 'bitrix';
type SpeakerFilter = 'all' | 'client' | 'staff';

export default function CallDrawer({ callId, onClose, onCallUpdated }: CallDrawerProps) {
  const [detail, setDetail] = useState<CallDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [botDiagnosticsOpen, setBotDiagnosticsOpen] = useState(false);
  const [callOutputsEnabled, setCallOutputsEnabled] = useState<boolean | null>(null);
  const [transcriptView, setTranscriptView] = useState<'short' | 'full'>('short');
  const [speakerFilter, setSpeakerFilter] = useState<SpeakerFilter>('all');
  const [activeRetryKey, setActiveRetryKey] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<CallExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [retryErrors, setRetryErrors] = useState<Record<RetrySection, string | null>>({
    transcription: null,
    summary: null,
    bitrix: null,
  });
  const requestSeqRef = useRef(0);

  const { hasRole } = useAuth();
  const canManage = hasRole('manager', 'admin');
  const { playCall, currentCall, audioKind, audioError } = useAudioPlayer();
  const { loadingCallId, modalState: contactsModalState, closeModal: closeContactsModal, lookupCallContacts } = useCallContactsLookup();

  const fetchCallDetail = useCallback(async (id: number, opts?: { silent?: boolean }) => {
    const seq = ++requestSeqRef.current;
    const silent = opts?.silent ?? false;
    try {
      const res = await apiFetch(`/api/calls/${id}`, { cache: 'no-store' });
      if (seq !== requestSeqRef.current) return null;
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error('Звонок не найден в базе');
        }
        if (res.status === 403) {
          throw new Error('Нет доступа к просмотру карточки звонка');
        }
        throw new Error(await extractApiError(res, `Ошибка сервера (${res.status})`));
      }
      const data: CallDetail = await res.json();
      if (seq !== requestSeqRef.current) return null;
      setDetail(data);
      setError(null);
      return data;
    } catch (err: any) {
      if (seq !== requestSeqRef.current) return null;
      if (!silent) {
        setError(err.message || 'Ошибка загрузки данных звонка');
      }
      return null;
    }
  }, []);

  const fetchCallOutputsSetting = useCallback(async () => {
    if (!canManage) return;
    try {
      const res = await apiFetch('/api/settings/call-outputs', { cache: 'no-store' });
      if (!res.ok) return;
      const data: CallOutputsSettingsResponse | null = await res.json();
      if (!data) return;
      const summaryActive =
        typeof data.summary_enabled === 'boolean'
          ? data.summary_enabled
          : typeof data.enabled === 'boolean'
          ? data.enabled
          : null;
      if (summaryActive !== null) {
        setCallOutputsEnabled(summaryActive);
      }
    } catch {
      // Ignore silent setting fetch failure
    }
  }, [canManage]);

  useEffect(() => {
    setBotDiagnosticsOpen(false);
    setTranscriptView('short');
    setSpeakerFilter('all');
    setActiveRetryKey(null);
    setExportingFormat(null);
    setExportError(null);
    setRetryErrors({ transcription: null, summary: null, bitrix: null });

    if (!callId) {
      requestSeqRef.current += 1;
      setDetail(null);
      setError(null);
      return;
    }

    setLoading(true);
    void fetchCallDetail(callId).finally(() => setLoading(false));
    void fetchCallOutputsSetting();
  }, [callId, fetchCallDetail, fetchCallOutputsSetting]);

  const stillProcessing = detail ? isCallStillProcessing(detail) : false;

  useAutoRefresh(
    async () => {
      if (!callId) return;
      await Promise.all([
        fetchCallDetail(callId, { silent: true }),
        fetchCallOutputsSetting(),
      ]);
    },
    {
      enabled: callId !== null && !activeRetryKey,
      intervalMs: stillProcessing ? 5000 : 30000,
      minFocusGapMs: 1500,
    }
  );

  useEffect(() => {
    if (!callId || contactsModalState) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [callId, contactsModalState, onClose]);

  if (!callId) return null;

  const runRetryAction = async ({
    section,
    key,
    endpoint,
    fallback409,
    fallbackError,
    onAccepted,
  }: {
    section: RetrySection;
    key: string;
    endpoint: string;
    fallback409: string;
    fallbackError: string;
    onAccepted?: () => void;
  }) => {
    if (!detail || activeRetryKey) return;
    setActiveRetryKey(key);
    setRetryErrors((prev) => ({ ...prev, [section]: null }));

    try {
      const res = await apiFetch(endpoint, { method: 'POST' });

      if (res.status === 409) {
        const msg = await extractApiError(res, fallback409);
        setRetryErrors((prev) => ({ ...prev, [section]: msg }));
        return;
      }
      if (res.status === 404) {
        const msg = await extractApiError(res, 'Задача не найдена');
        setRetryErrors((prev) => ({ ...prev, [section]: msg }));
        return;
      }
      if (res.status === 403) {
        setRetryErrors((prev) => ({ ...prev, [section]: 'Нет прав для запуска операции' }));
        return;
      }
      if (!res.ok && res.status !== 204) {
        const msg = await extractApiError(res, `${fallbackError} (${res.status})`);
        setRetryErrors((prev) => ({ ...prev, [section]: msg }));
        return;
      }

      onAccepted?.();
      await fetchCallDetail(detail.id);
      onCallUpdated?.();
    } catch {
      setRetryErrors((prev) => ({ ...prev, [section]: fallbackError }));
    } finally {
      setActiveRetryKey(null);
    }
  };

  const callerNumber = detail?.caller || detail?.caller_raw || 'Не определён';
  const titleTarget = detail?.caller_name?.trim() || detail?.caller?.trim() || detail?.caller_raw?.trim();
  const drawerTitle = titleTarget ? `Звонок — ${titleTarget}` : 'Звонок';
  const startedAtFormatted = detail ? formatDateTimeFull(detail.started_at) : '';
  const outcomeBadge = detail ? getOutcomeBadge(detail) : null;
  const hasBotSection = Boolean(
    detail &&
      (detail.bot_started_at ||
        (detail.bot_events && detail.bot_events.length > 0) ||
        detail.object_lookup)
  );
  const botEvents = detail?.bot_events ? detail.bot_events.slice(0, 50) : [];

  const hasFullSwitcher = detail?.full_transcription_status != null;
  const activeTranscriptMode: 'short' | 'full' =
    hasFullSwitcher && transcriptView === 'full' ? 'full' : 'short';
  const canRetranscribeVoicemail = Boolean(
    canManage &&
      detail &&
      (detail.voicemail_left === true || detail.has_message) &&
      detail.has_recording &&
      (detail.full_transcription_status == null || detail.full_transcription_status === 'failed')
  );
  const canRetryTranscription = Boolean(
    canManage &&
      detail &&
      activeTranscriptMode === 'short' &&
      (detail.transcription_status === 'failed' || detail.transcription_status === 'completed')
  );
  const canRetrySummary = Boolean(
    canManage &&
      detail &&
      (detail.summary_status === 'failed' ||
        (detail.summary_status === 'completed' && Boolean(detail.transcript?.trim())))
  );
  const hasFailedBitrix = Boolean(
    detail &&
      (detail.bitrix_routing_status === 'failed' ||
        detail.bitrix_deliveries?.some((del) => del.status === 'failed'))
  );
  const hasUncertainBitrix = Boolean(
    detail && detail.bitrix_deliveries?.some((del) => del.status === 'uncertain')
  );

  const renderTranscriptSectionBody = (
    status: CallDetail['transcription_status'] | undefined,
    errorMsg: string | null | undefined,
    rawText: string | null | undefined,
    pendingText: string
  ) => {
    if (status === 'failed') {
      return (
        <div className="summary-card" style={{ color: 'var(--miss)' }}>
          {errorMsg || 'Ошибка расшифровки аудиозаписи.'}
        </div>
      );
    }

    if (status && IN_PROGRESS_STATUSES.has(status)) {
      return (
        <div className="summary-card" style={{ color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <RefreshCw size={14} className="animate-spin" />
          <span>{pendingText}</span>
        </div>
      );
    }

    if (status === 'completed' && (!rawText || !rawText.trim())) {
      return (
        <div className="summary-card" style={{ color: 'var(--muted)' }}>
          Речь не распознана.
        </div>
      );
    }

    if (rawText && rawText.trim()) {
      const parsed = parseTranscriptContent(rawText);
      if (parsed.mode === 'plain') {
        return (
          <div className="summary-card" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
            {parsed.text}
          </div>
        );
      }

      const filteredLines = parsed.lines.filter((line) => {
        if (speakerFilter === 'all') return true;
        const isClient = line.speaker.toLowerCase().includes('клиент');
        return speakerFilter === 'client' ? isClient : !isClient;
      });

      return (
        <div>
          <div className="chips" style={{ marginBottom: 10 }}>
            {[
              { id: 'all' as SpeakerFilter, label: 'Весь диалог' },
              { id: 'client' as SpeakerFilter, label: 'Только клиент' },
              { id: 'staff' as SpeakerFilter, label: 'Сотрудник / Ася / АТС' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`chip ${speakerFilter === opt.id ? 'active' : ''}`}
                style={{
                  padding: '5px 10px',
                  fontSize: 12,
                  border: speakerFilter === opt.id ? 'none' : undefined,
                }}
                onClick={() => setSpeakerFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filteredLines.length === 0 ? (
            <div className="summary-card" style={{ color: 'var(--muted)' }}>
              Реплик выбранной стороны нет.
            </div>
          ) : (
            <div className="chat-transcript">
              {filteredLines.map((line) => {
                const isClient = line.speaker.toLowerCase().includes('клиент');
                return (
                  <div
                    key={line.id}
                    className={`chat-bubble ${isClient ? 'client' : 'staff'}`}
                  >
                    {(line.time || line.speaker) && (
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', marginBottom: 2 }}>
                        {line.time && <span className="chat-time">{line.time} </span>}
                        {line.speaker}
                      </div>
                    )}
                    <div>{line.text}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    return (
      <div className="summary-card" style={{ color: 'var(--muted)' }}>
        Статус обработки пока отсутствует.
      </div>
    );
  };

  return (
    <>
      <div className="drawer-overlay" onClick={onClose}>
        <div className="drawer" onClick={(e) => e.stopPropagation()}>
          <div className="drawer-header">
            <div className="drawer-title">
              <h2>{drawerTitle}</h2>
              <p>
                {detail && (detail.caller || detail.caller_raw) ? (
                  <button
                    type="button"
                    className="link"
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      font: 'inherit',
                      cursor: loadingCallId === detail.id ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                    disabled={loadingCallId === detail.id}
                    title="Найти контакт в Bitrix24"
                    onClick={() => lookupCallContacts(detail.id, callerNumber)}
                  >
                    <span>{callerNumber}</span>
                    {loadingCallId === detail.id && <RefreshCw size={12} className="animate-spin" />}
                  </button>
                ) : (
                  callerNumber
                )}
                {' '}· {startedAtFormatted}
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {(['txt', 'json'] as CallExportFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  className="btn"
                  style={{ padding: '6px 10px', fontSize: 12 }}
                  disabled={!!exportingFormat || (loading && !detail)}
                  title={`Скачать карточку звонка (${fmt.toUpperCase()})`}
                  onClick={async () => {
                    if (!callId || exportingFormat) return;
                    setExportingFormat(fmt);
                    setExportError(null);
                    try {
                      await exportSingleCall(callId, fmt);
                    } catch (err: any) {
                      setExportError(err?.message || 'Не удалось скачать файл экспорта');
                    } finally {
                      setExportingFormat(null);
                    }
                  }}
                >
                  {exportingFormat === fmt ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : (
                    <Download size={13} />
                  )}
                  {fmt.toUpperCase()}
                </button>
              ))}
              <button className="close-btn" onClick={onClose} title="Закрыть">
                <X size={18} />
              </button>
            </div>
          </div>

          {exportError && (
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
                {exportError}
              </span>
              <button
                type="button"
                className="btn"
                style={{ padding: '2px 6px', fontSize: 11, border: 'none' }}
                onClick={() => setExportError(null)}
              >
                <X size={13} />
              </button>
            </div>
          )}

        {loading && !detail && (
          <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--muted)' }}>
            <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 12px' }} />
            Загрузка карточки звонка...
          </div>
        )}

        {error && (
          <div className="card" style={{ borderColor: 'var(--miss)', background: 'var(--soft)' }}>
            <p style={{ color: 'var(--miss)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <AlertCircle size={18} /> {error}
            </p>
          </div>
        )}

        {detail && (
          <>
            {/* Основная сводка */}
            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase' }}>Сотрудник</div>
                  <div style={{ fontSize: 14, fontWeight: 500, marginTop: 4 }}>
                    {getEmployeeLabel(detail)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase' }}>Отдел</div>
                  <div style={{ fontSize: 14, fontWeight: 500, marginTop: 4 }}>
                    {detail.sector_name || '—'}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase' }}>Ожидание</div>
                  <div style={{ fontSize: 14, fontWeight: 500, marginTop: 4 }}>
                    {formatDuration(detail.wait_seconds)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase' }}>Длительность</div>
                  <div style={{ fontSize: 14, fontWeight: 500, marginTop: 4 }}>
                    {detail.ended_at === null ? (
                      <span className="badge badge-warning">В процессе</span>
                    ) : (
                      formatDuration(detail.talk_seconds)
                    )}
                  </div>
                </div>
                {outcomeBadge && (
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase' }}>Результат</div>
                    <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <span className={`badge ${outcomeBadge.badgeClass}`}>{outcomeBadge.label}</span>
                      {detail.bot_resolved === true && (
                        <span className="badge badge-success" style={{ fontSize: 11 }}>
                          <CheckCircle2 size={11} style={{ marginRight: 4 }} /> Вопрос решён
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {detail.bot_started_at && (
                <div
                  style={{
                    marginTop: 14,
                    paddingTop: 12,
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                    fontSize: 13,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--dark)', fontWeight: 500 }}>
                    <Bot size={15} style={{ color: 'var(--primary)' }} /> Ася участвовала в звонке
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {formatTime(detail.bot_started_at)}
                  </span>
                </div>
              )}
            </div>

            {/* Найденный объект и Диагностика Аси */}
            {hasBotSection && (
              <div className="detail-section">
                {detail.object_lookup && (
                  <div className="card" style={{ margin: '0 0 12px', padding: '14px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: 'var(--dark)' }}>
                        <Search size={14} style={{ color: 'var(--primary)' }} />
                        Поиск объекта по номеру: {detail.object_lookup.number || '—'}
                      </span>
                      {(() => {
                        const info = OBJECT_STATUS_LABELS[detail.object_lookup.status];
                        return (
                          <span className={`badge ${info ? info.badgeClass : 'badge-neutral'}`}>
                            {info ? info.label : detail.object_lookup.status}
                          </span>
                        );
                      })()}
                    </div>

                    {detail.object_lookup.match && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, fontSize: 12, marginTop: 8 }}>
                        {detail.object_lookup.match.kind && (
                          <div>
                            <span style={{ color: 'var(--muted)' }}>Тип: </span>
                            <b style={{ color: 'var(--dark)' }}>{detail.object_lookup.match.kind}</b>
                          </div>
                        )}
                        {detail.object_lookup.match.project_number && (
                          <div>
                            <span style={{ color: 'var(--muted)' }}>Проект: </span>
                            <b style={{ color: 'var(--dark)' }}>{detail.object_lookup.match.project_number}</b>
                          </div>
                        )}
                        {detail.object_lookup.match.cabinet_number && (
                          <div>
                            <span style={{ color: 'var(--muted)' }}>Шкаф: </span>
                            <b style={{ color: 'var(--dark)' }}>{detail.object_lookup.match.cabinet_number}</b>
                          </div>
                        )}
                        {(detail.object_lookup.match.bitrix_deal_url?.trim() ||
                          detail.object_lookup.match.bitrix_deal_name?.trim()) && (
                          <div style={{ gridColumn: '1 / -1' }}>
                            <span style={{ color: 'var(--muted)' }}>Связанная сделка: </span>
                            {detail.object_lookup.match.bitrix_deal_url?.trim() ? (
                              <a
                                href={detail.object_lookup.match.bitrix_deal_url.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="link"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 600 }}
                              >
                                {detail.object_lookup.match.bitrix_deal_name?.trim() ||
                                  'Открыть сделку в Битрикс24'}
                                <ExternalLink size={12} />
                              </a>
                            ) : (
                              <b style={{ color: 'var(--dark)' }}>
                                {detail.object_lookup.match.bitrix_deal_name?.trim()}
                              </b>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setBotDiagnosticsOpen((prev) => !prev)}
                    style={{ width: '100%', justifyContent: 'space-between', padding: '10px 14px' }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 500 }}>
                      <Bot size={16} /> Диагностика Аси ({botEvents.length})
                    </span>
                    {botDiagnosticsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {botDiagnosticsOpen && (
                    <div className="summary-card" style={{ marginTop: 8 }}>
                      {botEvents.length === 0 ? (
                        <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                          Сохранённых событий бота для этого звонка нет.
                        </span>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {botEvents.map((ev, idx) => {
                            const stageLabel = KNOWN_BOT_STAGE_LABELS[ev.stage];
                            return (
                              <div
                                key={ev.id ?? idx}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'flex-start',
                                  gap: 10,
                                  fontSize: 12,
                                  paddingBottom: idx < botEvents.length - 1 ? 8 : 0,
                                  borderBottom: idx < botEvents.length - 1 ? '1px solid var(--border)' : 'none',
                                }}
                              >
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ color: 'var(--dark)', fontWeight: 500 }}>
                                    {stageLabel || ev.stage}
                                    {stageLabel && (
                                      <span style={{ color: 'var(--muted)', fontWeight: 400, marginLeft: 6 }}>
                                        ({ev.stage})
                                      </span>
                                    )}
                                  </div>
                                  {ev.endpoint && (
                                    <div style={{ color: 'var(--muted)', fontSize: 11, wordBreak: 'break-all' }}>
                                      {ev.endpoint}
                                    </div>
                                  )}
                                </div>
                                <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                                  {ev.http_status !== undefined && ev.http_status !== null && (
                                    <span
                                      className={`badge ${
                                        ev.http_status >= 400 ? 'badge-danger' : 'badge-neutral'
                                      }`}
                                      style={{ fontSize: 11 }}
                                    >
                                      HTTP {ev.http_status}
                                    </span>
                                  )}
                                  <span style={{ color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
                                    {formatTime(ev.received_at)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Дорожки аудиозаписи */}
            <div className="detail-section">
              <h3><Volume2 size={18} /> Аудиозапись</h3>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {detail.has_recording && (
                  <button
                    className="btn btn-primary"
                    onClick={() => playCall(detail, 'mix')}
                  >
                    <Play size={14} /> Весь звонок
                  </button>
                )}
                {detail.has_recording && (
                  <button
                    className={`btn ${currentCall?.id === detail.id && audioKind === 'client' ? 'btn-primary' : ''}`}
                    onClick={() => playCall(detail, 'client')}
                  >
                    <Play size={14} /> Дорожка клиента
                  </button>
                )}
                {detail.has_recording && (
                  <button
                    className={`btn ${currentCall?.id === detail.id && audioKind === 'staff' ? 'btn-primary' : ''}`}
                    onClick={() => playCall(detail, 'staff')}
                  >
                    <Play size={14} /> Ася / АТС / сотрудник
                  </button>
                )}
                {detail.has_message && (
                  <button
                    className="btn btn-primary"
                    onClick={() => playCall(detail, 'message')}
                  >
                    <Play size={14} /> Голосовое сообщение
                  </button>
                )}
                {!detail.has_recording && !detail.has_message && (
                  <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                    {detail.voicemail_left ? 'Сообщение было оставлено, но запись уже удалена' : 'Запись отсутствует'}
                  </span>
                )}
              </div>
              {currentCall?.id === detail.id && audioError && (
                <div style={{ color: 'var(--miss)', fontSize: 12, marginTop: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertCircle size={14} /> {audioError}
                </div>
              )}
            </div>

            {/* Выжимка */}
            <div className="detail-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3><Bot size={18} /> Выжимка</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {canRetrySummary && (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      disabled={!!activeRetryKey}
                      onClick={() =>
                        runRetryAction({
                          section: 'summary',
                          key: 'summary',
                          endpoint: `/api/calls/${detail.id}/retry-summary`,
                          fallback409: 'Не удалось перезапустить генерацию выжимки',
                          fallbackError: 'Ошибка перезапуска выжимки',
                        })
                      }
                    >
                      {activeRetryKey === 'summary' ? (
                        <>
                          <RefreshCw size={12} className="animate-spin" /> Запуск...
                        </>
                      ) : detail.summary_status === 'failed' ? (
                        'Повторить выжимку'
                      ) : (
                        'Пересобрать выжимку'
                      )}
                    </button>
                  )}
                  {detail.summary_status === 'completed' && <span className="badge badge-success">Готово</span>}
                  {detail.summary_status === 'pending' && (
                    <span className="badge badge-warning">
                      {canManage && callOutputsEnabled === false ? 'Приостановлено' : 'Обработка...'}
                    </span>
                  )}
                  {detail.summary_status === 'skipped' && <span className="badge badge-neutral">Пропущено</span>}
                  {detail.summary_status === 'failed' && <span className="badge badge-danger">Ошибка</span>}
                </div>
              </div>

              {retryErrors.summary && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    color: 'var(--miss)',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0 }} />
                  <span>{retryErrors.summary}</span>
                </div>
              )}

              {detail.summary ? (
                <div className="summary-card">
                  <div className="summary-item">
                    <b>Суть обращения:</b>
                    <span>{detail.summary.topic || '—'}</span>
                  </div>

                  {detail.summary.agreements && detail.summary.agreements.length > 0 && (
                    <div className="summary-item">
                      <b>Договорённости:</b>
                      <ul>
                        {detail.summary.agreements.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {detail.summary.next_steps && detail.summary.next_steps.length > 0 && (
                    <div className="summary-item">
                      <b>Следующие действия:</b>
                      <ul>
                        {detail.summary.next_steps.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {detail.summary.deal_code && (
                    <div className="summary-item" style={{ marginTop: 6 }}>
                      <b>Код сделки:</b>
                      <span className="badge badge-success" style={{ fontSize: 12, marginTop: 4 }}>
                        {detail.summary.deal_code}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className="summary-card"
                  style={{ color: detail.summary_status === 'failed' && detail.summary_error ? 'var(--miss)' : 'var(--muted)' }}
                >
                  {detail.summary_status === 'failed'
                    ? detail.summary_error || 'Не удалось сформировать выжимку.'
                    : detail.summary_status === 'pending'
                    ? canManage && callOutputsEnabled === false
                      ? 'Формирование выжимок приостановлено в настройках.'
                      : 'Выжимка формируется...'
                    : detail.summary_status === 'skipped'
                    ? 'Формирование выжимки для этого звонка пропущено.'
                    : 'Выжимка не формировалась для этого звонка.'}
                </div>
              )}
            </div>

            {/* Расшифровка */}
            <div className="detail-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3><MessageSquare size={18} /> Расшифровка</h3>
                {(() => {
                  const shownStatus =
                    activeTranscriptMode === 'full'
                      ? detail.full_transcription_status ?? null
                      : detail.transcription_status;
                  const shownText =
                    activeTranscriptMode === 'full'
                      ? detail.full_transcript ?? null
                      : detail.transcript;

                  return (
                    <>
                      {shownStatus === 'completed' &&
                        (shownText && shownText.trim() ? (
                          <span className="badge badge-success">Распознано</span>
                        ) : (
                          <span className="badge badge-neutral">Речь не распознана</span>
                        ))}
                      {shownStatus && IN_PROGRESS_STATUSES.has(shownStatus) && (
                        <span className="badge badge-warning">
                          {activeTranscriptMode === 'full'
                            ? 'Полная расшифровка готовится'
                            : 'Расшифровка в обработке'}
                        </span>
                      )}
                      {shownStatus === 'failed' && <span className="badge badge-danger">Ошибка</span>}
                    </>
                  );
                })()}
              </div>

              {(hasFullSwitcher || canRetranscribeVoicemail || canRetryTranscription) && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    flexWrap: 'wrap',
                    marginBottom: 10,
                  }}
                >
                  {hasFullSwitcher && (
                    <div className="chips">
                      <button
                        type="button"
                        className={`chip ${activeTranscriptMode === 'short' ? 'active' : ''}`}
                        style={{ border: activeTranscriptMode === 'short' ? 'none' : undefined }}
                        onClick={() => setTranscriptView('short')}
                      >
                        Голосовое сообщение
                      </button>
                      <button
                        type="button"
                        className={`chip ${activeTranscriptMode === 'full' ? 'active' : ''}`}
                        style={{ border: activeTranscriptMode === 'full' ? 'none' : undefined }}
                        onClick={() => setTranscriptView('full')}
                      >
                        Весь звонок
                      </button>
                    </div>
                  )}

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' }}>
                    {canRetryTranscription && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        disabled={!!activeRetryKey}
                        onClick={() => {
                          const isCompleted = detail.transcription_status === 'completed';
                          runRetryAction({
                            section: 'transcription',
                            key: isCompleted ? 'transcription-reset' : 'transcription',
                            endpoint: isCompleted
                              ? `/api/calls/${detail.id}/retry-transcription?reset_text=true`
                              : `/api/calls/${detail.id}/retry-transcription`,
                            fallback409: 'Невозможно перезапустить расшифровку',
                            fallbackError: 'Ошибка перезапуска расшифровки',
                          });
                        }}
                      >
                        {activeRetryKey === 'transcription' || activeRetryKey === 'transcription-reset' ? (
                          <>
                            <RefreshCw size={13} className="animate-spin" /> Запуск...
                          </>
                        ) : detail.transcription_status === 'failed' ? (
                          'Повторить расшифровку'
                        ) : (
                          'Перерасшифровать заново'
                        )}
                      </button>
                    )}

                    {canRetranscribeVoicemail && (
                      <button
                        type="button"
                        className="btn"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        disabled={!!activeRetryKey}
                        onClick={() =>
                          runRetryAction({
                            section: 'transcription',
                            key: 'retranscribe-voicemail',
                            endpoint: `/api/calls/${detail.id}/retranscribe-voicemail`,
                            fallback409: 'Полная расшифровка недоступна для этого звонка',
                            fallbackError: 'Не удалось запустить полную расшифровку',
                            onAccepted: () => setTranscriptView('full'),
                          })
                        }
                      >
                        {activeRetryKey === 'retranscribe-voicemail' ? (
                          <>
                            <RefreshCw size={13} className="animate-spin" /> Запуск...
                          </>
                        ) : detail.full_transcription_status === 'failed' ? (
                          'Повторить полную расшифровку'
                        ) : (
                          'Расшифровать весь звонок'
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {hasFullSwitcher && (
                <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8, lineHeight: 1.4 }}>
                  {activeTranscriptMode === 'full'
                    ? 'Только речь клиента от начала до конца звонка (без фраз автоответчика и АТС).'
                    : 'Речь клиента после звукового сигнала (по ней строятся выжимка и отправка в Bitrix24).'}
                </p>
              )}

              {retryErrors.transcription && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    color: 'var(--miss)',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0 }} />
                  <span>{retryErrors.transcription}</span>
                </div>
              )}

              {activeTranscriptMode === 'full'
                ? renderTranscriptSectionBody(
                    detail.full_transcription_status ?? null,
                    detail.full_transcription_error,
                    detail.full_transcript,
                    'Полная расшифровка готовится'
                  )
                : renderTranscriptSectionBody(
                    detail.transcription_status,
                    detail.transcription_error,
                    detail.transcript,
                    'Расшифровка в обработке...'
                  )}
            </div>

            {/* Доставка в Bitrix24 */}
            <div className="detail-section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <h3><Send size={18} /> Доставка в Bitrix24</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {canManage && hasFailedBitrix && (
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      disabled={!!activeRetryKey}
                      onClick={() =>
                        runRetryAction({
                          section: 'bitrix',
                          key: 'bitrix',
                          endpoint: `/api/calls/${detail.id}/retry-bitrix`,
                          fallback409: 'Нет сбойных доставок для повтора',
                          fallbackError: 'Ошибка перезапуска доставки в Bitrix24',
                        })
                      }
                    >
                      {activeRetryKey === 'bitrix' ? (
                        <>
                          <RefreshCw size={12} className="animate-spin" /> Запуск...
                        </>
                      ) : (
                        'Повторить доставку'
                      )}
                    </button>
                  )}
                  {detail.bitrix_routing_status === 'resolved' && <span className="badge badge-success">Маршрут найден</span>}
                  {detail.bitrix_routing_status === 'failed' && <span className="badge badge-danger">Ошибка</span>}
                  {detail.bitrix_routing_status === 'skipped' && <span className="badge badge-neutral">Адресаты не найдены</span>}
                </div>
              </div>

              {canManage && hasUncertainBitrix && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'rgba(245, 158, 11, 0.1)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--wait)', lineHeight: 1.45 }}>
                    Есть доставки со статусом «Доставка не подтверждена». Перед повторной отправкой обязательно проверьте диалог и карточку в Bitrix24, чтобы не продублировать сообщение.
                  </div>
                  <div>
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '5px 12px', fontSize: 12, borderColor: 'rgba(245, 158, 11, 0.5)', color: 'var(--wait)' }}
                      disabled={!!activeRetryKey}
                      onClick={() =>
                        runRetryAction({
                          section: 'bitrix',
                          key: 'bitrix-uncertain',
                          endpoint: `/api/calls/${detail.id}/retry-bitrix?include_uncertain=true`,
                          fallback409: 'Нечего повторно отправлять в Bitrix24',
                          fallbackError: 'Ошибка повторной отправки в Bitrix24',
                        })
                      }
                    >
                      {activeRetryKey === 'bitrix-uncertain' ? (
                        <>
                          <RefreshCw size={12} className="animate-spin" /> Запуск...
                        </>
                      ) : (
                        'Повторить неподтверждённые'
                      )}
                    </button>
                  </div>
                </div>
              )}

              {retryErrors.bitrix && (
                <div
                  style={{
                    marginBottom: 10,
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'rgba(239, 68, 68, 0.08)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    color: 'var(--miss)',
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0 }} />
                  <span>{retryErrors.bitrix}</span>
                </div>
              )}

              {detail.bitrix_deliveries && detail.bitrix_deliveries.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {detail.bitrix_deliveries.map((del, idx) => {
                    const label =
                      del.target_name?.trim() ||
                      RECIPIENT_LABELS[del.destination] ||
                      del.destination;
                    const url = del.target_url?.trim();
                    const deliveryKind =
                      del.destination === 'chat' ? 'Личное сообщение' : 'Комментарий в CRM';

                    return (
                      <div
                        key={`${del.destination}-${del.target_id}-${del.part ?? idx}`}
                        className="card"
                        style={{ padding: '12px 16px', margin: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
                      >
                        <div style={{ minWidth: 0 }}>
                          {url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link"
                              style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}
                            >
                              <span>{label}</span>
                              <ExternalLink size={12} />
                            </a>
                          ) : (
                            <b style={{ color: 'var(--dark)', display: 'block' }}>{label}</b>
                          )}
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>
                            {deliveryKind}
                          </div>
                          {del.last_error && (
                            <div style={{ fontSize: 11, color: 'var(--miss)', marginTop: 2 }}>
                              {del.last_error}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                          {del.parts !== undefined && del.parts !== null && del.parts > 1 && del.part !== undefined && del.part !== null && (
                            <span className="badge badge-neutral" style={{ fontSize: 11 }}>
                              Часть {del.part} из {del.parts}
                            </span>
                          )}
                          {del.status === 'sent' && <span className="badge badge-success">Отправлено</span>}
                          {del.status === 'sending' && <span className="badge badge-warning">Отправка</span>}
                          {del.status === 'pending' && <span className="badge badge-neutral">В очереди</span>}
                          {del.status === 'uncertain' && <span className="badge badge-warning">Доставка не подтверждена</span>}
                          {del.status === 'failed' && <span className="badge badge-danger">Ошибка</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="summary-card" style={{ color: 'var(--muted)' }}>
                  {detail.bitrix_routing_status === 'skipped'
                    ? 'Адресаты для отправки выжимки в Bitrix24 не найдены.'
                    : 'Задач доставки в Bitrix24 для этого звонка нет.'}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>

    <BitrixContactsModal
      state={contactsModalState}
      onClose={closeContactsModal}
    />
    </>
  );
}
