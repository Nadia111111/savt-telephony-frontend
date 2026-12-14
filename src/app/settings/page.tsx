'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  TelephonySettings,
  DayOfWeek,
  DepartmentsResponse,
  VoiceBotMode,
  VoiceBotSettingsResponse,
  BitrixContentFormat,
  CallOutputsSettingsResponse,
  BlacklistListResponse,
  BlacklistAddResponse,
} from '@/types/telephony';
import { useAuth } from '@/components/AuthContext';
import CustomSelect from '@/components/CustomSelect';
import CustomDatePicker from '@/components/CustomDatePicker';
import CustomTimePicker from '@/components/CustomTimePicker';
import { apiFetch, extractApiError } from '@/lib/api-client';
import {
  Phone,
  Clock,
  Calendar,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Sliders,
  Voicemail,
  Lock,
  Bot,
  Send,
  Ban,
} from 'lucide-react';

const DAYS: { key: DayOfWeek; label: string; full: string }[] = [
  { key: 'mon', label: 'Пн', full: 'Понедельник' },
  { key: 'tue', label: 'Вт', full: 'Вторник' },
  { key: 'wed', label: 'Ср', full: 'Среда' },
  { key: 'thu', label: 'Чт', full: 'Четверг' },
  { key: 'fri', label: 'Пт', full: 'Пятница' },
  { key: 'sat', label: 'Сб', full: 'Суббота' },
  { key: 'sun', label: 'Вс', full: 'Воскресенье' },
];

const DEFAULT_SETTINGS: TelephonySettings = {
  work_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
  opens_at: '08:00',
  closes_at: '17:00',
  menu_attempts: 3,
  menu_timeout_seconds: 6,
  default_sector: 1,
  queue_wait_seconds: null,
  ring_time_seconds: 20,
  voicemail_max_seconds: 120,
  voicemail_silence_seconds: 5,
};

const VOICE_BOT_MODES: Array<{
  value: VoiceBotMode;
  label: string;
  description: string;
}> = [
  {
    value: 'always',
    label: 'По штатным правилам',
    description:
      'В рабочее время Ася отвечает в предусмотренных отделах. Вне графика действует нерабочий сценарий с Асей.',
  },
  {
    value: 'afterhours',
    label: 'Только в нерабочее время',
    description:
      'Днём звонок проходит по меню в отдел. После закрытия, в выходные по графику и в праздники отвечает Ася.',
  },
  {
    value: 'off',
    label: 'Выключена',
    description:
      'В рабочее время действует меню с маршрутизацией по отделам, вне графика доступно голосовое сообщение.',
  },
];

const BITRIX_CONTENT_OPTIONS: Array<{ value: BitrixContentFormat; label: string }> = [
  { value: 'summary', label: 'Выжимку' },
  { value: 'transcript', label: 'Полный диалог' },
];

type RemoteSettingConfig = {
  endpoint: string;
  unavailable503Message: string;
  unavailable404Message: string;
  loadErrorFallback: string;
  saveErrorFallback: string;
};

function useRemoteSetting<T extends object>(canManage: boolean, config: RemoteSettingConfig) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const fetchState = useCallback(
    async (preserveError = false) => {
      if (!canManage) return;
      setLoading(true);
      if (!preserveError) {
        setError(null);
      }
      try {
        const res = await apiFetch(config.endpoint, { cache: 'no-store' });
        if (res.status === 404) {
          setUnavailableReason(config.unavailable404Message);
          setData(null);
          return;
        }
        if (res.status === 503) {
          setUnavailableReason(config.unavailable503Message);
          setData(null);
          return;
        }
        if (res.status === 403) {
          setError('Нет доступа к этой настройке');
          return;
        }
        if (!res.ok) {
          setError(await extractApiError(res, `${config.loadErrorFallback} (${res.status})`));
          return;
        }
        const json: T = await res.json();
        setData(json);
        setUnavailableReason(null);
      } catch {
        setUnavailableReason(config.loadErrorFallback);
      } finally {
        setLoading(false);
      }
    },
    [
      canManage,
      config.endpoint,
      config.loadErrorFallback,
      config.unavailable404Message,
      config.unavailable503Message,
    ]
  );

  const savePatch = async (patch: Partial<T>, key: string, successMessage: string) => {
    if (!data || savingKey || loading) return;
    setSavingKey(key);
    setError(null);
    setSuccess(null);

    let failed = false;
    try {
      const res = await apiFetch(config.endpoint, {
        method: 'PUT',
        body: JSON.stringify(patch),
      });

      if (res.status === 404) {
        failed = true;
        setUnavailableReason(config.unavailable404Message);
        setError(config.unavailable404Message);
      } else if (res.status === 503) {
        failed = true;
        setUnavailableReason(config.unavailable503Message);
        setError(config.unavailable503Message);
      } else if (res.status === 403) {
        failed = true;
        setError('Нет доступа для изменения этой настройки');
      } else if (!res.ok) {
        failed = true;
        setError(await extractApiError(res, `${config.saveErrorFallback} (${res.status})`));
      } else {
        const saved: T = await res.json();
        setData(saved);
        setUnavailableReason(null);
        setSuccess(successMessage);
        setTimeout(() => setSuccess(null), 3500);
      }
    } catch {
      failed = true;
      setError(config.saveErrorFallback);
    } finally {
      setSavingKey(null);
    }

    if (failed) {
      await fetchState(true);
    }
  };

  return {
    data,
    loading,
    savingKey,
    unavailableReason,
    error,
    success,
    fetchState,
    savePatch,
  };
}

