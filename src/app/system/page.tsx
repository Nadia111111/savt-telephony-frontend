'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/components/AuthContext';
import { SystemQueueKind, SystemStatusResponse } from '@/types/telephony';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import { SystemQueueModal } from '@/components/SystemQueueModal';
import CallDrawer from '@/components/CallDrawer';
import {
  Activity,
  Database,
  PhoneCall,
  HardDrive,
  Cpu,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Lock,
  Radio,
  ListChecks,
  ChevronRight,
} from 'lucide-react';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const units = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export default function SystemStatusPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const [data, setData] = useState<SystemStatusResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [manualRefreshing, setManualRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [activeQueueKind, setActiveQueueKind] = useState<SystemQueueKind | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<number | null>(null);
  const [queueRefreshSignal, setQueueRefreshSignal] = useState<number>(0);

  const fetchStatus = useCallback(async (opts?: { silent?: boolean }) => {
    if (!isAdmin) return;
    const silent = opts?.silent ?? false;
    if (!silent) {
      setError(null);
    }
    try {
      const res = await apiFetch('/api/system/status', { cache: 'no-store' });
      if (res.status === 403) {
        setError('Нет доступа к мониторингу системы (требуется роль admin)');
        setData(null);
        return;
      }
      if (!res.ok) {
        if (!silent) {
          setError(await extractApiError(res, `Ошибка загрузки состояния системы (${res.status})`));
        }
        return;
      }
      const json: SystemStatusResponse = await res.json();
      setData(json);
      setError(null);
      setLastUpdated(
        new Date().toLocaleTimeString('ru-RU', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      );
    } catch {
      if (!silent) {
        setError('Не удалось получить состояние системы с сервера');
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return;
    void fetchStatus();
  }, [isAdmin, fetchStatus]);

  useAutoRefresh(() => fetchStatus({ silent: true }), {
    enabled: isAdmin,
    intervalMs: 20000,
    minFocusGapMs: 2000,
  });

  if (!isAdmin) {
    return (
      <div className="card" style={{ padding: 32, textAlign: 'center' }}>
        <Lock size={32} style={{ color: 'var(--miss)', margin: '0 auto 12px' }} />
        <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--dark)', marginBottom: 6 }}>
          Доступ запрещён
        </h2>
        <p style={{ fontSize: 13, color: 'var(--muted)' }}>
          Мониторинг состояния системы доступен только пользователям с ролью <b>admin</b>.
        </p>
      </div>
    );
  }

  const handleManualRefresh = async () => {
    setManualRefreshing(true);
    try {
      await fetchStatus();
    } finally {
      setTimeout(() => setManualRefreshing(false), 450);
    }
  };

  const workerEntries = data?.workers ? Object.entries(data.workers) : [];
  const diskPercent = data?.disk ? Math.max(0, Math.min(100, Number(data.disk.used_percent) || 0)) : 0;

  return (
    <div>
      {/* Шапка и кнопка обновления */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: 16, fontWeight: 600, color: 'var(--dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} style={{ color: 'var(--primary)' }} />
            Мониторинг состояния системы
            {data && (
              <span className={`badge ${data.status === 'ok' ? 'badge-success' : 'badge-warning'}`} style={{ marginLeft: 4 }}>
                {data.status === 'ok' ? 'OK' : 'Деградация (degraded)'}
              </span>
            )}
          </h1>
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            Автообновление каждые 20 секунд{lastUpdated ? ` · обновлено в ${lastUpdated}` : ''}
          </p>
        </div>

        <button
          type="button"
          className="btn"
          disabled={loading || manualRefreshing}
          onClick={handleManualRefresh}
        >
          <RefreshCw size={14} className={loading || manualRefreshing ? 'animate-spin' : ''} />{' '}
          {manualRefreshing ? 'Обновление...' : 'Обновить'}
        </button>
      </div>

      {error && (
        <div
          className="info-banner"
          style={{ background: 'rgba(239, 68, 68, 0.08)', borderColor: 'rgba(239, 68, 68, 0.3)', marginBottom: 16 }}
        >
          <AlertCircle size={20} style={{ stroke: 'var(--miss)', flexShrink: 0 }} />
          <p style={{ color: 'var(--miss)' }}>{error}</p>
        </div>
      )}

      {loading && !data ? (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--muted)' }}>
          <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 10px' }} />
          Загрузка состояния системы...
        </div>
      ) : data ? (
        <>
          {/* Базовые сервисы: Сводный статус, PostgreSQL, Asterisk AMI */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)' }}>
                  <Activity size={16} style={{ color: 'var(--primary)' }} /> Сводное состояние
                </span>
                <span className={`badge ${data.status === 'ok' ? 'badge-success' : 'badge-warning'}`}>
                  {data.status}
                </span>
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, color: data.status === 'ok' ? 'var(--out)' : 'var(--wait)' }}>
                {data.status === 'ok' ? 'Все компоненты в норме' : 'Обнаружены проблемы'}
              </div>
            </div>

            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)' }}>
                  <Database size={16} style={{ color: 'var(--primary)' }} /> PostgreSQL
                </span>
                <span className={`badge ${data.db === 'ok' ? 'badge-success' : 'badge-danger'}`}>
                  {data.db}
                </span>
              </div>
              <div style={{ fontSize: 15, fontWeight: 600, color: data.db === 'ok' ? 'var(--out)' : 'var(--miss)' }}>
                {data.db === 'ok' ? 'База данных доступна' : 'База данных недоступна'}
              </div>
            </div>

            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)' }}>
                  <PhoneCall size={16} style={{ color: 'var(--primary)' }} /> Asterisk AMI
                </span>
                <span
                  className={`badge ${
                    data.ami === 'connected'
                      ? 'badge-success'
                      : data.ami === 'disabled'
                      ? 'badge-neutral'
                      : 'badge-danger'
                  }`}
                >
                  {data.ami}
                </span>
              </div>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 600,
                  color:
                    data.ami === 'connected'
                      ? 'var(--out)'
                      : data.ami === 'disabled'
                      ? 'var(--muted)'
                      : 'var(--miss)',
                }}
              >
                {data.ami === 'connected'
                  ? 'Подключено к АТС'
                  : data.ami === 'disabled'
                  ? 'Интеграция отключена'
                  : 'Нет связи с АТС'}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16, marginBottom: 16 }}>
            {/* SIP-транки */}
            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Radio size={17} style={{ color: 'var(--primary)' }} /> SIP-транки
                </h2>
                <span
                  className={`badge ${
                    data.sip_trunks_status === 'ok'
                      ? 'badge-success'
                      : data.sip_trunks_status === 'degraded'
                      ? 'badge-danger'
                      : 'badge-neutral'
                  }`}
                >
                  {data.sip_trunks_status}
                </span>
              </div>

              {!data.sip_trunks || data.sip_trunks.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Список SIP-транков пуст.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {data.sip_trunks.map((trunk) => {
                    const isRegistered = trunk.status === 'Registered';
                    return (
                      <div
                        key={trunk.name}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: isRegistered
                            ? '1px solid var(--border)'
                            : '1px solid rgba(239, 68, 68, 0.45)',
                          background: isRegistered ? 'var(--card)' : 'rgba(239, 68, 68, 0.08)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <b style={{ fontSize: 13, color: 'var(--dark)', display: 'block' }}>
                            {trunk.name}
                          </b>
                          {trunk.server_uri && (
                            <span style={{ fontSize: 11, color: 'var(--muted)', wordBreak: 'break-all' }}>
                              {trunk.server_uri}
                            </span>
                          )}
                        </div>
                        <span className={`badge ${isRegistered ? 'badge-success' : 'badge-danger'}`}>
                          {trunk.status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Фоновые воркеры */}
            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Cpu size={17} style={{ color: 'var(--primary)' }} /> Фоновые воркеры
                </h2>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{workerEntries.length}</span>
              </div>

              {workerEntries.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Данные о воркерах отсутствуют.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {workerEntries.map(([name, status]) => {
                    const isFailed = status === 'failed';
                    const isRunning = status === 'running';
                    return (
                      <div
                        key={name}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: isFailed
                            ? '1px solid rgba(239, 68, 68, 0.45)'
                            : '1px solid var(--border)',
                          background: isFailed ? 'rgba(239, 68, 68, 0.08)' : 'var(--card)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <b style={{ fontSize: 13, color: 'var(--dark)' }}>{name}</b>
                        <span
                          className={`badge ${
                            isRunning
                              ? 'badge-success'
                              : isFailed
                              ? 'badge-danger'
                              : 'badge-warning'
                          }`}
                        >
                          {status}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Диск и Очереди */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 16 }}>
            {/* Диск записей */}
            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <HardDrive size={17} style={{ color: 'var(--primary)' }} /> Диск записей
                </h2>
                <span className={`badge ${data.disk?.available ? 'badge-success' : 'badge-danger'}`}>
                  {data.disk?.available ? 'Доступен' : 'Недоступен'}
                </span>
              </div>

              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10, wordBreak: 'break-all' }}>
                Путь: <code style={{ color: 'var(--dark)' }}>{data.disk?.path || '—'}</code>
              </div>

              {data.disk?.available ? (
                <>
                  <div
                    style={{
                      width: '100%',
                      height: 10,
                      borderRadius: 999,
                      background: 'var(--soft)',
                      overflow: 'hidden',
                      marginBottom: 10,
                    }}
                  >
                    <div
                      style={{
                        width: `${diskPercent}%`,
                        height: '100%',
                        borderRadius: 999,
                        background:
                          diskPercent >= 90
                            ? 'var(--miss)'
                            : diskPercent >= 75
                            ? 'var(--wait)'
                            : 'var(--primary)',
                        transition: 'width .25s ease',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: 'var(--dark)' }}>
                      Свободно: <b>{formatBytes(data.disk.free_bytes)}</b> из {formatBytes(data.disk.total_bytes)}
                    </span>
                    <b
                      style={{
                        color:
                          diskPercent >= 90
                            ? 'var(--miss)'
                            : diskPercent >= 75
                            ? 'var(--wait)'
                            : 'var(--dark)',
                      }}
                    >
                      Занято {diskPercent.toFixed(1)}%
                    </b>
                  </div>
                </>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--miss)' }}>
                  Раздел хранения записей недоступен.
                </div>
              )}
            </div>

            {/* Очереди и ошибки задач */}
            <div className="card" style={{ margin: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h2 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <ListChecks size={17} style={{ color: 'var(--primary)' }} /> Очереди и ошибки обработки
                </h2>
                {data.queues &&
                  data.queues.transcription_failed === 0 &&
                  data.queues.summary_failed === 0 &&
                  data.queues.bitrix_failed === 0 &&
                  data.queues.bitrix_uncertain === 0 && (
                    <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={12} /> Без сбоев
                    </span>
                  )}
              </div>

              {data.queues === null ? (
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Статистика очередей недоступна, так как база данных отключена.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  {[
                    {
                      kind: 'transcription_pending' as SystemQueueKind,
                      label: 'В очереди расшифровки',
                      value: data.queues.transcription_pending,
                      alertType: 'neutral' as const,
                    },
                    {
                      kind: 'transcription_failed' as SystemQueueKind,
                      label: 'Сбои расшифровки',
                      value: data.queues.transcription_failed,
                      alertType: 'danger' as const,
                    },
                    {
                      kind: 'summary_failed' as SystemQueueKind,
                      label: 'Сбои выжимок',
                      value: data.queues.summary_failed,
                      alertType: 'danger' as const,
                    },
                    {
                      kind: 'bitrix_failed' as SystemQueueKind,
                      label: 'Сбои Bitrix24',
                      value: data.queues.bitrix_failed,
                      alertType: 'danger' as const,
                    },
                    {
                      kind: 'bitrix_uncertain' as SystemQueueKind,
                      label: 'Неподтвержд. Bitrix24',
                      value: data.queues.bitrix_uncertain,
                      alertType: 'warning' as const,
                    },
                  ].map((item) => {
                    const isClickable = item.value > 0;
                    const hasIssue = item.value > 0 && item.alertType !== 'neutral';
                    const borderColor = hasIssue
                      ? item.alertType === 'danger'
                        ? 'rgba(239, 68, 68, 0.45)'
                        : 'rgba(245, 158, 11, 0.45)'
                      : 'var(--border)';
                    const bgColor = hasIssue
                      ? item.alertType === 'danger'
                        ? 'rgba(239, 68, 68, 0.08)'
                        : 'rgba(245, 158, 11, 0.08)'
                      : 'var(--card)';
                    const valColor = hasIssue
                      ? item.alertType === 'danger'
                        ? 'var(--miss)'
                        : 'var(--wait)'
                      : 'var(--dark)';

                    const cardContent = (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{item.label}</span>
                          {isClickable && (
                            <ChevronRight
                              size={14}
                              style={{
                                color: hasIssue ? valColor : 'var(--primary)',
                                flexShrink: 0,
                              }}
                            />
                          )}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                          <span style={{ fontSize: 20, fontWeight: 700, color: valColor, fontVariantNumeric: 'tabular-nums' }}>
                            {item.value}
                          </span>
                          {isClickable && (
                            <span style={{ fontSize: 11, fontWeight: 500, color: hasIssue ? valColor : 'var(--primary)' }}>
                              Открыть
                            </span>
                          )}
                        </div>
                      </>
                    );

                    if (isClickable) {
                      return (
                        <button
                          key={item.kind}
                          type="button"
                          className="queue-stat-card clickable"
                          style={{
                            border: `1px solid ${borderColor}`,
                            background: bgColor,
                          }}
                          title={`Показать задачи: ${item.label}`}
                          onClick={() => setActiveQueueKind(item.kind)}
                        >
                          {cardContent}
                        </button>
                      );
                    }

                    return (
                      <div
                        key={item.kind}
                        className="queue-stat-card"
                        style={{
                          border: `1px solid ${borderColor}`,
                          background: bgColor,
                        }}
                      >
                        {cardContent}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      ) : null}

      <SystemQueueModal
        kind={activeQueueKind}
        isCallDrawerOpen={selectedCallId !== null}
        refreshSignal={queueRefreshSignal}
        onClose={() => setActiveQueueKind(null)}
        onOpenCall={(callId) => setSelectedCallId(callId)}
        onStatusChanged={() => fetchStatus({ silent: true })}
      />

      <CallDrawer
        callId={selectedCallId}
        onCallUpdated={() => {
          void fetchStatus({ silent: true });
          setQueueRefreshSignal((n) => n + 1);
        }}
        onClose={() => {
          setSelectedCallId(null);
          void fetchStatus({ silent: true });
          if (activeQueueKind) {
            setQueueRefreshSignal((n) => n + 1);
          }
        }}
      />
    </div>
  );
}
