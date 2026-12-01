'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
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

type MenuPosition = {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxHeight: number;
};

export default function CustomSelect<T extends string | number>({
  value,
  options,
  onChange,
  disabled = false,
  placeholder = 'Выберите вариант',
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;

    const maxMenuWidth = Math.min(380, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 280) - 12));

    if (openUpward) {
      setMenuPos({
        bottom: window.innerHeight - rect.top + 6,
        left,
        minWidth: Math.min(rect.width, maxMenuWidth),
        maxHeight: Math.min(260, Math.max(120, spaceAbove)),
      });
    } else {
      setMenuPos({
        top: rect.bottom + 6,
        left,
        minWidth: Math.min(rect.width, maxMenuWidth),
        maxHeight: Math.min(260, Math.max(120, spaceBelow)),
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;

    updateMenuPosition();

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      const inRoot = rootRef.current?.contains(target);
      const inMenu = menuRef.current?.contains(target);
      if (!inRoot && !inMenu) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    const handleReposition = () => {
      updateMenuPosition();
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updateMenuPosition]);

  const selectedOption = options.find((opt) => opt.value === value);

  const menuElement =
    open && !disabled && menuPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            className="custom-select-menu custom-select-portal"
            role="listbox"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              minWidth: menuPos.minWidth,
              maxHeight: menuPos.maxHeight,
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
