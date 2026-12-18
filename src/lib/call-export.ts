'use client';

import { apiFetch, extractApiError } from '@/lib/api-client';

export type CallExportFormat = 'txt' | 'json';

export type CallExportFilters = {
  tab?: string;
  outcome?: string;
  voicemail?: string;
  sector?: string;
  caller?: string;
  q?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
};

/**
 * Parses attachment filename from Content-Disposition header (supports filename*=UTF-8'' and filename="...").
 */
export function parseContentDispositionFilename(
  headerValue: string | null,
  fallbackName: string
): string {
  if (!headerValue) return fallbackName;

  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;\r\n]+)/i);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ''));
      const base = decoded.split(/[\\/]/).pop();
      if (base) return base;
    } catch {
      // fall through to standard filename=
    }
  }

  const plainMatch = headerValue.match(/filename\s*=\s*("([^"]+)"|([^;\r\n]+))/i);
  const rawName = (plainMatch?.[2] || plainMatch?.[3] || '').trim().replace(/^["']|["']$/g, '');
  const base = rawName.split(/[\\/]/).pop();
  return base || fallbackName;
}

async function downloadExportFile(endpoint: string, fallbackFilename: string): Promise<void> {
  const res = await apiFetch(endpoint, { cache: 'no-store' });

  if (!res.ok) {
    if (res.status === 404) {
      throw new Error(
        await extractApiError(res, 'Звонок или данные для выгрузки не найдены (404)')
      );
    }
    if (res.status === 422) {
      throw new Error(
        await extractApiError(res, 'Некорректные параметры или список ID для выгрузки (422)')
      );
    }
    if (res.status === 403) {
      throw new Error('Нет доступа к выгрузке звонков');
    }
    throw new Error(await extractApiError(res, `Ошибка выгрузки (${res.status})`));
  }

  const blob = await res.blob();
  const filename = parseContentDispositionFilename(
    res.headers.get('Content-Disposition'),
    fallbackFilename
  );

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function exportSingleCall(callId: number, format: CallExportFormat): Promise<void> {
  const params = new URLSearchParams({ format });
  return downloadExportFile(
    `/api/calls/${callId}/export?${params.toString()}`,
    `call-${callId}.${format}`
  );
}

export function exportCallsBatch({
  format,
  ids,
  filters,
}: {
  format: CallExportFormat;
  ids?: number[];
  filters?: CallExportFilters;
}): Promise<void> {
  const params = new URLSearchParams({ format });

  if (ids && ids.length > 0) {
    if (ids.length > 100) {
      return Promise.reject(
        new Error('За один раз можно выгрузить не более 100 выбранных звонков')
      );
    }
    params.set('ids', ids.join(','));
  } else if (filters) {
    if (filters.tab && filters.tab !== 'all') params.set('tab', filters.tab);
    if (filters.outcome) params.set('outcome', filters.outcome);
    if (filters.voicemail && filters.voicemail !== 'all') {
      params.set('voicemail', filters.voicemail);
    }
    if (filters.sector) params.set('sector', filters.sector);
    if (filters.caller) params.set('caller', filters.caller);
    if (filters.q) params.set('q', filters.q);
    if (filters.dateFrom) params.set('date_from', filters.dateFrom);
    if (filters.dateTo) params.set('date_to', filters.dateTo);
    if (filters.limit !== undefined) params.set('limit', String(filters.limit));
  }

  return downloadExportFile(
    `/api/calls/export?${params.toString()}`,
    `calls-export.${format}`
  );
}
