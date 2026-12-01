'use client';

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Clock, ChevronDown } from 'lucide-react';
import { useFloatingPopover } from '@/lib/use-floating-popover';

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const QUICK_TIMES = ['08:00', '09:00', '17:00', '18:00'];

interface CustomTimePickerProps {
  value: string;
  onChange: (hhmm: string) => void;
  disabled?: boolean;
}

export default function CustomTimePicker({
  value,
  onChange,
  disabled = false,
}: CustomTimePickerProps) {
  const { open, setOpen, pos, rootRef, triggerRef, popoverRef } = useFloatingPopover({
    minPopoverWidth: 244,
    maxPopoverWidth: 260,
    estimatedHeight: 280,
  });

  const hoursListRef = useRef<HTMLDivElement | null>(null);
  const minutesListRef = useRef<HTMLDivElement | null>(null);

  const [selectedHour, selectedMinute] = /^\d{2}:\d{2}$/.test(value)
    ? value.split(':')
    : ['08', '00'];

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const hActive = hoursListRef.current?.querySelector('.time-cell.selected') as HTMLElement | null;
      const mActive = minutesListRef.current?.querySelector('.time-cell.selected') as HTMLElement | null;
      hActive?.scrollIntoView({ block: 'center' });
      mActive?.scrollIntoView({ block: 'center' });
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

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
              width: 244,
            }}
          >
            <div className="time-columns-head">
              <span>Часы</span>
              <span>Минуты</span>
            </div>

            <div className="time-columns">
              <div ref={hoursListRef} className="time-col">
                {HOURS.map((h) => {
                  const isSelected = h === selectedHour;
                  return (
                    <button
                      key={h}
                      type="button"
                      className={`time-cell ${isSelected ? 'selected' : ''}`}
                      onClick={() => onChange(`${h}:${selectedMinute}`)}
                    >
                      {h}
                    </button>
                  );
                })}
              </div>

              <div ref={minutesListRef} className="time-col">
                {MINUTES.map((m) => {
                  const isSelected = m === selectedMinute;
                  return (
                    <button
                      key={m}
                      type="button"
                      className={`time-cell ${isSelected ? 'selected' : ''}`}
                      onClick={() => {
                        onChange(`${selectedHour}:${m}`);
                        setOpen(false);
                      }}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="time-presets">
              {QUICK_TIMES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`time-preset-btn ${value === preset ? 'selected' : ''}`}
                  onClick={() => {
                    onChange(preset);
                    setOpen(false);
                  }}
                >
                  {preset}
                </button>
              ))}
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
        <span className="custom-select-value" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 500 }}>
          <Clock size={15} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <span>{value || '00:00'}</span>
        </span>
        <ChevronDown size={16} className={`custom-select-chevron ${open ? 'rotated' : ''}`} />
      </button>

      {popoverElement}
    </div>
  );
}
