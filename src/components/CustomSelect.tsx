'use client';

import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

export type CustomSelectOption<T extends string | number> = {
  value: T;
  label: string;
  badge?: string;
  badgeVariant?: 'neutral' | 'warning' | 'success';
  disabled?: boolean;
};

interface CustomSelectProps<T extends string | number> {
  value: T;
  options: CustomSelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  placeholder?: string;
}

export default function CustomSelect<T extends string | number>({
  value,
  options,
  onChange,
  disabled = false,
  placeholder = 'Выберите вариант',
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectedOption = options.find((opt) => opt.value === value);

  return (
    <div ref={rootRef} className="custom-select-wrap">
      <button
        type="button"
        className={`custom-select-trigger ${open ? 'open' : ''}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <span className="custom-select-value">
          <span>{selectedOption ? selectedOption.label : placeholder}</span>
          {selectedOption?.badge && (
            <span className={`badge badge-${selectedOption.badgeVariant || 'neutral'}`} style={{ fontSize: 11 }}>
              {selectedOption.badge}
            </span>
          )}
        </span>
        <ChevronDown
          size={16}
          className={`custom-select-chevron ${open ? 'rotated' : ''}`}
        />
      </button>

      {open && !disabled && (
        <div className="custom-select-menu" role="listbox">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                disabled={opt.disabled}
                className={`custom-select-option ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="custom-select-option-main">
                  <span>{opt.label}</span>
                  {opt.badge && (
                    <span className={`badge badge-${opt.badgeVariant || 'neutral'}`} style={{ fontSize: 11 }}>
                      {opt.badge}
                    </span>
                  )}
                </span>
                {isSelected && <Check size={15} className="custom-select-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
