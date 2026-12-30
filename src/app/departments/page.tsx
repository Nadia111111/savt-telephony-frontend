'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/components/AuthContext';
import CustomSelect from '@/components/CustomSelect';
import { apiFetch, extractApiError } from '@/lib/api-client';
import { pluralizeRu } from '@/lib/date-utils';
import { useAutoRefresh } from '@/lib/use-auto-refresh';
import {
  DepartmentListItem,
  DepartmentDetail,
  DepartmentSettings,
  DepartmentsResponse,
  SectorOption,
} from '@/types/telephony';
import {
  Users,
  Building,
  Plus,
  Trash2,
  RefreshCw,
  AlertCircle,
  X,
  PhoneCall,
  Save,
  CheckCircle2,
  AlertTriangle,
  Lock,
} from 'lucide-react';

export default function DepartmentsPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole('manager', 'admin');

  const [departments, setDepartments] = useState<DepartmentListItem[]>([]);
  const [sectors, setSectors] = useState<Array<SectorOption | number>>([]);
  const [settingsAvailable, setSettingsAvailable] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [manualRefreshing, setManualRefreshing] = useState<boolean>(false);
  const [backendError, setBackendError] = useState<string | null>(null);

  // Выбранный отдел для боковой карточки
  const [selectedDeptId, setSelectedDeptId] = useState<number | null>(null);
  const [deptDetail, setDeptDetail] = useState<DepartmentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const detailReqSeqRef = useRef<number>(0);

  // Форма настроек
  const [formSector, setFormSector] = useState<number>(1);
  const [formPrimaryNumber, setFormPrimaryNumber] = useState<string>('');
  const [formAdditionalNumbers, setFormAdditionalNumbers] = useState<string[]>([]);
  const [formBusyMode, setFormBusyMode] = useState<'queue' | 'message'>('queue');
  const [formQueueWaitSeconds, setFormQueueWaitSeconds] = useState<number | null>(120);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  const populateForm = useCallback((settings: DepartmentSettings | null, deptId: number) => {
    if (settings) {
      setFormSector(settings.sector);
      setFormPrimaryNumber(settings.primary_number || '');
      setFormAdditionalNumbers(settings.additional_numbers || []);
      setFormBusyMode(settings.busy_mode || 'queue');
      setFormQueueWaitSeconds(settings.queue_wait_seconds);
    } else {
      setFormSector(deptId <= 5 ? deptId : 1);
      setFormPrimaryNumber('');
      setFormAdditionalNumbers([]);
      setFormBusyMode('queue');
      setFormQueueWaitSeconds(120);
    }
  }, []);

  // Загрузка списка отделов
  const fetchDepartments = useCallback(async (opts?: { silent?: boolean }) => {
    if (!canManage) return;
    const silent = opts?.silent ?? false;
    if (!silent) {
      setLoading(true);
      setBackendError(null);
    }
    try {
      const res = await apiFetch('/api/departments', { cache: 'no-store' });
      if (res.status === 403) {
        setBackendError('Нет доступа: раздел доступен только ролям manager и admin');
        setSettingsAvailable(false);
        return;
      }
      if (!res.ok) {
        throw new Error(await extractApiError(res, `Ошибка загрузки отделов (${res.status})`));
      }
      const data: DepartmentsResponse = await res.json();
      setDepartments(data.items || []);
      setSectors(data.sectors || []);
      setSettingsAvailable(data.settings_available ?? true);
      setBackendError(null);
    } catch (err: any) {
      if (!silent) {
        setBackendError(err?.message || 'Не удалось загрузить справочник отделов');
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, [canManage]);

  useEffect(() => {
    if (!canManage) return;
    void fetchDepartments();
  }, [canManage, fetchDepartments]);

  useAutoRefresh(() => fetchDepartments({ silent: true }), {
    enabled: canManage && !saving,
    intervalMs: 15000,
    minFocusGapMs: 2000,
  });

  useEffect(() => {
    if (!selectedDeptId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedDeptId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDeptId]);

  const fetchDepartmentDetail = useCallback(
    async (id: number, opts?: { updateForm?: boolean }) => {
      const seq = ++detailReqSeqRef.current;
      const shouldUpdateForm = opts?.updateForm ?? true;
      try {
        const res = await apiFetch(`/api/departments/${id}`, { cache: 'no-store' });
        if (seq !== detailReqSeqRef.current) return;
        if (res.status === 403) {
          setFormError('Нет доступа к карточке отдела');
          return;
        }
        if (!res.ok) {
          throw new Error(await extractApiError(res, `Ошибка загрузки данных отдела (${res.status})`));
        }
        const data: DepartmentDetail = await res.json();
        if (seq !== detailReqSeqRef.current) return;
        setDeptDetail(data);
        setSettingsAvailable(data.settings_available ?? true);
        if (shouldUpdateForm) {
          populateForm(data.settings, data.id);
        }
      } catch (err: any) {
        if (seq !== detailReqSeqRef.current) return;
        setFormError(err?.message || 'Не удалось загрузить карточку отдела');
      }
    },
    [populateForm]
  );

  // Загрузка детальной карточки отдела
  const openDepartmentCard = async (id: number) => {
    setSelectedDeptId(id);
    setDeptDetail(null);
    setDetailLoading(true);
    setFormError(null);
    setFormSuccess(null);

    try {
      await fetchDepartmentDetail(id, { updateForm: true });
    } finally {
      setDetailLoading(false);
    }
  };

  // Добавление / удаление доп. номеров
  const handleAddNumber = () => {
    if (formAdditionalNumbers.length >= 9) return;
    setFormAdditionalNumbers([...formAdditionalNumbers, '']);
  };

  const handleUpdateAdditionalNumber = (index: number, value: string) => {
    const copy = [...formAdditionalNumbers];
    copy[index] = value;
    setFormAdditionalNumbers(copy);
  };

  const handleRemoveAdditionalNumber = (index: number) => {
    setFormAdditionalNumbers(formAdditionalNumbers.filter((_, i) => i !== index));
  };

  // Сохранение настроек (PUT)
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeptId) return;

    if (!formPrimaryNumber.trim()) {
      setFormError('Основной номер обязателен для заполнения');
      return;
    }

    setSaving(true);
    setFormError(null);
    setFormSuccess(null);

    const body = {
      sector: Number(formSector),
      primary_number: formPrimaryNumber.trim(),
      additional_numbers: formAdditionalNumbers.filter((n) => n.trim().length > 0),
      busy_mode: formBusyMode,
      queue_wait_seconds: formBusyMode === 'queue' ? formQueueWaitSeconds : null,
    };

    try {
      const res = await apiFetch(`/api/departments/${selectedDeptId}/settings`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });

      if (res.status === 403) {
        setFormError('Нет доступа для изменения маршрутов');
        return;
      }
      if (res.status === 409) {
        setFormError(await extractApiError(res, 'Сектор уже привязан к другому отделу'));
        return;
      }
      if (res.status === 422) {
        setFormError(await extractApiError(res, 'Ошибка валидации полей'));
        return;
      }
      if (res.status === 502) {
        setFormError('Битрикс24 недоступен. Проверьте соединение.');
        return;
      }
      if (!res.ok) {
        setFormError(await extractApiError(res, `Ошибка сервера (${res.status})`));
        return;
      }

      setFormSuccess('Настройки маршрутизации успешно сохранены');
      await Promise.all([
        fetchDepartments({ silent: true }),
        fetchDepartmentDetail(selectedDeptId, { updateForm: true }),
      ]);
    } catch (err: any) {
      setFormError(err?.message || 'Не удалось сохранить настройки маршрутизации');
    } finally {
      setSaving(false);
    }
  };

  // Снятие привязки (DELETE)
  const handleDeleteSettings = async () => {
    if (!selectedDeptId) return;
    if (!confirm('Вы уверены, что хотите снять привязку номера и сектора с этого отдела?')) return;

    setSaving(true);
    setFormError(null);
    setFormSuccess(null);

    try {
      const res = await apiFetch(`/api/departments/${selectedDeptId}/settings`, {
        method: 'DELETE',
      });
      if (res.status === 403) {
        setFormError('Нет доступа для снятия привязки');
        return;
      }
      if (res.status === 204 || res.ok) {
        setFormSuccess('Привязка успешно снята');
        populateForm(null, selectedDeptId);
        await Promise.all([
          fetchDepartments({ silent: true }),
          fetchDepartmentDetail(selectedDeptId, { updateForm: false }),
        ]);
      } else {
        setFormError(await extractApiError(res, `Не удалось снять привязку (${res.status})`));
      }
    } catch {
      setFormError('Не удалось связаться с сервером для снятия привязки');
    } finally {
      setSaving(false);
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
          Управление отделами и маршрутами доступно только пользователям с ролью <b>manager</b> или <b>admin</b>.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Заголовок и кнопка обновления */}
      <div className="subtabs" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="subtab active">
          <Building size={18} /> Отделы
        </div>
        <button
          type="button"
          className="btn"
          style={{ marginBottom: 8 }}
          disabled={loading || manualRefreshing}
          onClick={async () => {
            setManualRefreshing(true);
            try {
              await fetchDepartments();
            } finally {
              setTimeout(() => setManualRefreshing(false), 450);
            }
          }}
        >
          <RefreshCw size={14} className={loading || manualRefreshing ? 'animate-spin' : ''} />{' '}
          {manualRefreshing ? 'Обновление...' : 'Обновить'}
        </button>
      </div>

      {backendError && (
        <div className="info-banner" style={{ background: 'rgba(239, 68, 68, 0.08)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <AlertCircle size={22} style={{ stroke: 'var(--miss)', flexShrink: 0 }} />
          <p style={{ color: 'var(--miss)' }}>
            <b>Ошибка загрузки отделов:</b> {backendError}
          </p>
        </div>
      )}

      {/* Список отделов */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: '35%' }}>Отдел (Битрикс24)</th>
              <th style={{ width: '15%' }}>Сотрудников</th>
              <th style={{ width: '25%' }}>Основной номер</th>
              <th style={{ width: '25%' }}>Статус звонков</th>
            </tr>
          </thead>
          <tbody>
            {loading && departments.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '36px 0', color: 'var(--muted)' }}>
                  <RefreshCw className="animate-spin" size={20} style={{ margin: '0 auto 8px' }} />
                  Загрузка отделов...
                </td>
              </tr>
            ) : departments.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ textAlign: 'center', padding: '44px 0', color: 'var(--muted)' }}>
                  Отделы не найдены
                </td>
              </tr>
            ) : (
              departments.map((dept) => {
                const isConfigured = !!dept.settings;
                const primaryNum = dept.settings?.primary_number || (settingsAvailable ? 'Не настроен' : '—');

                return (
                  <tr
                    key={dept.id}
                    className="data-row"
                    onClick={() => openDepartmentCard(dept.id)}
                    title="Нажмите для просмотра сотрудников и настроек"
                  >
                    <td>
                      <div className="cell-icon">
                        <Building size={16} style={{ color: 'var(--primary)' }} />
                        <span style={{ fontWeight: 500, color: 'var(--dark)' }}>{dept.name}</span>
                        {dept.directory_present === false && (
                          <span className="badge badge-warning" style={{ fontSize: 10 }}>
                            Удалён из CRM
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <span className="badge badge-neutral">
                        {dept.employee_count} {pluralizeRu(dept.employee_count, 'человек', 'человека', 'человек')}
                      </span>
                    </td>

                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {isConfigured ? (
                        <b style={{ color: 'var(--dark)' }}>{primaryNum}</b>
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>{primaryNum}</span>
                      )}
                    </td>

                    <td>
                      {dept.call_status === 'in_call' && (
                        <span className="emp-status status-online">
                          {dept.active_calls && dept.active_calls > 1
                            ? `Идёт разговор (${dept.active_calls})`
                            : 'Идёт разговор'}
                        </span>
                      )}
                      {dept.call_status === 'idle' && (
                        <span className="emp-status status-offline">
                          Нет активных звонков
                        </span>
                      )}
                      {dept.call_status === 'unconfigured' && (
                        <span className="emp-status status-break">
                          Маршрут не настроен
                        </span>
                      )}
                      {dept.call_status === 'unknown' && (
                        <span className="badge badge-neutral">
                          Статус недоступен
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Боковая карточка отдела (Drawer) */}
      {selectedDeptId && (
        <div className="drawer-overlay" onClick={() => setSelectedDeptId(null)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <div className="drawer-header">
              <div className="drawer-title">
                <h2>{deptDetail?.name || 'Отдел'}</h2>
                {deptDetail && (
                  <p>
                    {deptDetail.employee_count}{' '}
                    {pluralizeRu(deptDetail.employee_count, 'сотрудник', 'сотрудника', 'сотрудников')}
                  </p>
                )}
              </div>
              <button className="close-btn" onClick={() => setSelectedDeptId(null)} title="Закрыть">
                <X size={18} />
              </button>
            </div>

            {detailLoading && !deptDetail ? (
              <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--muted)' }}>
                <RefreshCw className="animate-spin" size={24} style={{ margin: '0 auto 12px' }} />
                Загрузка карточки отдела...
              </div>
            ) : !deptDetail ? (
              <div className="card" style={{ borderColor: 'var(--miss)', background: 'var(--soft)' }}>
                <p style={{ color: 'var(--miss)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <AlertCircle size={18} /> {formError || 'Не удалось загрузить данные отдела'}
                </p>
              </div>
            ) : (
              <>
                {/* Состав отдела из Битрикс24 */}
                <div className="detail-section">
                  <h3>
                    <Users size={18} /> Сотрудники отдела ({deptDetail.employees?.length || 0})
                  </h3>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
                    {deptDetail.employees && deptDetail.employees.length > 0 ? (
                      deptDetail.employees.map((emp) => (
                        <div
                          key={emp.id}
                          className="card"
                          style={{ padding: '10px 14px', margin: 0, display: 'flex', alignItems: 'center', gap: 12 }}
                        >
                          <div className="mini-avatar" style={{ background: 'var(--primary)', color: '#fff', marginLeft: 0 }}>
                            {emp.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                          </div>
                          <div>
                            <div style={{ fontWeight: 500, fontSize: 13, color: 'var(--dark)' }}>{emp.name}</div>
                            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{emp.position || 'Сотрудник'}</div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div style={{ color: 'var(--muted)', fontSize: 13 }}>В отделе пока нет сотрудников.</div>
                    )}
                  </div>
                </div>

                {/* Настройки маршрутизации звонков */}
                <div className="detail-section" style={{ borderTop: '1px solid var(--border)', paddingTop: 20 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3>
                      <PhoneCall size={18} /> Маршрутизация
                    </h3>
                    {deptDetail.settings ? (
                      <span className="badge badge-success">Подключен</span>
                    ) : (
                      <span className="badge badge-warning">Не настроен</span>
                    )}
                  </div>

                  {formSuccess && (
                    <div className="card" style={{ background: 'rgba(34, 197, 94, 0.12)', borderColor: 'var(--out)', padding: 12 }}>
                      <p style={{ color: 'var(--out)', fontSize: 13, fontWeight: 500, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <CheckCircle2 size={16} /> {formSuccess}
                      </p>
                    </div>
                  )}

                  {formError && (
                    <div className="card" style={{ background: 'rgba(239, 68, 68, 0.1)', borderColor: 'var(--miss)', padding: 12 }}>
                      <p style={{ color: 'var(--miss)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <AlertTriangle size={16} /> {formError}
                      </p>
                    </div>
                  )}

                  <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* Сектор станции */}
                    <div className="field">
                      <label>Сектор станции</label>
                      <CustomSelect
                        value={formSector}
                        disabled={!settingsAvailable || saving}
                        onChange={(val) => setFormSector(Number(val))}
                        options={[1, 2, 3, 4, 5].map((num) => {
                          const bound = sectors.find((s) =>
                            typeof s === 'number' ? s === num : s.sector === num
                          );
                          const isTakenByOther =
                            bound &&
                            typeof bound === 'object' &&
                            bound.bound_department_id &&
                            bound.bound_department_id !== selectedDeptId;
                          const boundDeptName = isTakenByOther && typeof bound === 'object'
                            ? bound.bound_department_name ||
                              departments.find((d) => d.id === bound.bound_department_id)?.name
                            : undefined;
                          return {
                            value: num,
                            label: `Сектор ${num}`,
                            badge: isTakenByOther
                              ? boundDeptName
                                ? `Занят: ${boundDeptName}`
                                : 'Занят'
                              : undefined,
                            badgeVariant: 'warning' as const,
                          };
                        })}
                      />
                    </div>

                    {/* Основной номер */}
                    <div className="field">
                      <label>Основной телефонный номер</label>
                      <input
                        style={{ width: '100%', padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--dark)', fontSize: 13 }}
                        placeholder="+375 (29) 123-45-67"
                        value={formPrimaryNumber}
                        disabled={!settingsAvailable || saving}
                        onChange={(e) => setFormPrimaryNumber(e.target.value)}
                      />
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                        На этот номер станция будет принимать звонки клиентов для данного отдела.
                      </span>
                    </div>

                    {/* Дополнительные номера */}
                    <div className="field">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label>Дополнительные номера (до 9 шт.)</label>
                        {formAdditionalNumbers.length < 9 && settingsAvailable && (
                          <button
                            type="button"
                            onClick={handleAddNumber}
                            className="btn"
                            style={{ padding: '4px 8px', fontSize: 12 }}
                          >
                            <Plus size={12} /> Добавить
                          </button>
                        )}
                      </div>

                      {formAdditionalNumbers.map((num, idx) => (
                        <div key={idx} style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                          <input
                            style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--dark)', fontSize: 13 }}
                            placeholder="+375 (33) 000-00-00"
                            value={num}
                            disabled={!settingsAvailable || saving}
                            onChange={(e) => handleUpdateAdditionalNumber(idx, e.target.value)}
                          />
                          {settingsAvailable && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAdditionalNumber(idx)}
                              className="btn"
                              style={{ padding: 8, border: 'none', color: 'var(--miss)' }}
                              title="Удалить"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Обработка при занятости / таймауте */}
                    <div className="field">
                      <label>При занятости всех операторов или отсутствии ответа</label>
                      <div className="chips">
                        <div
                          className={`chip ${formBusyMode === 'queue' ? 'active' : ''}`}
                          onClick={() => settingsAvailable && setFormBusyMode('queue')}
                        >
                          Оставить в очереди ожидания
                        </div>
                        <div
                          className={`chip ${formBusyMode === 'message' ? 'active' : ''}`}
                          onClick={() => settingsAvailable && setFormBusyMode('message')}
                        >
                          Перевести на автоответчик
                        </div>
                      </div>
                    </div>

                    {/* Время ожидания в очереди */}
                    {formBusyMode === 'queue' && (
                      <div className="field">
                        <label>Таймаут ожидания в очереди (секунды, 1–3600)</label>
                        <input
                          type="number"
                          min={1}
                          max={3600}
                          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--dark)' }}
                          value={formQueueWaitSeconds ?? ''}
                          disabled={!settingsAvailable || saving}
                          onChange={(e) => setFormQueueWaitSeconds(e.target.value ? Number(e.target.value) : null)}
                          placeholder="По умолчанию (120)"
                        />
                      </div>
                    )}

                    {/* Кнопки действий */}
                    {settingsAvailable && (
                      <div style={{ display: 'flex', gap: 12, marginTop: 16 }}>
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={saving}
                          style={{ flex: 1, justifyContent: 'center' }}
                        >
                          <Save size={16} /> {saving ? 'Сохранение...' : 'Сохранить настройки'}
                        </button>

                        {(deptDetail.settings || deptDetail.directory_present === false) && (
                          <button
                            type="button"
                            onClick={handleDeleteSettings}
                            className="btn"
                            disabled={saving}
                            style={{ color: 'var(--miss)', borderColor: 'var(--border)' }}
                            title="Снять привязку к станции"
                          >
                            <Trash2 size={16} /> Снять привязку
                          </button>
                        )}
                      </div>
                    )}
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
