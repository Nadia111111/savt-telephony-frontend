'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { PeriodId, PeriodItem, PeriodsResponse } from '@/types/telephony';
import { apiFetch } from '@/lib/api-client';
import { useAutoRefresh } from '@/lib/use-auto-refresh';

export type PeriodOption = {
  id: PeriodId;
  label: string;
  date_from: string;
  date_to: string;
};

const DEFAULT_TIMEZONE = 'Europe/Minsk';

function buildFallbackPeriods(): PeriodsResponse {
  const now = new Date();
  const minskTimestamp = now.getTime() + (now.getTimezoneOffset() + 180) * 60 * 1000;
  const minskNow = new Date(minskTimestamp);
  const toIso = (y: number, mZero: number, d: number) => {
    const dt = new Date(Date.UTC(y, mZero, d, 0, 0, 0) - 3 * 3600 * 1000);
    return dt.toISOString().replace('.000Z', 'Z');
  };

  const year = minskNow.getFullYear();
  const month = minskNow.getMonth();

  const curMonthStart = toIso(year, month, 1);
  const curMonthEnd = toIso(year, month + 1, 1);

  const prevMonthStart = toIso(year, month - 1, 1);
  const prevMonthEnd = curMonthStart;

  const dow = minskNow.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monDate = new Date(minskNow);
  monDate.setDate(minskNow.getDate() + diffToMon);

  const curWeekStart = toIso(monDate.getFullYear(), monDate.getMonth(), monDate.getDate());
  const curWeekEnd = toIso(monDate.getFullYear(), monDate.getMonth(), monDate.getDate() + 7);
  const prevWeekStart = toIso(monDate.getFullYear(), monDate.getMonth(), monDate.getDate() - 7);
  const prevWeekEnd = curWeekStart;

  const curYearStart = toIso(year, 0, 1);
  const curYearEnd = toIso(year + 1, 0, 1);

  return {
    timezone: DEFAULT_TIMEZONE,
    items: [
      { id: 'current_month', date_from: curMonthStart, date_to: curMonthEnd },
      { id: 'previous_month', date_from: prevMonthStart, date_to: prevMonthEnd },
      { id: 'current_week', date_from: curWeekStart, date_to: curWeekEnd },
      { id: 'previous_week', date_from: prevWeekStart, date_to: prevWeekEnd },
      { id: 'current_year', date_from: curYearStart, date_to: curYearEnd },
    ],
  };
}

export function formatPeriodLabel(item: PeriodItem, timezone: string): string {
  const start = new Date(item.date_from);
  const endInclusive = new Date(new Date(item.date_to).getTime() - 1);

  if (Number.isNaN(start.getTime())) {
    return item.id;
  }

  const monthFmt = new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone,
    month: 'long',
  });
  const dayMonthFmt = new Intl.DateTimeFormat('ru-RU', {
    timeZone: timezone,
    day: 'numeric',
    month: 'long',
  });
  const yearFmt = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
  });

  switch (item.id) {
    case 'current_month':
      return `Текущий месяц (${monthFmt.format(start)})`;
    case 'previous_month':
      return `Прошлый месяц (${monthFmt.format(start)})`;
    case 'current_week':
      return `Текущая неделя (${dayMonthFmt.format(start)} — ${dayMonthFmt.format(endInclusive)})`;
    case 'previous_week':
      return `Прошлая неделя (${dayMonthFmt.format(start)} — ${dayMonthFmt.format(endInclusive)})`;
    case 'current_year':
      return `Текущий год (${yearFmt.format(start)})`;
    default:
      return `${dayMonthFmt.format(start)} — ${dayMonthFmt.format(endInclusive)}`;
  }
}

export function useStatisticsPeriods() {
  const [periodsData, setPeriodsData] = useState<PeriodsResponse>(() => buildFallbackPeriods());
  const [selectedPeriodId, setSelectedPeriodId] = useState<PeriodId>('current_month');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshPeriods = useCallback(async () => {
    try {
      const res = await apiFetch('/api/statistics/periods', { cache: 'no-store' });
      if (!res.ok) return;
      const data: PeriodsResponse = await res.json();
      if (!mountedRef.current) return;
      if (data && Array.isArray(data.items) && data.items.length > 0) {
        setPeriodsData({
          timezone: data.timezone || DEFAULT_TIMEZONE,
          items: data.items,
        });
      }
    } catch {
      // Оставляем актуальные локальные периоды при временной недоступности API
    }
  }, []);

  useEffect(() => {
    void refreshPeriods();
  }, [refreshPeriods]);

  useAutoRefresh(refreshPeriods, { intervalMs: 5 * 60 * 1000, minFocusGapMs: 1500 });

  const periodOptions = useMemo<PeriodOption[]>(() => {
    const tz = periodsData.timezone || DEFAULT_TIMEZONE;
    return periodsData.items.map((item) => ({
      id: item.id,
      label: formatPeriodLabel(item, tz),
      date_from: item.date_from,
      date_to: item.date_to,
    }));
  }, [periodsData]);

  const selectedPeriod = useMemo<PeriodOption>(() => {
    return (
      periodOptions.find((opt) => opt.id === selectedPeriodId) ||
      periodOptions[0]
    );
  }, [periodOptions, selectedPeriodId]);

  return {
    timezone: periodsData.timezone || DEFAULT_TIMEZONE,
    periodOptions,
    selectedPeriodId,
    setSelectedPeriodId,
    selectedPeriod,
    refreshPeriods,
  };
}
