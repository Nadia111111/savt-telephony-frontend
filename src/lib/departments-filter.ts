'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { DepartmentsResponse } from '@/types/telephony';
import { apiFetch } from '@/lib/api-client';
import { useAutoRefresh } from '@/lib/use-auto-refresh';

export type DepartmentFilterOption = {
  label: string;
  value: string;
};

const ALL_DEPARTMENTS_OPTION: DepartmentFilterOption = {
  label: 'Все отделы',
  value: '',
};

/**
 * Loads configured Bitrix24 departments from GET /api/departments for select filters.
 * Keeps options fresh silently in the background.
 */
export function useDepartmentFilterOptions() {
  const [departmentOptions, setDepartmentOptions] = useState<DepartmentFilterOption[]>([
    ALL_DEPARTMENTS_OPTION,
  ]);
  const [departmentsUnavailable, setDepartmentsUnavailable] = useState<boolean>(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshDepartments = useCallback(async () => {
    try {
      const res = await apiFetch('/api/departments', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const departments: DepartmentsResponse = await res.json();
      if (!mountedRef.current) return;

      const options: DepartmentFilterOption[] = [
        ALL_DEPARTMENTS_OPTION,
        ...(departments.items || []).flatMap((item) => {
          if (!item.directory_present || !item.settings) return [];
          return [{ label: item.name, value: String(item.settings.sector) }];
        }),
      ];

      setDepartmentOptions(options);
      setDepartmentsUnavailable(departments.settings_available === false && options.length === 1);
    } catch {
      if (!mountedRef.current) return;
      setDepartmentsUnavailable(true);
    }
  }, []);

  useEffect(() => {
    void refreshDepartments();
  }, [refreshDepartments]);

  useAutoRefresh(refreshDepartments, { intervalMs: 60000, minFocusGapMs: 5000 });

  return { departmentOptions, departmentsUnavailable, refreshDepartments };
}

/**
 * Formats employee label for table/drawer without technical SIP fallback values.
 */
export function getEmployeeLabel(call: {
  employee_name?: string | null;
  employee_number?: string | null;
}): string {
  return call.employee_name || call.employee_number || '—';
}
