'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { CallListItem, CallCounts, ActiveTab, PeriodId } from '@/types/telephony';
import { formatDayHeader, formatTime, formatDuration } from '@/lib/date-utils';
import { useStatisticsPeriods } from '@/lib/periods';
import { useDepartmentFilterOptions, getEmployeeLabel } from '@/lib/departments-filter';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { exportCallsBatch, CallExportFormat } from '@/lib/call-export';
import { useAudioPlayer } from '@/components/AudioPlayerContext';
import CallDrawer from '@/components/CallDrawer';
import CustomSelect from '@/components/CustomSelect';
import { BitrixContactsModal, useCallContactsLookup } from '@/components/BitrixContactsModal';
import { ArrowDownLeft, ArrowUpRight, ArrowDownRight, Play, Volume2, Search, Filter, AlertCircle, RefreshCw, ChevronLeft, ChevronRight, Download, X } from 'lucide-react';

const MOCK_CALLS: CallListItem[] = [
  {
    id: 16,
    started_at: '2026-11-20T16:24:00Z',
    ended_at: '2026-11-20T16:24:07Z',
    caller: '+375296214062',
    caller_raw: '+375 (29) 621-40-62',
    sector: 1,
    sector_name: 'Отдел продаж',
    sector_by_default: false,
    outcome: 'answered',
    answered_by: 'PJSIP/101',
    employee_name: 'Александр Долгополов',
    wait_seconds: 6,
    talk_seconds: 7,
    has_recording: true,
    has_message: false,
  },
  {
    id: 15,
    started_at: '2026-11-20T14:24:00Z',
    ended_at: '2026-11-20T14:24:05Z',
    caller: '+375296038704',
    caller_raw: '+375 (29) 603-87-04',
    sector: 2,
    sector_name: 'Служба поддержки',
    sector_by_default: false,
    outcome: 'abandoned_menu',
    answered_by: null,
    employee_name: 'Артём Горшков',
    wait_seconds: 5,
    talk_seconds: null,
    has_recording: false,
    has_message: false,
  },
  {
    id: 14,
    started_at: '2026-11-20T13:05:00Z',
    ended_at: '2026-11-20T13:06:32Z',
    caller: '+375296378799',
    caller_raw: '+375 (29) 637-87-99',
    sector: 1,
    sector_name: 'Отдел продаж',
    sector_by_default: false,
    outcome: 'answered',
    answered_by: 'PJSIP/102',
    employee_name: 'Ивар Бескостый',
    initiated_by: 'PJSIP/102',
    wait_seconds: 22,
    talk_seconds: 92,
    has_recording: true,
    has_message: false,
  },
  {
    id: 13,
    started_at: '2026-11-20T13:05:00Z',
    ended_at: '2026-11-20T13:23:10Z',
    caller: '+375296597057',
    caller_raw: '+375 (29) 659-70-57',
    sector: 3,
    sector_name: 'Отдел разработки ПО',
    sector_by_default: false,
    outcome: 'answered',
    answered_by: 'PJSIP/103',
    employee_name: 'Евгений Осипов',
    initiated_by: 'PJSIP/103',
    wait_seconds: 12,
    talk_seconds: 1090,
    has_recording: true,
    has_message: false,
  },
  {
    id: 12,
    started_at: '2026-11-20T12:12:00Z',
    ended_at: '2026-11-20T12:12:18Z',
    caller: '+375296105801',
    caller_raw: '+375 (29) 610-58-01',
    sector: 4,
    sector_name: 'Администрация',
    sector_by_default: false,
    outcome: 'answered',
    answered_by: 'PJSIP/104',
    employee_name: 'Анастасия Аксёнова',
    wait_seconds: 8,
    talk_seconds: 18,
    has_recording: true,
    has_message: false,
  },
  {
    id: 11,
    started_at: '2026-11-20T09:05:00Z',
    ended_at: '2026-11-20T09:06:24Z',
    caller: '+375296515747',
    caller_raw: '+375 (29) 651-57-47',
    sector: 5,
    sector_name: 'Бухгалтерия',
    sector_by_default: false,
    outcome: 'message_afterhours',
    answered_by: null,
    employee_name: 'Елена Герасимова',
    wait_seconds: 84,
    talk_seconds: 45,
    has_recording: false,
    has_message: true,
    voicemail_left: true,
  },
];

