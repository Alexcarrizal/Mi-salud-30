import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Footprints,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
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
import { ACTIVE_BREAK_TIPS, PROGRESSIVE_ACTIVITY_PLAN } from '../data/initialClinicalData';
import { getTodayKey, playSoftAlertTone } from '../lib/healthUtils';
import { ConfirmDialog } from '../components/ConfirmDialog';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export const ActivityModule: React.FC = () => {
  const { profile, activityLogs, addActivityLog, deleteActivityLog, saveProfile } = useHealth();

  const tz = profile?.timezone || 'America/Mexico_City';
  const todayKey = getTodayKey(tz);
  const currentWeek = profile?.activityPlanWeek || 1;
  const activePlan =
    PROGRESSIVE_ACTIVITY_PLAN.find((p) => p.week === currentWeek) || PROGRESSIVE_ACTIVITY_PLAN[0];

  // Live walking timer
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [timerSavedNotice, setTimerSavedNotice] = useState(false);
  const intervalRef = useRef<number | null>(null);

  // Manual form
  const [date, setDate] = useState(todayKey);
  const [type, setType] = useState('Caminata');
  const [minutes, setMinutes] = useState(String(activePlan.minutes));
  const [distanceKm, setDistanceKm] = useState('');
  const [notes, setNotes] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!timerRunning) return;
    intervalRef.current = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        if (next === activePlan.minutes * 60) {
          playSoftAlertTone();
        }
        return next;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [timerRunning, activePlan.minutes]);

  const formatChrono = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleSaveTimer = async () => {
    const mins = Math.max(1, Math.round(elapsedSec / 60));
    setTimerRunning(false);
    await addActivityLog({
      date: todayKey,
      type: 'Caminata guiada',
      minutes: mins,
      notes: `Plan Semana ${currentWeek} (registrado con temporizador)`,
    });
    setElapsedSec(0);
    setTimerSavedNotice(true);
    setTimeout(() => setTimerSavedNotice(false), 3000);
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const mins = parseInt(minutes, 10);
    if (!Number.isFinite(mins) || mins <= 0) return;
    await addActivityLog({
      date,
      type: type.trim() || 'Caminata',
      minutes: mins,
      distanceKm: distanceKm ? parseFloat(distanceKm) : undefined,
      notes: notes.trim() || undefined,
    });
    setDistanceKm('');
    setNotes('');
  };

  const toggleRestDay = async (day: string) => {
    if (!profile) return;
    const current = profile.activityRestDays || [];
    const next = current.includes(day) ? current.filter((d) => d !== day) : [...current, day];
    await saveProfile({ activityRestDays: next });
  };

  // Last 14 days bar chart
  const chartData = useMemo(() => {
    const out: { label: string; date: string; minutos: number }[] = [];
    const now = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dk = d.toISOString().slice(0, 10);
      const mins = activityLogs.filter((l) => l.date === dk).reduce((a, b) => a + b.minutes, 0);
      out.push({ label: dk.slice(5), date: dk, minutos: mins });
    }
    return out;
  }, [activityLogs]);

  // Last 28 days calendar grid
  const calendarDays = useMemo(() => {
    const out: { date: string; dayNum: number; active: boolean; minutes: number }[] = [];
    const now = new Date();
    for (let i = 27; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dk = d.toISOString().slice(0, 10);
      const mins = activityLogs.filter((l) => l.date === dk).reduce((a, b) => a + b.minutes, 0);
      out.push({ date: dk, dayNum: d.getDate(), active: mins > 0, minutes: mins });
    }
    return out;
  }, [activityLogs]);

  const weekMinutes = useMemo(
    () => chartData.slice(-7).reduce((a, b) => a + b.minutos, 0),
    [chartData]
  );
  const weekActiveDays = useMemo(
    () => chartData.slice(-7).filter((d) => d.minutos > 0).length,
    [chartData]
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Actividad física progresiva
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Plan diseñado para principiantes · Caminatas graduales de 15 a 30 minutos y pausas activas
        </p>
      </div>

      {/* Progressive 4-Week Plan Selector */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {PROGRESSIVE_ACTIVITY_PLAN.map((plan) => {
          const isCurrent = plan.week === currentWeek;
          return (
            <button
              key={plan.week}
              type="button"
              onClick={() => {
                saveProfile({ activityPlanWeek: plan.week });
                setMinutes(String(plan.minutes));
              }}
              className={`rounded-2xl p-4 text-left border transition-colors ${
                isCurrent
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {plan.title}
                </span>
                {isCurrent && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
              </div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white mt-1.5">{plan.activity}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {plan.minutes} min · {plan.daysPerWeek} días por semana
              </p>
            </button>
          );
        })}
      </div>

      {/* Timer + Manual Entry */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Live Walking Timer */}
        <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Footprints className="w-5 h-5 text-emerald-600" />
                Temporizador de caminata
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Meta de hoy ({activePlan.title}): {activePlan.minutes} minutos a paso cómodo
              </p>
            </div>
            <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
              {weekActiveDays}/{activePlan.daysPerWeek} días esta semana
            </span>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 p-6 text-center">
            <p className="text-5xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatChrono(elapsedSec)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 tabular-nums">
              {elapsedSec >= activePlan.minutes * 60
                ? '¡Meta de caminata de hoy completada!'
                : `Objetivo: ${activePlan.minutes}:00 min`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              {timerRunning ? 'Pausar' : elapsedSec > 0 ? 'Continuar' : 'Iniciar caminata'}
            </button>
            {elapsedSec > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleSaveTimer}
                  className="min-h-[46px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setElapsedSec(0);
                  }}
                  aria-label="Reiniciar temporizador"
                  className="min-h-[46px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </>
            )}
          </div>

          {timerSavedNotice && (
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
              Caminata registrada en tu historial de actividad.
            </p>
          )}
        </div>

        {/* Manual Log Form */}
        <form
          onSubmit={handleManualSubmit}
          className="lg:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-emerald-600" />
            Registro manual de actividad
          </h3>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Fecha
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Tipo de actividad
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="Caminata">Caminata</option>
                <option value="Estiramiento / Movilidad">Estiramiento / Movilidad</option>
                <option value="Bicicleta suave">Bicicleta suave</option>
                <option value="Pausas activas">Pausas activas</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Duración (minutos)
              <input
                type="number"
                min="1"
                max="300"
                required
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Distancia opcional (km)
              <input
                type="number"
                step="0.1"
                min="0"
                value={distanceKm}
                onChange={(e) => setDistanceKm(e.target.value)}
                placeholder="Ej. 1.5"
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
          </div>

          <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
            ¿Cómo te sentiste? (opcional)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Paso cómodo, sin fatiga excesiva"
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </label>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Registrar actividad
          </button>
        </form>
      </div>

      {/* Progress Chart + Calendar & Rest Days */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">Minutos activos (14 días)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Total últimos 7 días: {weekMinutes} minutos
              </p>
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={activePlan.minutes} stroke="#059669" strokeDasharray="4 4" />
                <Bar dataKey="minutos" name="Minutos" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Calendario (últimos 28 días)</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Los cuadros verdes indican días con movimiento registrado</p>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarDays.map((d) => (
              <div
                key={d.date}
                title={`${d.date}: ${d.minutes} min`}
                className={`aspect-square rounded-lg flex flex-col items-center justify-center text-xs tabular-nums border ${
                  d.active
                    ? 'bg-emerald-600 text-white border-emerald-600 font-semibold'
                    : 'bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/70 dark:border-slate-700'
                }`}
              >
                {d.dayNum}
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Días de descanso programados
            </p>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const isRest = (profile?.activityRestDays || []).includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleRestDay(day)}
                    className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium border transition-colors ${
                      isRest
                        ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Active Work Break Tips + Recent Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-600" />
            Pausas activas durante tu jornada laboral
          </h3>
          <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-300">
            {ACTIVE_BREAK_TIPS.map((tip, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-emerald-600 font-bold">·</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">Sesiones recientes</h3>
          {activityLogs.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Aún no hay sesiones registradas. Puedes comenzar hoy con 15 minutos a paso tranquilo.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {[...activityLogs]
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 12)
                .map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {log.type} · <span className="tabular-nums">{log.minutes} min</span>
                        {log.distanceKm ? ` · ${log.distanceKm} km` : ''}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {log.date}
                        {log.notes ? ` · ${log.notes}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDeleteId(log.id)}
                      aria-label="Eliminar actividad"
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Eliminar registro de actividad"
        description="¿Deseas quitar esta sesión del historial?"
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) await deleteActivityLog(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
};
