'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import { useFloatingPopover } from '@/lib/use-floating-popover';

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
  const { open, setOpen, pos, rootRef, triggerRef, popoverRef } = useFloatingPopover({
    minPopoverWidth: 280,
    maxPopoverWidth: 380,
    estimatedHeight: 180,
  });

  const selectedOption = options.find((opt) => opt.value === value);

  const menuElement =
    open && !disabled && pos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            className="custom-select-menu custom-select-portal"
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              minWidth: pos.minWidth,
              maxHeight: Math.min(260, pos.maxHeight),
            }}
          >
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
                      <span
                        className={`badge badge-${opt.badgeVariant || 'neutral'}`}
                        style={{ fontSize: 11 }}
                      >
                        {opt.badge}
                      </span>
                    )}
                  </span>
                  {isSelected && <Check size={15} className="custom-select-check" />}
                </button>
              );
            })}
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
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((prev) => !prev)}
      >
        <span className="custom-select-value">
          <span>{selectedOption ? selectedOption.label : placeholder}</span>
          {selectedOption?.badge && (
            <span
              className={`badge badge-${selectedOption.badgeVariant || 'neutral'}`}
              style={{ fontSize: 11 }}
            >
              {selectedOption.badge}
            </span>
          )}
        </span>
        <ChevronDown
          size={16}
          className={`custom-select-chevron ${open ? 'rotated' : ''}`}
        />
      </button>

      {menuElement}
    </div>
  );
}
