import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  Calendar,
  Check,
  Clock,
  Droplets,
  Moon,
  Plus,
  Trash2,
  Volume2,
  Smartphone,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ReferenceLine,
} from 'recharts';
import { useHealth } from '../context/HealthContext';
import { getCurrentHHMM, getTodayKey, playSoftAlertTone } from '../lib/healthUtils';
import { authedFetch, urlBase64ToUint8Array } from '../lib/apiClient';
import { HydrationSlot } from '../types/health';

const DRINK_TYPES = [
  { label: 'Agua natural', factor: 1.0, note: 'Hidratación pura y óptima' },
  { label: 'Agua mineral sin azúcar', factor: 1.0, note: 'Buena opción ocasional' },
  { label: 'Té o infusión sin azúcar', factor: 0.95, note: 'Aporta hidratación suave' },
  { label: 'Café negro sin azúcar', factor: 0.8, note: 'Preferir antes de las 3:00 p. m.' },
  { label: 'Leche descremada', factor: 0.9, note: 'Aporta líquido y proteína' },
  { label: 'Jugo o refresco', factor: 0.7, note: 'Conviene limitarlo por azúcar' },
];

export const HydrationModule: React.FC = () => {
  const {
    profile,
    hydrationLogs,
    sleepLogs,
    addHydrationLog,
    deleteHydrationLog,
    addSleepLog,
    saveProfile,
  } = useHealth();

  const tz = profile?.timezone || 'America/Mexico_City';
  const todayKey = getTodayKey(tz);

  const [selectedDrink, setSelectedDrink] = useState(DRINK_TYPES[0]);
  const [customMl, setCustomMl] = useState('');
  const [chartRange, setChartRange] = useState<7 | 30>(7);

  // Push / Alarm state
  const [pushStatus, setPushStatus] = useState<string>('');
  const [pushBusy, setPushBusy] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [inAppReminder, setInAppReminder] = useState<string | null>(null);

  // Sleep & Nocturia log state
  const [bedTime, setBedTime] = useState(profile?.sleepTime || '23:00');
  const [wakeTime, setWakeTime] = useState(profile?.wakeTime || '07:00');
  const [nocturiaCount, setNocturiaCount] = useState(String(profile?.nocturiaCount ?? 1));
  const [sleepQuality, setSleepQuality] = useState('4');
  const [sleepSaved, setSleepSaved] = useState(false);

  const goalMl = profile?.hydrationGoalMl || 1850;
  const todayLogs = useMemo(
    () =>
      hydrationLogs
        .filter((l) => l.dateKey === todayKey)
        .sort((a, b) => b.time.localeCompare(a.time)),
    [hydrationLogs, todayKey]
  );

  const todayWaterMl = useMemo(
    () => todayLogs.filter((l) => l.drinkType === 'Agua natural').reduce((a, b) => a + b.amountMl, 0),
    [todayLogs]
  );
  const todayEffectiveMl = useMemo(
    () => todayLogs.reduce((a, b) => a + b.effectiveMl, 0),
    [todayLogs]
  );
  const todayOtherMl = useMemo(
    () => todayLogs.filter((l) => l.drinkType !== 'Agua natural').reduce((a, b) => a + b.amountMl, 0),
    [todayLogs]
  );

  const pct = Math.min(100, Math.round((todayEffectiveMl / Math.max(1, goalMl)) * 100));
  const remainingMl = Math.max(0, goalMl - todayEffectiveMl);

  const chartData = useMemo(() => {
    const days: { date: string; label: string; efectivo: number; agua: number }[] = [];
    const now = new Date();
    for (let i = chartRange - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dk = d.toISOString().slice(0, 10);
      const logs = hydrationLogs.filter((l) => l.dateKey === dk);
      days.push({
        date: dk,
        label: dk.slice(5),
        efectivo: Math.round(logs.reduce((a, b) => a + b.effectiveMl, 0)),
        agua: Math.round(logs.filter((l) => l.drinkType === 'Agua natural').reduce((a, b) => a + b.amountMl, 0)),
      });
    }
    return days;
  }, [hydrationLogs, chartRange]);

  const weeklyAvg = useMemo(() => {
    const last7 = chartData.slice(-7);
    if (last7.length === 0) return 0;
    return Math.round(last7.reduce((a, b) => a + b.efectivo, 0) / last7.length);
  }, [chartData]);

  const handleQuickAdd = async (amountMl: number) => {
    if (amountMl <= 0) return;
    await addHydrationLog({
      dateKey: todayKey,
      time: getCurrentHHMM(tz),
      amountMl,
      drinkType: selectedDrink.label,
      hydrationFactor: selectedDrink.factor,
      effectiveMl: Math.round(amountMl * selectedDrink.factor),
    });
    setInAppReminder(null);
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(customMl, 10);
    if (!Number.isFinite(val) || val <= 0 || val > 2500) return;
    await handleQuickAdd(val);
    setCustomMl('');
  };

  const handleToggleSlot = async (slot: HydrationSlot) => {
    if (!profile) return;
    const next = profile.hydrationSchedule.map((s) =>
      s.id === slot.id ? { ...s, enabled: !s.enabled } : s
    );
    await saveProfile({ hydrationSchedule: next });
  };

  const handleUpdateSlot = async (slotId: string, patch: Partial<HydrationSlot>) => {
    if (!profile) return;
    const next = profile.hydrationSchedule.map((s) => (s.id === slotId ? { ...s, ...patch } : s));
    await saveProfile({ hydrationSchedule: next });
  };

  const handleEnableWebPush = async () => {
    if (!profile) return;
    setPushBusy(true);
    setPushStatus('');
    try {
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        setPushStatus(
          'Tu navegador actual no soporta notificaciones Push en segundo plano. Puedes usar el archivo de calendario (.ics) o instalar la app en tu teléfono.'
        );
        setPushBusy(false);
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        setPushStatus('Permiso de notificaciones no concedido. Actívalo en los ajustes del navegador o descarga los recordatorios .ics.');
        setPushBusy(false);
        return;
      }

      const keyResp = await fetch('/api/push/vapid-public-key');
      const { publicKey } = await keyResp.json();
      if (!publicKey) {
        setPushStatus('No se pudo obtener la clave VAPID del servidor.');
        setPushBusy(false);
        return;
      }

      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
        });
      }

      const resp = await authedFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          subscription: sub.toJSON(),
          schedule: profile.hydrationSchedule,
          timezone: profile.timezone,
          nightStartTime: profile.nightProtection.quietStart,
          nightProtectionEnabled: profile.nightProtection.enabled,
          goalReachedToday: todayEffectiveMl >= goalMl,
          hideSensitiveNotifications: profile.hideSensitiveNotifications,
        }),
      });

      if (resp.ok) {
        setPushStatus('Recordatorios Push sincronizados correctamente con tu horario diurno.');
      } else {
        setPushStatus('No se pudo registrar la suscripción en el servidor.');
      }
    } catch {
      setPushStatus('Ocurrió un inconveniente al activar Web Push. Puedes probar las alertas en pantalla o el calendario .ics.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    playSoftAlertTone();
    setInAppReminder('Hora de hidratarte: toma 250 ml de agua natural para cuidar tu bienestar.');
    try {
      const resp = await authedFetch('/api/push/test', { method: 'POST' });
      if (resp.ok) {
        setPushStatus('Notificación de prueba enviada (revisa la barra del sistema o el aviso en pantalla).');
      } else {
        setPushStatus('Mostramos el aviso de prueba en pantalla. Activa Push primero para recibirlo también con la app cerrada.');
      }
    } catch {
      setPushStatus('Aviso de prueba activado en pantalla.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSnooze = async (minutes: 10 | 30) => {
    setInAppReminder(null);
    setPushStatus(`Recordatorio pospuesto ${minutes} minutos.`);
    try {
      await authedFetch('/api/push/snooze', {
        method: 'POST',
        body: JSON.stringify({ minutes }),
      });
    } catch {
      // local fallback timer
      window.setTimeout(() => {
        playSoftAlertTone();
        setInAppReminder('Recordatorio pospuesto: ¿ya pudiste tomar un vaso de agua natural?');
      }, minutes * 60 * 1000);
    }
  };

  const handleDownloadICS = async () => {
    if (!profile) return;
    try {
      const resp = await authedFetch('/api/calendar/hydration.ics', {
        method: 'POST',
        body: JSON.stringify({
          schedule: profile.hydrationSchedule.map((s) => ({
            time: s.time,
            amountMl: s.amountMl,
            enabled: s.enabled,
          })),
          hideSensitive: profile.hideSensitiveNotifications,
        }),
      });
      if (!resp.ok) return;
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mi-salud-360-hidratacion.ics';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setPushStatus('No se pudo descargar el archivo .ics.');
    }
  };

  const handleSaveSleep = async (e: React.FormEvent) => {
    e.preventDefault();
    const noct = Math.max(0, parseInt(nocturiaCount, 10) || 0);
    await addSleepLog({
      dateKey: todayKey,
      bedTime,
      wakeTime,
      nocturiaCount: noct,
      quality: parseInt(sleepQuality, 10) || 4,
    });
    setSleepSaved(true);
    setTimeout(() => setSleepSaved(false), 3000);
  };

  const night = profile?.nightProtection;
  const fillHeight = Math.max(6, Math.round((pct / 100) * 144));
  const fillY = 168 - fillHeight;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Control de hidratación
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Meta gradual diurna ({goalMl} ml) · Protección del descanso nocturno y alarmas inteligentes
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 dark:text-slate-400">Meta diaria:</label>
          <select
            value={goalMl}
            onChange={(e) => saveProfile({ hydrationGoalMl: Number(e.target.value) })}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white tabular-nums"
          >
            <option value={1500}>1,500 ml (transición)</option>
            <option value={1750}>1,750 ml (gradual)</option>
            <option value={1850}>1,850 ml (inicial sugerida)</option>
            <option value={2000}>2,000 ml (objetivo estándar)</option>
            <option value={2250}>2,250 ml</option>
          </select>
        </div>
      </div>

      {/* Interactive In-App Reminder Banner */}
      {inAppReminder && (
        <div className="rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <BellRing className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <p className="text-sm font-medium text-sky-950 dark:text-sky-100">{inAppReminder}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleQuickAdd(250)}
              className="min-h-[40px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
            >
              Ya tomé agua (+250 ml)
            </button>
            <button
              type="button"
              onClick={() => handleSnooze(10)}
              className="min-h-[40px] px-3 rounded-xl border border-sky-300 dark:border-sky-700 text-xs font-medium text-sky-900 dark:text-sky-200"
            >
              10 min
            </button>
            <button
              type="button"
              onClick={() => handleSnooze(30)}
              className="min-h-[40px] px-3 rounded-xl border border-sky-300 dark:border-sky-700 text-xs font-medium text-sky-900 dark:text-sky-200"
            >
              30 min
            </button>
            <button
              type="button"
              onClick={() => setInAppReminder(null)}
              className="min-h-[40px] px-3 rounded-xl text-xs text-slate-500 dark:text-slate-400"
            >
              Omitir
            </button>
          </div>
        </div>
      )}

      {/* Main Bottle + Quick Log Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bottle Visual & Progress */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-6">
          <div className="relative w-32 h-48 shrink-0">
            <svg viewBox="0 0 120 190" className="w-full h-full" aria-label={`Progreso de hidratación ${pct}%`}>
              <defs>
                <clipPath id="bottleClip">
                  <path d="M44 10 H76 V28 C88 35 96 46 96 60 V162 C96 173 87 180 76 180 H44 C33 180 24 173 24 162 V60 C24 46 32 35 44 28 Z" />
                </clipPath>
              </defs>
              {/* Cap */}
              <rect x="42" y="2" width="36" height="10" rx="3" className="fill-sky-600 dark:fill-sky-500" />
              {/* Bottle body bg */}
              <path
                d="M44 12 H76 V28 C88 35 96 46 96 60 V162 C96 173 87 180 76 180 H44 C33 180 24 173 24 162 V60 C24 46 32 35 44 28 Z"
                className="fill-sky-50 dark:fill-slate-800 stroke-sky-300 dark:stroke-sky-800"
                strokeWidth="2.5"
              />
              {/* Animated liquid */}
              <g clipPath="url(#bottleClip)">
                <rect
                  x="20"
                  y={fillY}
                  width="80"
                  height={fillHeight + 20}
                  className="fill-sky-500/85 dark:fill-sky-500/75 transition-all duration-700 ease-out"
                />
                <ellipse
                  cx="60"
                  cy={fillY}
                  rx="42"
                  ry="5"
                  className="fill-sky-300/80 dark:fill-sky-300/60 transition-all duration-700 ease-out"
                />
              </g>
              {/* Percentage text */}
              <text
                x="60"
                y="112"
                textAnchor="middle"
                className="fill-slate-900 dark:fill-white font-bold text-lg"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {pct}%
              </text>
            </svg>
          </div>

          <div className="flex-1 space-y-3 text-center sm:text-left">
            <div>
              <p className="text-xs font-medium text-sky-700 dark:text-sky-400">Hidratación efectiva hoy</p>
              <p className="text-3xl font-bold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {todayEffectiveMl} <span className="text-base font-normal text-slate-500">/ {goalMl} ml</span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                {remainingMl > 0
                  ? `Faltan ${remainingMl} ml para tu meta de hoy`
                  : '¡Meta diaria alcanzada! Excelente constancia.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 tabular-nums">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Agua natural</p>
                <p className="text-sm font-semibold text-sky-700 dark:text-sky-400">{todayWaterMl} ml</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Otras bebidas</p>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">{todayOtherMl} ml</p>
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Promedio últimos 7 días: <strong className="tabular-nums">{weeklyAvg} ml/día</strong>
            </p>
          </div>
        </div>

        {/* Quick Register Controls */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Droplets className="w-5 h-5 text-sky-600" />
              Registrar bebida ahora
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Factor hidratante: {Math.round(selectedDrink.factor * 100)}%
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {DRINK_TYPES.map((d) => (
              <button
                key={d.label}
                type="button"
                onClick={() => setSelectedDrink(d)}
                className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors ${
                  selectedDrink.label === d.label
                    ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-500 text-sky-900 dark:text-sky-100'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <p className="text-xs font-semibold leading-tight">{d.label}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{d.note}</p>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1">
            {[100, 150, 250, 300, 500].map((ml) => (
              <button
                key={ml}
                type="button"
                onClick={() => handleQuickAdd(ml)}
                className="min-h-[48px] rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold tabular-nums transition-colors"
              >
                +{ml} ml
              </button>
            ))}
          </div>

          <form onSubmit={handleCustomSubmit} className="flex gap-2">
            <input
              type="number"
              min="25"
              max="2000"
              value={customMl}
              onChange={(e) => setCustomMl(e.target.value)}
              placeholder="Otra cantidad (ml)"
              className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Sumar
            </button>
          </form>

          {/* Today's log list */}
          {todayLogs.length > 0 && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 max-h-40 overflow-y-auto">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Registros de hoy</p>
              {todayLogs.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800/70 last:border-0"
                >
                  <span className="text-slate-700 dark:text-slate-200 tabular-nums">
                    <strong>{log.time}</strong> · {log.drinkType} · {log.amountMl} ml
                    {log.effectiveMl !== log.amountMl && ` (${log.effectiveMl} ml efectivos)`}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteHydrationLog(log.id)}
                    aria-label="Eliminar registro de bebida"
                    className="p-1.5 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Charts + Schedule */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Daily Hydration Chart */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Evolución de hidratación</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">Mililitros efectivos por día frente a tu meta</p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
              {([7, 30] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`px-3 py-1 rounded-md text-xs font-medium ${
                    chartRange === r ? 'bg-sky-600 text-white' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {r} días
                </button>
              ))}
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={goalMl} stroke="#059669" strokeDasharray="4 4" />
                <Bar dataKey="efectivo" name="Hidratación efectiva (ml)" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Editable Daily Schedule */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-600" />
              Horario diurno de tomas
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Distribución sugerida entre 7:00 a. m. y 7:00 p. m. para llegar a tu meta sin sobrecargar la noche.
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(profile?.hydrationSchedule || []).map((slot) => (
              <div key={slot.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleToggleSlot(slot)}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                      slot.enabled
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {slot.enabled && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <input
                    type="time"
                    value={slot.time}
                    onChange={(e) => handleUpdateSlot(slot.id, { time: e.target.value })}
                    className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-white tabular-nums"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="50"
                    min="50"
                    max="600"
                    value={slot.amountMl}
                    onChange={(e) => handleUpdateSlot(slot.id, { amountMl: Number(e.target.value) || 250 })}
                    className="w-18 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-right text-slate-900 dark:text-white tabular-nums"
                  />
                  <span className="text-xs text-slate-500">ml</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Smart Alarms & Night Protection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Web Push & Calendar Fallback */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Alarmas inteligentes y notificaciones
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                Recibe recordatorios reales mediante Web Push (PWA) y respaldo en tu calendario (.ics). Por privacidad, los avisos en pantalla bloqueada no muestran diagnósticos ni datos clínicos.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pushBusy}
              onClick={handleEnableWebPush}
              className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <BellRing className="w-4 h-4" />
              Activar / sincronizar Push
            </button>
            <button
              type="button"
              disabled={pushBusy}
              onClick={handleTestPush}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Volume2 className="w-4 h-4 text-sky-600" />
              Probar notificación
            </button>
            <button
              type="button"
              onClick={handleDownloadICS}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
            >
              <Calendar className="w-4 h-4 text-emerald-600" />
              Descargar .ics
            </button>
          </div>

          {pushStatus && (
            <p className="text-xs text-sky-800 dark:text-sky-200 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900 rounded-xl p-3">
              {pushStatus}
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowGuides((g) => !g)}
            className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1.5"
          >
            <Smartphone className="w-4 h-4" />
            {showGuides ? 'Ocultar guía por dispositivo' : 'Ver guía de notificaciones en Android, iPhone y Windows'}
          </button>

          {showGuides && (
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <p>
                <strong>Android (Chrome):</strong> Instala Mi Salud 360 desde el menú &quot;Instalar app&quot; y permite notificaciones para recibir alertas incluso con la pantalla apagada.
              </p>
              <p>
                <strong>iPhone / iPad (iOS 16.4+):</strong> Abre en Safari, toca Compartir &rarr; &quot;Agregar a pantalla de inicio&quot;, abre la app instalada y pulsa &quot;Activar Push&quot;.
              </p>
              <p>
                <strong>Windows / Escritorio:</strong> Acepta el permiso de notificaciones en Chrome/Edge o descarga el archivo <code>.ics</code> para importar tus horarios a Google Calendar o Outlook.
              </p>
            </div>
          )}
        </div>

        {/* Night Rest Protection & Nocturia Log */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Moon className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Protección del descanso nocturno
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Concentra la mayor parte de tu agua durante el día y silencia recordatorios antes de dormir. Si tienes sed por la noche, siempre puedes tomar pequeños sorbos.
                </p>
              </div>
            </div>
          </div>

          {night && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
                Hora de dormir
                <input
                  type="time"
                  value={night.sleepTime}
                  onChange={(e) => saveProfile({ sleepTime: e.target.value })}
                  className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-slate-500 dark:text-slate-400">
                Reducir antes (horas)
                <select
                  value={night.reduceBeforeHours}
                  onChange={(e) =>
                    saveProfile({
                      nightProtection: { ...night, reduceBeforeHours: Number(e.target.value) },
                    })
                  }
                  className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option value={2}>2 horas antes</option>
                  <option value={3}>3 horas antes</option>
                  <option value={4}>4 horas antes</option>
                </select>
              </label>
              <div className="flex flex-col justify-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">Horario silencioso</p>
                <p className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {night.quietStart} – {night.quietEnd}
                </p>
              </div>
            </div>
          )}

          {/* Optional Sleep & Nocturia Tracker */}
          <form onSubmit={handleSaveSleep} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Registro opcional de sueño y levantadas nocturnas
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="text-xs text-slate-500 flex flex-col gap-1">
                Acostarse
                <input
                  type="time"
                  value={bedTime}
                  onChange={(e) => setBedTime(e.target.value)}
                  className="min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs text-slate-500 flex flex-col gap-1">
                Despertar
                <input
                  type="time"
                  value={wakeTime}
                  onChange={(e) => setWakeTime(e.target.value)}
                  className="min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs text-slate-500 flex flex-col gap-1">
                Veces al baño
                <input
                  type="number"
                  min="0"
                  max="10"
                  value={nocturiaCount}
                  onChange={(e) => setNocturiaCount(e.target.value)}
                  className="min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white tabular-nums"
                />
              </label>
              <label className="text-xs text-slate-500 flex flex-col gap-1">
                Calidad (1–5)
                <select
                  value={sleepQuality}
                  onChange={(e) => setSleepQuality(e.target.value)}
                  className="min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                >
                  <option value="5">5 · Excelente</option>
                  <option value="4">4 · Buena</option>
                  <option value="3">3 · Regular</option>
                  <option value="2">2 · Interrumpida</option>
                  <option value="1">1 · Mala</option>
                </select>
              </label>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {sleepSaved
                  ? 'Descanso registrado.'
                  : sleepLogs.length > 0
                  ? `Último registro: ${sleepLogs[0].nocturiaCount} vez/veces nocturnas`
                  : 'Ayuda a comparar si adelantar el agua mejora tu sueño.'}
              </span>
              <button
                type="submit"
                className="min-h-[38px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
              >
                Guardar sueño
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