function SettingAlertBanner({
  state,
}: {
  state: {
    unavailableReason: string | null;
    error: string | null;
    success: string | null;
  };
}) {
  if (!state.unavailableReason && !state.error && !state.success) {
    return null;
  }

  return (
    <div>
      {state.unavailableReason && (
        <div
          style={{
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
          <span>{state.unavailableReason}</span>
        </div>
      )}
      {state.error && state.error !== state.unavailableReason && (
        <div
          style={{
            marginTop: state.unavailableReason ? 6 : 0,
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
          <span>{state.error}</span>
        </div>
      )}
      {state.success && !state.error && !state.unavailableReason && (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 8,
            background: 'rgba(34, 197, 94, 0.1)',
            border: '1px solid rgba(34, 197, 94, 0.3)',
            color: 'var(--out)',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
          <span>{state.success}</span>
        </div>
      )}
    </div>
  );
}

function NumericInput({
  value,
  min,
  max,
  onChangeValue,
  style,
}: {
  value: number;
  min: number;
  max: number;
  onChangeValue: (next: number) => void;
  style?: React.CSSProperties;
}) {
  const [text, setText] = useState<string>(String(value));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setText(String(value));
    }
  }, [value]);

  return (
    <input
      type="text"
      inputMode="numeric"
      style={{
        width: '100%',
        padding: '9px 12px',
        borderRadius: 10,
        border: '1px solid var(--border)',
        background: 'var(--card)',
        color: 'var(--dark)',
        fontSize: 13,
        fontVariantNumeric: 'tabular-nums',
        ...style,
      }}
      value={text}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={(e) => {
        const raw = e.target.value;
        if (!/^\d*$/.test(raw)) return;
        setText(raw);
        if (raw !== '') {
          onChangeValue(Number(raw));
        }
      }}
      onBlur={() => {
        focusedRef.current = false;
        if (text.trim() === '') {
          setText(String(value));
          return;
        }
        const parsed = Number(text);
        const clamped = Math.min(max, Math.max(min, Number.isFinite(parsed) ? parsed : value));
        setText(String(clamped));
        onChangeValue(clamped);
      }}
    />
  );
}

export default function SettingsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('manager', 'admin');

  const [settings, setSettings] = useState<TelephonySettings>(DEFAULT_SETTINGS);
  const [departmentOptions, setDepartmentOptions] = useState<Array<{ sector: number; label: string }>>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState<boolean>(true);
  const [departmentsError, setDepartmentsError] = useState<string | null>(null);
  const [holidays, setHolidays] = useState<string[]>([]);
  const [newHolidayDate, setNewHolidayDate] = useState<string>('');

  const [loading, setLoading] = useState<boolean>(true);
  const [manualRefreshing, setManualRefreshing] = useState<boolean>(false);
  const [savingSettings, setSavingSettings] = useState<boolean>(false);
  const [settingsSuccess, setSettingsSuccess] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [loadingHolidays, setLoadingHolidays] = useState<boolean>(true);
  const [addingHoliday, setAddingHoliday] = useState<boolean>(false);
  const [deletingHoliday, setDeletingHoliday] = useState<string | null>(null);
  const [holidaysError, setHolidaysError] = useState<string | null>(null);
  const [holidaysSuccess, setHolidaysSuccess] = useState<string | null>(null);

  const [blacklistNumbers, setBlacklistNumbers] = useState<string[]>([]);
  const [blacklistInput, setBlacklistInput] = useState<string>('');
  const [loadingBlacklist, setLoadingBlacklist] = useState<boolean>(true);
  const [addingBlacklist, setAddingBlacklist] = useState<boolean>(false);
  const [unblockingNumber, setUnblockingNumber] = useState<string | null>(null);
  const [blacklistError, setBlacklistError] = useState<string | null>(null);
  const [blacklistSuccess, setBlacklistSuccess] = useState<string | null>(null);

  const voiceBotSetting = useRemoteSetting<VoiceBotSettingsResponse>(canManage, {
    endpoint: '/api/settings/voice-bot',
    unavailable503Message: 'Настройка недоступна: нет связи с Asterisk (503)',
    unavailable404Message: 'Настройка недоступна: маршрут отсутствует (на ВМ ещё старая сборка)',
    loadErrorFallback: 'Настройка режима Аси временно недоступна',
    saveErrorFallback: 'Не удалось сохранить режим Аси',
  });

  const callOutputsSetting = useRemoteSetting<CallOutputsSettingsResponse>(canManage, {
    endpoint: '/api/settings/call-outputs',
    unavailable503Message: 'Настройка недоступна: сервис временно не отвечает (503)',
    unavailable404Message: 'Настройка недоступна: маршрут отсутствует (на ВМ ещё старая сборка)',
    loadErrorFallback: 'Настройка выжимок и Битрикс24 временно недоступна',
    saveErrorFallback: 'Не удалось сохранить настройки выжимок и отправки в Битрикс24',
  });

  // Загрузка списка отделов для резервного сектора
  const fetchDepartments = useCallback(async () => {
    if (!canManage) return;
    setDepartmentsLoading(true);
    setDepartmentsError(null);
    try {
      const res = await apiFetch('/api/departments', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(await extractApiError(res, `Ошибка загрузки списка отделов (${res.status})`));
      }
      const data: DepartmentsResponse = await res.json();
      const options = (data.items || [])
        .filter((item) => item.directory_present === true && item.settings?.sector !== undefined && item.settings?.sector !== null)
        .map((item) => ({
          sector: item.settings!.sector,
          label: `Сектор ${item.settings!.sector} — ${item.name}`,
        }))
        .sort((a, b) => a.sector - b.sector);
      setDepartmentOptions(options);
    } catch (err: any) {
      setDepartmentsError(err?.message || 'Ошибка загрузки списка отделов');
      setDepartmentOptions([]);
    } finally {
      setDepartmentsLoading(false);
    }
  }, [canManage]);

  const sectorSelectOptions = useMemo(() => {
    const exists = departmentOptions.some((opt) => opt.sector === settings.default_sector);
    if (exists || !settings.default_sector) {
      return departmentOptions;
    }
    return [
      { sector: settings.default_sector, label: `Сектор ${settings.default_sector}` },
      ...departmentOptions,
    ];
  }, [departmentOptions, settings.default_sector]);

  // Загрузка настроек телефонии
  const fetchSettings = useCallback(async () => {
    if (!canManage) return;
    setLoading(true);
    setSettingsError(null);
    try {
      const res = await apiFetch('/api/settings/telephony', { cache: 'no-store' });
      if (res.status === 403) {
        setSettingsError('Нет доступа к настройкам АТС');
        return;
      }
      if (!res.ok) {
        throw new Error(`Статус ${res.status}`);
      }
      const data: TelephonySettings = await res.json();
      setSettings(data);
    } catch {
      // При недоступности бэкенда держим стандартные настройки
      setSettings(DEFAULT_SETTINGS);
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  // Загрузка праздничных дат
  const fetchHolidays = useCallback(async () => {
    if (!canManage) return;
    setLoadingHolidays(true);
    setHolidaysError(null);
    try {
      const res = await apiFetch('/api/settings/holidays', { cache: 'no-store' });
      if (res.status === 403) {
        setHolidaysError('Нет доступа к календарю праздников');
        return;
      }
      if (!res.ok) {
        throw new Error(`Статус ${res.status}`);
      }
      const data = await res.json();
      setHolidays(Array.isArray(data.dates) ? data.dates : []);
    } catch {
      setHolidays(['2026-12-31', '2027-01-01']);
    } finally {
      setLoadingHolidays(false);
    }
  }, [canManage]);

  // Загрузка заблокированных номеров
  const fetchBlacklist = useCallback(async () => {
    if (!canManage) return;
    setLoadingBlacklist(true);
    setBlacklistError(null);
    try {
      const res = await apiFetch('/api/settings/blacklist', { cache: 'no-store' });
      if (res.status === 403) {
        setBlacklistError('Нет доступа к списку заблокированных номеров');
        return;
      }
      if (res.status === 503) {
        setBlacklistError('Не удалось связаться с АТС');
        return;
      }
      if (!res.ok) {
        setBlacklistError(await extractApiError(res, `Ошибка загрузки чёрного списка (${res.status})`));
        return;
      }
      const data: BlacklistListResponse = await res.json();
      setBlacklistNumbers(Array.isArray(data.numbers) ? data.numbers : []);
    } catch {
      setBlacklistError('Не удалось связаться с АТС');
    } finally {
      setLoadingBlacklist(false);
    }
  }, [canManage]);

  useEffect(() => {
    if (!canManage) return;
    fetchSettings();
    fetchDepartments();
    fetchHolidays();
    fetchBlacklist();
    voiceBotSetting.fetchState();
    callOutputsSetting.fetchState();
  }, [
    canManage,
    fetchSettings,
    fetchDepartments,
    fetchHolidays,
    fetchBlacklist,
    voiceBotSetting.fetchState,
    callOutputsSetting.fetchState,
  ]);

  // Переключение дня недели
  const toggleDay = (day: DayOfWeek) => {
    setSettings((prev) => {
      const exists = prev.work_days.includes(day);
      const updated = exists
        ? prev.work_days.filter((d) => d !== day)
        : [...prev.work_days, day];
      return { ...prev, work_days: updated };
    });
  };

  // Сохранение настроек телефонии (PUT)
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsError(null);
    setSettingsSuccess(null);

    try {
      const res = await apiFetch('/api/settings/telephony', {
        method: 'PUT',
        body: JSON.stringify(settings),
      });

      if (res.status === 403) {
        throw new Error('Нет доступа для изменения настроек АТС');
      }

      if (!res.ok) {
        throw new Error(await extractApiError(res, `Ошибка сервера (${res.status})`));
      }

      const savedData: TelephonySettings = await res.json();
      setSettings(savedData);
      setSettingsSuccess('Параметры АТС успешно сохранены на сервере Asterisk');
      setTimeout(() => setSettingsSuccess(null), 4000);
    } catch (err: any) {
      setSettingsError(err.message || 'Не удалось сохранить настройки');
    } finally {
      setSavingSettings(false);
    }
  };

  // Добавление праздничной даты (PUT 204)
  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate) return;

    if (holidays.includes(newHolidayDate)) {
      setHolidaysError('Эта дата уже добавлена в список праздников');
      return;
    }

    setAddingHoliday(true);
    setHolidaysError(null);
    setHolidaysSuccess(null);

    try {
      const res = await apiFetch(`/api/settings/holidays/${newHolidayDate}`, {
        method: 'PUT',
      });

      if (res.status === 403) {
        setHolidaysError('Нет доступа для изменения праздничных дат');
        return;
      }

      if (res.status === 204 || res.ok) {
        setHolidaysSuccess(`Праздничная дата ${newHolidayDate} добавлена`);
        setNewHolidayDate('');
        fetchHolidays();
        setTimeout(() => setHolidaysSuccess(null), 4000);
      } else {
        setHolidaysError(await extractApiError(res, `Ошибка добавления даты (${res.status})`));
      }
    } catch {
      // Fallback для оффлайн/демо режима
      setHolidays((prev) => [...prev, newHolidayDate].sort());
      setNewHolidayDate('');
      setHolidaysSuccess('Дата добавлена (демо-режим)');
      setTimeout(() => setHolidaysSuccess(null), 4000);
    } finally {
      setAddingHoliday(false);
    }
  };

  // Удаление праздничной даты (DELETE 204)
  const handleDeleteHoliday = async (date: string) => {
    if (!confirm(`Удалить праздничную дату ${date}?`)) return;

    setDeletingHoliday(date);
    setHolidaysError(null);

    try {
      const res = await apiFetch(`/api/settings/holidays/${date}`, {
        method: 'DELETE',
      });

      if (res.status === 403) {
        setHolidaysError('Нет доступа для удаления праздничных дат');
        return;
      }

      if (res.status === 204 || res.ok) {
        fetchHolidays();
      } else {
        setHolidaysError(await extractApiError(res, `Ошибка удаления (${res.status})`));
      }
    } catch {
      setHolidays((prev) => prev.filter((d) => d !== date));
    } finally {
      setDeletingHoliday(null);
    }
  };

  // Блокировка номера (POST 200)
  const handleBlockNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = blacklistInput.trim();
    if (!trimmed) {
      setBlacklistError('Укажите полный телефонный номер');
      return;
    }

    setAddingBlacklist(true);
    setBlacklistError(null);
    setBlacklistSuccess(null);

    try {
      const res = await apiFetch('/api/settings/blacklist', {
        method: 'POST',
        body: JSON.stringify({ number: trimmed }),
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
        setBlacklistError('Нет доступа для блокировки номеров');
        return;
      }
      if (!res.ok) {
        setBlacklistError(await extractApiError(res, `Ошибка блокировки (${res.status})`));
        return;
      }

      const data: BlacklistAddResponse = await res.json();
      setBlacklistInput('');
      setBlacklistSuccess(`Номер ${data.number} заблокирован`);
      await fetchBlacklist();
      setTimeout(() => setBlacklistSuccess(null), 4000);
    } catch {
      setBlacklistError('Не удалось связаться с АТС');
    } finally {
      setAddingBlacklist(false);
    }
  };

  // Разблокировка номера (DELETE 204)
  const handleUnblockNumber = async (numberKey: string) => {
    setUnblockingNumber(numberKey);
    setBlacklistError(null);
    setBlacklistSuccess(null);

    try {
      const res = await apiFetch(`/api/settings/blacklist/${encodeURIComponent(numberKey)}`, {
        method: 'DELETE',
      });

      if (res.status === 503) {
        setBlacklistError('Не удалось связаться с АТС');
        return;
      }
      if (res.status === 403) {
        setBlacklistError('Нет доступа для разблокировки номеров');
        return;
      }
      if (res.status === 204 || res.ok) {
        setBlacklistSuccess(`Номер ${numberKey} разблокирован`);
        await fetchBlacklist();
        setTimeout(() => setBlacklistSuccess(null), 4000);
      } else {
        setBlacklistError(await extractApiError(res, `Ошибка разблокировки (${res.status})`));
      }
    } catch {
      setBlacklistError('Не удалось связаться с АТС');
    } finally {
      setUnblockingNumber(null);
    }
  };

  const formatHolidayDate = (dateStr: string) => {
    try {
      const [y, m, d] = dateStr.split('-');
      const date = new Date(Number(y), Number(m) - 1, Number(d));
      return date.toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  if (!canManage) {
    return (
      <div className="card" style={{ padding: 32, textAlign: 'center' }}>
        <Lock size={32} style={{ color: 'var(--miss)', margin: '0 auto 12px' }} />
        <h2 style={{ fontSize: 16, fontWeight: 600, color: 'var(--dark)', marginBottom: 6 }}>
          Доступ запрещён
        </h2>
        <p style={{ fontSize: 13, color: 'var(--muted)' }}>
          Управление настройками АТС и календарём праздников доступно только ролям <b>manager</b> и <b>admin</b>.
        </p>
      </div>
    );
  }

  const handleRefreshAll = async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([
        fetchSettings(),
        fetchDepartments(),
        fetchHolidays(),
        fetchBlacklist(),
        voiceBotSetting.fetchState(),
        callOutputsSetting.fetchState(),
      ]);
    } finally {
      setTimeout(() => setManualRefreshing(false), 450);
    }
  };

  return (
    <div>
      {/* Подтабы и кнопка обновления */}
      <div className="subtabs" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="subtab active">
          <Phone size={18} /> Параметры АТС и праздники
        </div>
        <button
          type="button"
          onClick={handleRefreshAll}
          className="btn"
          title="Обновить настройки с сервера"
          style={{ marginBottom: 8 }}
          disabled={
            loading ||
            departmentsLoading ||
            loadingHolidays ||
            loadingBlacklist ||
            voiceBotSetting.loading ||
            callOutputsSetting.loading ||
            manualRefreshing ||
            savingSettings
          }
        >
          <RefreshCw
            size={14}
            className={
              loading ||
              departmentsLoading ||
              loadingHolidays ||
              loadingBlacklist ||
              voiceBotSetting.loading ||
              callOutputsSetting.loading ||
              manualRefreshing
                ? 'animate-spin'
                : ''
            }
          />
          {manualRefreshing ? 'Обновление...' : 'Обновить'}
        </button>
      </div>

      {/* Управление режимом Аси и настройками выжимок / Битрикс24 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20, marginBottom: 24 }}>
        {/* Карточка: Режим Аси */}
        <div className="card" style={{ margin: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Bot size={18} style={{ color: 'var(--primary)' }} />
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>Режим Аси</h3>
              </div>

              {voiceBotSetting.loading ? (
                <span className="badge badge-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <RefreshCw size={12} className="animate-spin" /> Загрузка...
                </span>
              ) : voiceBotSetting.unavailableReason ? (
                <span className="badge badge-danger">Недоступно</span>
              ) : null}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {VOICE_BOT_MODES.map((modeOpt) => {
                const isSelected = voiceBotSetting.data?.mode === modeOpt.value;
                const isSavingThis = voiceBotSetting.savingKey === modeOpt.value;
                const isDisabled =
                  voiceBotSetting.loading ||
                  !!voiceBotSetting.unavailableReason ||
                  !voiceBotSetting.data ||
                  !!voiceBotSetting.savingKey;
                return (
                  <button
                    key={modeOpt.value}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      if (!isSelected) {
                        voiceBotSetting.savePatch(
                          { mode: modeOpt.value },
                          modeOpt.value,
                          `Режим Аси: ${modeOpt.label}`
                        );
                      }
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: isSelected ? '1px solid var(--primary)' : '1px solid var(--border)',
                      background: isSelected ? 'rgba(59, 130, 246, 0.08)' : 'var(--card)',
                      cursor: isDisabled ? 'not-allowed' : isSelected ? 'default' : 'pointer',
                      opacity: isDisabled && !isSelected && !isSavingThis ? 0.65 : 1,
                      transition: 'border-color .15s ease, background .15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <b style={{ fontSize: 13, color: 'var(--dark)' }}>{modeOpt.label}</b>
                      {isSavingThis ? (
                        <RefreshCw size={13} className="animate-spin" style={{ color: 'var(--primary)' }} />
                      ) : isSelected ? (
                        <span className="badge badge-success" style={{ fontSize: 11 }}>Выбран</span>
                      ) : null}
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4, margin: 0 }}>
                      {modeOpt.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 10, lineHeight: 1.4 }}>
              Режим применяется к новым звонкам. Запись и расшифровка управляются отдельно от Аси.
            </p>
          </div>

          <SettingAlertBanner state={voiceBotSetting} />
        </div>

        {/* Карточка: Выжимки и отправка в Битрикс24 */}
        <div className="card" style={{ margin: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Send size={18} style={{ color: 'var(--primary)' }} />
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>Выжимки и отправка в Битрикс24</h3>
              </div>

              {callOutputsSetting.loading ? (
                <span className="badge badge-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <RefreshCw size={12} className="animate-spin" /> Загрузка...
                </span>
              ) : callOutputsSetting.unavailableReason ? (
                <span className="badge badge-danger">Недоступно</span>
              ) : null}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* 1. Формировать выжимки */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div>
                  <b style={{ fontSize: 13, color: 'var(--dark)', display: 'block' }}>Формировать выжимки</b>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Управляет созданием выжимок в карточках звонков.
                  </span>
                </div>
                <button
                  type="button"
                  className={`btn ${callOutputsSetting.data?.summary_enabled ? 'btn-primary' : ''}`}
                  disabled={
                    callOutputsSetting.loading ||
                    !!callOutputsSetting.unavailableReason ||
                    !callOutputsSetting.data ||
                    !!callOutputsSetting.savingKey
                  }
                  onClick={() => {
                    if (!callOutputsSetting.data) return;
                    const next = !callOutputsSetting.data.summary_enabled;
                    callOutputsSetting.savePatch(
                      { summary_enabled: next },
                      'summary_enabled',
                      next ? 'Формирование выжимок включено' : 'Формирование выжимок выключено'
                    );
                  }}
                  style={{ minWidth: 112, justifyContent: 'center', padding: '6px 12px', fontSize: 12, flexShrink: 0 }}
                >
                  {callOutputsSetting.savingKey === 'summary_enabled' ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : callOutputsSetting.data?.summary_enabled ? (
                    'Включено'
                  ) : (
                    'Выключено'
                  )}
                </button>
              </div>

              {/* 2. Отправлять в Битрикс24 */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div>
                  <b style={{ fontSize: 13, color: 'var(--dark)', display: 'block' }}>Отправлять в Битрикс24</b>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Управляет доставкой. При паузе выжимки продолжают появляться в карточках.
                  </span>
                </div>
                <button
                  type="button"
                  className={`btn ${callOutputsSetting.data?.bitrix_enabled ? 'btn-primary' : ''}`}
                  disabled={
                    callOutputsSetting.loading ||
                    !!callOutputsSetting.unavailableReason ||
                    !callOutputsSetting.data ||
                    !!callOutputsSetting.savingKey
                  }
                  onClick={() => {
                    if (!callOutputsSetting.data) return;
                    const next = !callOutputsSetting.data.bitrix_enabled;
                    callOutputsSetting.savePatch(
                      { bitrix_enabled: next },
                      'bitrix_enabled',
                      next ? 'Отправка в Битрикс24 включена' : 'Отправка в Битрикс24 выключена'
                    );
                  }}
                  style={{ minWidth: 112, justifyContent: 'center', padding: '6px 12px', fontSize: 12, flexShrink: 0 }}
                >
                  {callOutputsSetting.savingKey === 'bitrix_enabled' ? (
                    <RefreshCw size={13} className="animate-spin" />
                  ) : callOutputsSetting.data?.bitrix_enabled ? (
                    'Включено'
                  ) : (
                    'Выключено'
                  )}
                </button>
              </div>

              {/* 3. Что отправлять */}
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
                  <b style={{ fontSize: 13, color: 'var(--dark)' }}>Что отправлять</b>
                  <div className="chips">
                    {BITRIX_CONTENT_OPTIONS.map((opt) => {
                      const active = callOutputsSetting.data?.bitrix_content === opt.value;
                      const isDisabled =
                        callOutputsSetting.loading ||
                        !!callOutputsSetting.unavailableReason ||
                        !callOutputsSetting.data ||
                        !!callOutputsSetting.savingKey;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          className={`chip ${active ? 'active' : ''}`}
                          disabled={isDisabled}
                          onClick={() => {
                            if (!active) {
                              callOutputsSetting.savePatch(
                                { bitrix_content: opt.value },
                                `bitrix_content:${opt.value}`,
                                `Формат отправки: ${opt.label}`
                              );
                            }
                          }}
                          style={{
                            cursor: isDisabled ? 'not-allowed' : active ? 'default' : 'pointer',
                            border: active ? 'none' : undefined,
                          }}
                        >
                          {callOutputsSetting.savingKey === `bitrix_content:${opt.value}` ? (
                            <RefreshCw size={12} className="animate-spin" />
                          ) : null}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.4, margin: 0 }}>
                  Полный диалог отправляется после готовности расшифровки. Уже созданные задачи доставки сохраняют свой формат.
                </p>
              </div>
            </div>
          </div>

          <SettingAlertBanner state={callOutputsSetting} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: 24 }}>
        {/* ЛЕВАЯ КОЛОНКА: Настройки АТС */}
        <div>
          <form onSubmit={handleSaveSettings}>
            {/* Карточка 1: Рабочее время */}
            <div className="card" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <Clock size={18} style={{ color: 'var(--primary)' }} />
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>
                  Рабочие дни и часы приёма звонков
                </h3>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 8 }}>
                  Рабочие дни недели:
                </label>
                <div className="chips">
                  {DAYS.map((d) => {
                    const active = settings.work_days.includes(d.key);
                    return (
                      <div
                        key={d.key}
                        className={`chip ${active ? 'active' : ''}`}
                        onClick={() => toggleDay(d.key)}
                        title={d.full}
                      >
                        {d.label}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Время начала работы:
                  </label>
                  <CustomTimePicker
                    value={settings.opens_at}
                    onChange={(val) => setSettings({ ...settings, opens_at: val })}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Время окончания работы:
                  </label>
                  <CustomTimePicker
                    value={settings.closes_at}
                    onChange={(val) => setSettings({ ...settings, closes_at: val })}
                  />
                </div>
              </div>
            </div>

            {/* Карточка 2: Логика голосового меню и дозвона */}
            <div className="card" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <Sliders size={18} style={{ color: 'var(--primary)' }} />
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>
                  Сценарий голосового меню и дозвона
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Попытки выбора клавиши (1–5):
                  </label>
                  <NumericInput
                    min={1}
                    max={5}
                    value={settings.menu_attempts}
                    onChangeValue={(num) => setSettings({ ...settings, menu_attempts: num })}
                  />
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>Обычно 3 попытки ввода</span>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Ожидание нажатия цифры (сек):
                  </label>
                  <NumericInput
                    min={1}
                    max={30}
                    value={settings.menu_timeout_seconds}
                    onChangeValue={(num) => setSettings({ ...settings, menu_timeout_seconds: num })}
                  />
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>По умолчанию 6 секунд</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Резервный отдел по умолчанию:
                  </label>
                  <CustomSelect
                    value={settings.default_sector}
                    onChange={(val) => setSettings({ ...settings, default_sector: Number(val) })}
                    options={sectorSelectOptions.map((s) => ({
                      value: s.sector,
                      label: s.label,
                    }))}
                  />
                  {departmentsError ? (
                    <span style={{ fontSize: 11, color: 'var(--miss)', display: 'block', marginTop: 4 }}>
                      {departmentsError}
                    </span>
                  ) : (
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                      Куда направить при ошибках ввода
                    </span>
                  )}
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Время вызова сотрудника:
                  </label>
                  <NumericInput
                    min={5}
                    max={120}
                    value={settings.ring_time_seconds}
                    onChangeValue={(num) => setSettings({ ...settings, ring_time_seconds: num })}
                  />
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>Сколько звонить сотруднику (по умолч. 20 с)</span>
                </div>
              </div>
            </div>

            {/* Карточка 3: Очередь и автоответчик */}
            <div className="card" style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
                <Voicemail size={18} style={{ color: 'var(--primary)' }} />
                <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>
                  Параметры очереди и голосовой почты
                </h3>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Макс. длина сообщения (сек):
                  </label>
                  <NumericInput
                    min={10}
                    max={600}
                    value={settings.voicemail_max_seconds}
                    onChangeValue={(num) => setSettings({ ...settings, voicemail_max_seconds: num })}
                  />
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>По умолчанию 120 секунд</span>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                    Порог тишины для отбоя (сек):
                  </label>
                  <NumericInput
                    min={1}
                    max={30}
                    value={settings.voicemail_silence_seconds}
                    onChangeValue={(num) => setSettings({ ...settings, voicemail_silence_seconds: num })}
                  />
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>Завершение записи при молчании</span>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                  Общий лимит ожидания в очереди:
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="queue_mode"
                      checked={settings.queue_wait_seconds === null}
                      onChange={() => setSettings({ ...settings, queue_wait_seconds: null })}
                    />
                    Без таймаута (клиент ожидает без ограничения)
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="queue_mode"
                      checked={settings.queue_wait_seconds !== null}
                      onChange={() => setSettings({ ...settings, queue_wait_seconds: 120 })}
                    />
                    Ограничить в секундах
                  </label>
                </div>

                {settings.queue_wait_seconds !== null && (
                  <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <NumericInput
                      min={10}
                      max={600}
                      value={settings.queue_wait_seconds}
                      onChangeValue={(num) => setSettings({ ...settings, queue_wait_seconds: num })}
                      style={{ width: '200px' }}
                    />
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>секунд до автоответчика</span>
                  </div>
                )}
              </div>
            </div>

            {/* Сообщения об успехе/ошибке */}
            {settingsSuccess && (
              <div style={{ padding: '12px 16px', borderRadius: 8, background: 'rgba(34,197,94,0.1)', color: 'var(--out)', border: '1px solid rgba(34,197,94,0.3)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckCircle2 size={18} />
                <span>{settingsSuccess}</span>
              </div>
            )}
            {settingsError && (
              <div style={{ padding: '12px 16px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', color: 'var(--miss)', border: '1px solid rgba(239,68,68,0.3)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={18} />
                <span>{settingsError}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '12px', fontSize: 14, fontWeight: 500, justifyContent: 'center' }}
              disabled={savingSettings}
            >
              <Save size={16} />
              {savingSettings ? 'Сохранение настроек в Asterisk...' : 'Сохранить параметры АТС'}
            </button>
          </form>
        </div>

        {/* ПРАВАЯ КОЛОНКА: Праздники и нерабочие даты */}
        <div>
          <div className="card" style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Calendar size={18} style={{ color: 'var(--primary)' }} />
              <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>
                Праздничные и нерабочие даты
              </h3>
            </div>

            <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4, marginBottom: 16 }}>
              В эти даты телефонная станция весь день работает по сценарию нерабочего времени (входящие переводятся на запись сообщения).
            </p>

            {/* Форма добавления даты */}
            <form onSubmit={handleAddHoliday} style={{ marginBottom: 20 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                Добавить праздничную дату:
              </label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <CustomDatePicker
                    value={newHolidayDate}
                    onChange={setNewHolidayDate}
                    markedDates={holidays}
                    placeholder="Выберите праздничную дату"
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: '8px 14px', flexShrink: 0 }}
                  disabled={addingHoliday || !newHolidayDate}
                >
                  <Plus size={14} /> Добавить
                </button>
              </div>
            </form>

            {/* Сообщения праздников */}
            {holidaysSuccess && (
              <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(34,197,94,0.1)', color: 'var(--out)', fontSize: 12, marginBottom: 14 }}>
                {holidaysSuccess}
              </div>
            )}
            {holidaysError && (
              <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', color: 'var(--miss)', fontSize: 12, marginBottom: 14 }}>
                {holidaysError}
              </div>
            )}

            {/* Список праздничных дат */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--dark)' }}>
                  Настроенные праздники ({holidays.length}):
                </span>
                {loadingHolidays && <RefreshCw size={12} className="animate-spin" style={{ color: 'var(--muted)' }} />}
              </div>

              {holidays.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--muted)', fontSize: 13 }}>
                  Праздничные даты не настроены
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {holidays.map((date) => (
                    <div
                      key={date}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--card)',
                      }}
                    >
                      <div>
                        <b style={{ fontSize: 13, color: 'var(--dark)', display: 'block' }}>
                          {formatHolidayDate(date)}
                        </b>
                        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{date}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteHoliday(date)}
                        className="btn"
                        style={{ padding: 6, border: 'none', color: 'var(--miss)' }}
                        title="Удалить праздник"
                        disabled={deletingHoliday === date}
                      >
                        {deletingHoliday === date ? (
                          <RefreshCw size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Заблокированные номера */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <Ban size={18} style={{ color: 'var(--miss)' }} />
              <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--dark)' }}>
                Заблокированные номера
              </h3>
            </div>

            <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.4, marginBottom: 16 }}>
              Блокировка применяется к новым входящим звонкам сразу после сохранения.
            </p>

            <form onSubmit={handleBlockNumber} style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--muted)', marginBottom: 6 }}>
                Номер телефона для блокировки:
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  placeholder="+375 (29) 123-45-67"
                  value={blacklistInput}
                  onChange={(e) => setBlacklistInput(e.target.value)}
                  disabled={addingBlacklist}
                  style={{
                    flex: 1,
                    padding: '9px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border)',
                    background: 'var(--card)',
                    color: 'var(--dark)',
                    fontSize: 13,
                  }}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ padding: '8px 14px', flexShrink: 0 }}
                  disabled={addingBlacklist || !blacklistInput.trim()}
                >
                  {addingBlacklist ? <RefreshCw size={14} className="animate-spin" /> : <Ban size={14} />}
                  {' '}Заблокировать
                </button>
              </div>
            </form>

            {blacklistSuccess && (
              <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(34,197,94,0.1)', color: 'var(--out)', fontSize: 12, marginBottom: 14 }}>
                {blacklistSuccess}
              </div>
            )}
            {blacklistError && (
              <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.1)', color: 'var(--miss)', fontSize: 12, marginBottom: 14 }}>
                {blacklistError}
              </div>
            )}

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--dark)' }}>
                  Заблокированные ({blacklistNumbers.length}):
                </span>
                {loadingBlacklist && <RefreshCw size={12} className="animate-spin" style={{ color: 'var(--muted)' }} />}
              </div>

              {blacklistNumbers.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--muted)', fontSize: 13 }}>
                  Заблокированных номеров нет
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {blacklistNumbers.map((num) => (
                    <div
                      key={num}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: 'var(--card)',
                      }}
                    >
                      <b style={{ fontSize: 13, color: 'var(--dark)', fontVariantNumeric: 'tabular-nums' }}>
                        {num}
                      </b>
                      <button
                        type="button"
                        onClick={() => handleUnblockNumber(num)}
                        className="btn"
                        style={{ padding: '5px 10px', fontSize: 12, color: 'var(--miss)' }}
                        disabled={unblockingNumber === num}
                      >
                        {unblockingNumber === num ? (
                          <RefreshCw size={13} className="animate-spin" />
                        ) : (
                          'Разблокировать'
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
