'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, ChevronDown } from 'lucide-react';
import { useFloatingPopover } from '@/lib/use-floating-popover';

const MONTH_NAMES = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1, day: Number(m[3]) };
}

function toYmd(year: number, monthZero: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthZero, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDate(ymd: string): string {
  const parsed = parseYmd(ymd);
  if (!parsed) return ymd;
  const date = new Date(parsed.year, parsed.month, parsed.day);
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getTodayMinskYmd(): string {
  const now = new Date();
  const minsk = new Date(now.getTime() + (now.getTimezoneOffset() + 180) * 60 * 1000);
  return `${minsk.getFullYear()}-${String(minsk.getMonth() + 1).padStart(2, '0')}-${String(minsk.getDate()).padStart(2, '0')}`;
}

interface CustomDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  markedDates?: string[];
  placeholder?: string;
  disabled?: boolean;
}

export default function CustomDatePicker({
  value,
  onChange,
  markedDates = [],
  placeholder = 'Выберите дату',
  disabled = false,
}: CustomDatePickerProps) {
  const todayYmd = getTodayMinskYmd();
  const initialRef = parseYmd(value) || parseYmd(todayYmd)!;

  const [viewYear, setViewYear] = useState(initialRef.year);
  const [viewMonth, setViewMonth] = useState(initialRef.month);

  const { open, setOpen, pos, rootRef, triggerRef, popoverRef } = useFloatingPopover({
    minPopoverWidth: 296,
    maxPopoverWidth: 312,
    estimatedHeight: 330,
  });

  useEffect(() => {
    const parsed = parseYmd(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
  }, [value]);

  const markedSet = useMemo(() => new Set(markedDates), [markedDates]);

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    const dow = firstDayOfMonth.getUTCDay(); // 0=Sun..6=Sat
    const offset = dow === 0 ? 6 : dow - 1; // Monday start
    const cells: Array<{ ymd: string; day: number; inMonth: boolean }> = [];

    for (let i = 0; i < 42; i++) {
      const d = new Date(Date.UTC(viewYear, viewMonth, 1 - offset + i));
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth();
      const dayNum = d.getUTCDate();
      cells.push({
        ymd: toYmd(y, m, dayNum),
        day: dayNum,
        inMonth: m === viewMonth && y === viewYear,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  };

  const popoverElement =
    open && !disabled && pos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            className="picker-popover"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: 296,
            }}
          >
            <div className="picker-header">
              <button
                type="button"
                className="picker-nav-btn"
                onClick={() => shiftMonth(-1)}
                title="Предыдущий месяц"
              >
                <ChevronLeft size={16} />
              </button>
              <span className="picker-month-title">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                className="picker-nav-btn"
                onClick={() => shiftMonth(1)}
                title="Следующий месяц"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="calendar-weekdays">
              {WEEKDAYS.map((wd) => (
                <span key={wd}>{wd}</span>
              ))}
            </div>

            <div className="calendar-grid">
              {calendarCells.map((cell) => {
                const isSelected = cell.ymd === value;
                const isToday = cell.ymd === todayYmd;
                const isMarked = markedSet.has(cell.ymd);
                return (
                  <button
                    key={cell.ymd}
                    type="button"
                    className={`calendar-day ${!cell.inMonth ? 'muted' : ''} ${
                      isToday ? 'today' : ''
                    } ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      onChange(cell.ymd);
                      setOpen(false);
                    }}
                  >
                    <span>{cell.day}</span>
                    {isMarked && <span className="calendar-dot" title="Уже в праздниках" />}
                  </button>
                );
              })}
            </div>

            <div className="picker-footer">
              <button
                type="button"
                className="picker-text-btn"
                onClick={() => {
                  const parsed = parseYmd(todayYmd)!;
                  setViewYear(parsed.year);
                  setViewMonth(parsed.month);
                  onChange(todayYmd);
                  setOpen(false);
                }}
              >
                Сегодня
              </button>
              {value && (
                <button
                  type="button"
                  className="picker-text-btn muted"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                >
                  Очистить
                </button>
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className="custom-select-wrap">
      <button
        ref={triggerRef}
        type="button"
        className={`custom-select-trigger ${open ? 'open' : ''}`}
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <span className="custom-select-value">
          <Calendar size={15} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <span style={{ color: value ? 'var(--dark)' : 'var(--muted)' }}>
            {value ? formatReadableDate(value) : placeholder}
          </span>
        </span>
        <ChevronDown size={16} className={`custom-select-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {popoverElement}
    </div>
  );
}