export default function HistoryPage() {
  const [typeTab, setTypeTab] = useState<'all' | ActiveTab>('all');
  const [voicemailFilter, setVoicemailFilter] = useState<'all' | 'true' | 'false'>('all');
  const {
    periodOptions,
    selectedPeriodId,
    setSelectedPeriodId,
    selectedPeriod,
    refreshPeriods,
  } = useStatisticsPeriods();
  const [sector, setSector] = useState<string>('');
  const [searchCaller, setSearchCaller] = useState<string>('');
  const [debouncedCaller, setDebouncedCaller] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [pageOffset, setPageOffset] = useState<number>(0);
  const pageSize = 50;
  const abortRef = useRef<AbortController | null>(null);
  const prevDatesRef = useRef<{ from: string; to: string }>({
    from: selectedPeriod.date_from,
    to: selectedPeriod.date_to,
  });

  const { departmentOptions, departmentsUnavailable } = useDepartmentFilterOptions();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedCaller(searchCaller.trim());
      setPageOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchCaller]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim().slice(0, 200));
      setPageOffset(0);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (
      prevDatesRef.current.from !== selectedPeriod.date_from ||
      prevDatesRef.current.to !== selectedPeriod.date_to
    ) {
      prevDatesRef.current = {
        from: selectedPeriod.date_from,
        to: selectedPeriod.date_to,
      };
      setPageOffset(0);
    }
  }, [selectedPeriod.date_from, selectedPeriod.date_to]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const [calls, setCalls] = useState<CallListItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [counts, setCounts] = useState<CallCounts>({
    incoming: 65,
    outgoing: 139,
    missed: 72,
    missed_with_voicemail: 18,
    missed_without_voicemail: 54,
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [manualRefreshing, setManualRefreshing] = useState<boolean>(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [selectedCallId, setSelectedCallId] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [exportingFormat, setExportingFormat] = useState<CallExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const { playCall, currentCall } = useAudioPlayer();
  const { loadingCallId, modalState: contactsModalState, closeModal: closeContactsModal, lookupCallContacts } = useCallContactsLookup();

  const fetchCalls = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setBackendError(null);

    const params = new URLSearchParams();
    params.set('limit', pageSize.toString());
    params.set('offset', pageOffset.toString());

    if (typeTab !== 'all') {
      params.set('tab', typeTab);
      if (typeTab === 'missed' && voicemailFilter !== 'all') {
        params.set('voicemail', voicemailFilter);
      }
    }

    if (selectedPeriod.date_from) params.set('date_from', selectedPeriod.date_from);
    if (selectedPeriod.date_to) params.set('date_to', selectedPeriod.date_to);

    if (sector) {
      params.set('sector', sector);
    }

    if (debouncedCaller) {
      params.set('caller', debouncedCaller);
    } else {
      params.delete('caller');
    }

    if (debouncedQuery) {
      params.set('q', debouncedQuery);
    }

    try {
      const res = await apiFetch(`/api/calls?${params.toString()}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (res.status === 403) {
        setBackendError('Нет доступа к журналу звонков');
        setCalls([]);
        setTotal(0);
        return;
      }
      if (!res.ok) {
        throw new Error(await extractApiError(res, `Ошибка загрузки звонков (${res.status})`));
      }
      const data = await res.json();
      setCalls(data.items || []);
      setTotal(data.total || 0);

      // Загрузка счётчиков с теми же границами и фильтрами
      const countsParams = new URLSearchParams();
      if (selectedPeriod.date_from) countsParams.set('date_from', selectedPeriod.date_from);
      if (selectedPeriod.date_to) countsParams.set('date_to', selectedPeriod.date_to);
      if (sector) countsParams.set('sector', sector);
      if (debouncedCaller) countsParams.set('caller', debouncedCaller);
      else countsParams.delete('caller');
      if (debouncedQuery) countsParams.set('q', debouncedQuery);

      const countsRes = await apiFetch(`/api/calls/counts?${countsParams.toString()}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      if (countsRes.ok) {
        const countsData = await countsRes.json();
        setCounts(countsData);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setBackendError(err.message || 'Бэкенд недоступен');
      // В качестве мягкого fallback показываем моковые данные
      setCalls(MOCK_CALLS);
      setTotal(MOCK_CALLS.length);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [typeTab, voicemailFilter, selectedPeriod.date_from, selectedPeriod.date_to, sector, debouncedCaller, debouncedQuery, pageOffset]);

  useEffect(() => {
    fetchCalls();
  }, [fetchCalls]);

  const handleResetFilters = () => {
    setSelectedPeriodId('current_month');
    setTypeTab('all');
    setVoicemailFilter('all');
    setSector('');
    setSearchCaller('');
    setDebouncedCaller('');
    setSearchQuery('');
    setDebouncedQuery('');
    setPageOffset(0);
    setSelectedIds([]);
  };

  const visibleCallIds = useMemo(() => calls.map((c) => c.id), [calls]);
  const allVisibleSelected =
    visibleCallIds.length > 0 && visibleCallIds.every((id) => selectedIds.includes(id));

  const toggleSelectCall = (callId: number) => {
    setSelectedIds((prev) =>
      prev.includes(callId) ? prev.filter((id) => id !== callId) : [...prev, callId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleCallIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleCallIds])));
    }
  };

  const handleBatchExport = async (format: CallExportFormat) => {
    if (exportingFormat) return;
    setExportingFormat(format);
    setExportError(null);
    try {
      await exportCallsBatch({
        format,
        ids: selectedIds.length > 0 ? selectedIds : undefined,
        filters:
          selectedIds.length === 0
            ? {
                tab: typeTab,
                voicemail: typeTab === 'missed' ? voicemailFilter : undefined,
                sector,
                caller: debouncedCaller,
                q: debouncedQuery,
                dateFrom: selectedPeriod.date_from,
                dateTo: selectedPeriod.date_to,
                limit: 100,
              }
            : undefined,
      });
    } catch (err: any) {
      setExportError(err?.message || 'Не удалось выгрузить звонки');
    } finally {
      setExportingFormat(null);
    }
  };

  // Группировка звонков по дням недели
  const groupedCalls = useMemo(() => {
    const groups: { [key: string]: CallListItem[] } = {};
    calls.forEach((c) => {
      const dayHeader = formatDayHeader(c.started_at);
      if (!groups[dayHeader]) {
        groups[dayHeader] = [];
      }
      groups[dayHeader].push(c);
    });
    return groups;
  }, [calls]);

  const totalAllCalls = (counts.incoming || 0) + (counts.missed || 0);

  return (
    <div>
      {/* Верхний заголовок-таб, экспорт и кнопка обновления */}
      <div className="tabs" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <button
          className="tab active"
          onClick={() => setPageOffset(0)}
        >
          Внешние звонки
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
          {selectedIds.length > 0 && (
            <>
              <span className="badge badge-neutral" style={{ fontSize: 12 }}>
                Выбрано: {selectedIds.length}
              </span>
              <button
                type="button"
                className="btn"
                style={{ padding: '6px 10px', fontSize: 12 }}
                onClick={() => setSelectedIds([])}
                disabled={!!exportingFormat}
              >
                Снять выбор
              </button>
            </>
          )}
          {(['txt', 'json'] as CallExportFormat[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              className="btn"
              disabled={!!exportingFormat || (loading && calls.length === 0)}
              title={
                selectedIds.length > 0
                  ? `Выгрузить выбранные звонки (${selectedIds.length}) в ${fmt.toUpperCase()}`
                  : `Выгрузить звонки по текущим фильтрам в ${fmt.toUpperCase()}`
              }
              onClick={() => handleBatchExport(fmt)}
            >
              {exportingFormat === fmt ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}{' '}
              {exportingFormat === fmt
                ? 'Выгрузка...'
                : `Экспорт ${fmt.toUpperCase()}`}
            </button>
          ))}
          <button
            type="button"
            className="btn"
            disabled={loading || manualRefreshing}
            onClick={async () => {
              setManualRefreshing(true);
              try {
                await Promise.all([refreshPeriods(), fetchCalls()]);
              } finally {
                setTimeout(() => setManualRefreshing(false), 450);
              }
            }}
          >
            <RefreshCw size={14} className={loading || manualRefreshing ? 'animate-spin' : ''} />{' '}
            {manualRefreshing ? 'Обновление...' : 'Обновить'}
          </button>
        </div>
      </div>

      {exportError && (
        <div
          className="info-banner"
          style={{
            background: 'rgba(239, 68, 68, 0.08)',
            borderColor: 'rgba(239, 68, 68, 0.3)',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertCircle size={20} style={{ stroke: 'var(--miss)', flexShrink: 0 }} />
            <p style={{ color: 'var(--miss)' }}>{exportError}</p>
          </div>
          <button
            type="button"
            className="btn"
            style={{ padding: 4, border: 'none', color: 'var(--miss)' }}
            onClick={() => setExportError(null)}
            title="Закрыть"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {backendError && (
        <div className="info-banner" style={{ background: 'rgba(239, 68, 68, 0.08)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <AlertCircle size={24} style={{ stroke: 'var(--miss)' }} />
          <p style={{ color: 'var(--miss)' }}>
            <b>Сервер телефонии не отвечает (127.0.0.1:18080):</b> {backendError}.<br />
            Показаны демонстрационные данные интерфейса. Для связи с живой ВМ запустите туннель: <code>ssh -N -L 18080:127.0.0.1:8000 siptrunk@10.1.0.148</code>
          </p>
        </div>
      )}

      {/* Панель фильтров */}
      <div className="card">
        <div className="filters-row">
          <div className="field" style={{ minWidth: 230 }}>
            <label>Период</label>
            <CustomSelect
              value={selectedPeriodId}
              onChange={(val) => {
                setSelectedPeriodId(val as PeriodId);
                setPageOffset(0);
              }}
              options={periodOptions.map((opt) => ({
                value: opt.id,
                label: opt.label,
              }))}
            />
          </div>

          <div className="field" style={{ minWidth: 210 }}>
            <label>Отдел (Сектор)</label>
            <CustomSelect
              value={sector}
              onChange={(val) => {
                setSector(String(val));
                setPageOffset(0);
              }}
              options={departmentOptions.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
            />
            {departmentsUnavailable && (
              <span style={{ fontSize: 11, color: 'var(--miss)', marginTop: 4 }}>
                Справочник отделов недоступен
              </span>
            )}
          </div>

          <div className="field">
            <label>Тип звонка</label>
            <div className="chips">
              <div
                className={`chip ${typeTab === 'all' ? 'active' : ''}`}
                onClick={() => { setTypeTab('all'); setPageOffset(0); }}
              >
                Все <span className="num">{totalAllCalls}</span>
              </div>
              <div
                className={`chip ${typeTab === 'incoming' ? 'active' : ''}`}
                onClick={() => { setTypeTab('incoming'); setPageOffset(0); }}
              >
                <ArrowDownLeft className="arrow in" />
                Входящие <span className="num">{counts.incoming}</span>
              </div>
              <div
                className={`chip ${typeTab === 'missed' ? 'active' : ''}`}
                onClick={() => { setTypeTab('missed'); setPageOffset(0); }}
              >
                <ArrowDownRight className="arrow miss" />
                Пропущенные <span className="num">{counts.missed}</span>
              </div>
            </div>
          </div>

          {/* Дополнительный фильтр для пропущенных */}
          {typeTab === 'missed' && (
            <div className="field">
              <label>Голосовая почта</label>
              <div className="chips">
                <div
                  className={`chip ${voicemailFilter === 'all' ? 'active' : ''}`}
                  onClick={() => { setVoicemailFilter('all'); setPageOffset(0); }}
                >
                  Все
                </div>
                <div
                  className={`chip ${voicemailFilter === 'true' ? 'active' : ''}`}
                  onClick={() => { setVoicemailFilter('true'); setPageOffset(0); }}
                >
                  С голосовым <span className="num">{counts.missed_with_voicemail || 0}</span>
                </div>
                <div
                  className={`chip ${voicemailFilter === 'false' ? 'active' : ''}`}
                  onClick={() => { setVoicemailFilter('false'); setPageOffset(0); }}
                >
                  Без голосового <span className="num">{counts.missed_without_voicemail || 0}</span>
                </div>
              </div>
            </div>
          )}

          <div className="field" style={{ marginLeft: 'auto' }}>
            <label>По разговору / выжимке</label>
            <div className="search" style={{ marginLeft: 0 }}>
              <input
                placeholder="Слова, тема, сделка..."
                maxLength={200}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setDebouncedQuery(searchQuery.trim().slice(0, 200));
                    setPageOffset(0);
                  }
                }}
              />
              <Search size={16} />
            </div>
          </div>

          <div className="field">
            <label>По номеру клиента</label>
            <div className="search" style={{ marginLeft: 0 }}>
              <input
                placeholder="Поиск по номеру..."
                value={searchCaller}
                onChange={(e) => setSearchCaller(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setDebouncedCaller(searchCaller.trim());
                    setPageOffset(0);
                  }
                }}
              />
              <Search size={16} />
            </div>
          </div>
        </div>

        <button className="reset" onClick={handleResetFilters}>
          Сбросить все фильтры
        </button>
      </div>

      {/* Таблица звонков */}
      <div className="card" style={{ padding: '8px 0', overflow: 'hidden' }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 38, textAlign: 'center' }}>
                <input
                  type="checkbox"
                  aria-label="Выбрать все звонки на странице"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  style={{ cursor: 'pointer', accentColor: 'var(--primary)' }}
                />
              </th>
              <th style={{ width: '21%' }}>Клиент</th>
              <th style={{ width: '20%' }}>Сотрудник</th>
              <th style={{ width: '18%' }}>Отдел</th>
              <th>Начало</th>
              <th>Ожидание</th>
              <th style={{ textAlign: 'right' }}>Длительность</th>
              <th style={{ width: 44 }}></th>
            </tr>
          </thead>
          <tbody>
            {loading && calls.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px 0', color: 'var(--muted)' }}>
                  <RefreshCw className="animate-spin" size={20} style={{ margin: '0 auto 8px' }} />
                  Загрузка списка звонков...
                </td>
              </tr>
            ) : Object.keys(groupedCalls).length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '48px 0', color: 'var(--muted)' }}>
                  Звонков за выбранный период не найдено
                </td>
              </tr>
            ) : (
              Object.entries(groupedCalls).map(([dayHeader, dayCalls]) => (
                <React.Fragment key={dayHeader}>
                  <tr className="date-row">
                    <td colSpan={8}>{dayHeader}</td>
                  </tr>
                  {dayCalls.map((c) => {
                    const isCallerSelected = currentCall?.id === c.id;
                    const isRowChecked = selectedIds.includes(c.id);
                    const callerDisplay = c.caller || c.caller_raw || 'Не определён';
                    const employeeLabel = getEmployeeLabel(c);
                    const isIncoming = c.outcome === 'answered' && !c.initiated_by;
                    const isMissed =
                      c.outcome === 'abandoned_menu' ||
                      c.outcome === 'abandoned_queue' ||
                      c.outcome === 'message_afterhours' ||
                      c.outcome === 'message_queue_full' ||
                      c.outcome === 'message_no_answer';
                    const isOutgoing = !!c.initiated_by;

                    return (
                      <tr
                        key={c.id}
                        className={`data-row ${isCallerSelected ? 'active-row' : ''}`}
                        onClick={() => setSelectedCallId(c.id)}
                      >
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Выбрать звонок ${c.id}`}
                            checked={isRowChecked}
                            onChange={() => toggleSelectCall(c.id)}
                            style={{ cursor: 'pointer', accentColor: 'var(--primary)' }}
                          />
                        </td>
                        <td>
                          <div className="cell-icon">
                            {isMissed ? (
                              <ArrowDownRight className="arrow miss" />
                            ) : isOutgoing ? (
                              <ArrowUpRight className="arrow out" />
                            ) : (
                              <ArrowDownLeft className="arrow in" />
                            )}
                            {c.caller || c.caller_raw ? (
                              <button
                                type="button"
                                className="link"
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  font: 'inherit',
                                  cursor: loadingCallId === c.id ? 'wait' : 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                  textAlign: 'left',
                                }}
                                disabled={loadingCallId === c.id}
                                title="Найти контакт в Bitrix24"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  lookupCallContacts(c.id, callerDisplay);
                                }}
                              >
                                <span>{callerDisplay}</span>
                                {loadingCallId === c.id && <RefreshCw size={13} className="animate-spin" />}
                              </button>
                            ) : (
                              <span>{callerDisplay}</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="link" onClick={(e) => { e.stopPropagation(); setSelectedCallId(c.id); }}>
                            {employeeLabel}
                          </span>
                        </td>
                        <td>
                          {c.sector_name ? (
                            <>
                              <span>{c.sector_name}</span>
                              {(c.sector_number ?? c.sector) !== null && (
                                <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 4 }}>
                                  (сектор {c.sector_number ?? c.sector})
                                </span>
                              )}
                            </>
                          ) : c.sector ? (
                            `Сектор ${c.sector}`
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>{formatTime(c.started_at)}</td>
                        <td>{formatDuration(c.wait_seconds)}</td>
                        <td style={{ textAlign: 'right' }}>
                          {c.ended_at === null ? (
                            <span className="badge badge-warning">В процессе</span>
                          ) : isMissed ? (
                            <span className="badge badge-danger">
                              {c.has_message ? 'голосовое' : 'до дозвона'}
                            </span>
                          ) : c.outcome === 'bot_answered' ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                              <span className="badge badge-neutral" style={{ fontSize: 11 }}>Принято Асей</span>
                              <span>{formatDuration(c.talk_seconds)}</span>
                            </div>
                          ) : (
                            formatDuration(c.talk_seconds)
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                          {(c.has_recording || c.has_message) && (
                            <button
                              className="btn"
                              style={{ padding: 6, borderRadius: '50%', border: 'none' }}
                              title="Прослушать запись"
                              onClick={() => playCall(c)}
                            >
                              <Play size={14} style={{ marginLeft: 1 }} />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>

        {/* Пагинация */}
        {total > pageSize && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderTop: '1px solid var(--border)' }}>
            <span style={{ fontSize: 13, color: 'var(--muted)' }}>
              Показано {pageOffset + 1}–{Math.min(pageOffset + pageSize, total)} из {total}
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="btn"
                disabled={pageOffset === 0}
                onClick={() => setPageOffset(Math.max(0, pageOffset - pageSize))}
              >
                <ChevronLeft size={16} /> Назад
              </button>
              <button
                className="btn"
                disabled={pageOffset + pageSize >= total}
                onClick={() => setPageOffset(pageOffset + pageSize)}
              >
                Вперёд <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Карточка звонка (Drawer) */}
      <CallDrawer
        callId={selectedCallId}
        onClose={() => setSelectedCallId(null)}
      />

      {/* Карточки контактов Bitrix24 */}
      <BitrixContactsModal
        state={contactsModalState}
        onClose={closeContactsModal}
      />
    </div>
  );
}
