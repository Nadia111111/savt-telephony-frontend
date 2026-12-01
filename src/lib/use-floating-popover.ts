'use client';

import { useState, useRef, useEffect, useCallback } from 'react';

export type FloatingPosition = {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxHeight: number;
};

export function useFloatingPopover(opts?: {
  minPopoverWidth?: number;
  maxPopoverWidth?: number;
  estimatedHeight?: number;
}) {
  const minPopoverWidth = opts?.minPopoverWidth ?? 220;
  const maxPopoverWidth = opts?.maxPopoverWidth ?? 380;
  const estimatedHeight = opts?.estimatedHeight ?? 260;

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<FloatingPosition | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

    const clampedMaxWidth = Math.min(maxPopoverWidth, window.innerWidth - 24);
    const targetWidth = Math.max(rect.width, minPopoverWidth);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - targetWidth - 12));

    if (openUpward) {
      setPos({
        bottom: window.innerHeight - rect.top + 6,
        left,
        minWidth: Math.min(rect.width, clampedMaxWidth),
        maxHeight: Math.max(140, spaceAbove),
      });
    } else {
      setPos({
        top: rect.bottom + 6,
        left,
        minWidth: Math.min(rect.width, clampedMaxWidth),
        maxHeight: Math.max(140, spaceBelow),
      });
    }
  }, [estimatedHeight, maxPopoverWidth, minPopoverWidth]);

  useEffect(() => {
    if (!open) return;

    updatePosition();

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!rootRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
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
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  return {
    open,
    setOpen,
    pos,
    rootRef,
    triggerRef,
    popoverRef,
  };
}
