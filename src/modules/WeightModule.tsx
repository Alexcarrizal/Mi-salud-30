import React, { useMemo, useState } from 'react';
import { Scale, Plus, Trash2, HeartHandshake } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHealth } from '../context/HealthContext';
import { calculateBMI, getBMICategory, getTodayKey } from '../lib/healthUtils';
import { ConfirmDialog } from '../components/ConfirmDialog';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export const WeightModule: React.FC = () => {
  const { profile, weightLogs, addWeightLog, deleteWeightLog, saveProfile } = useHealth();

  const [date, setDate] = useState(getTodayKey(profile?.timezone));
  const [weightKg, setWeightKg] = useState(String(profile?.currentWeightKg || 84));
  const [waistCm, setWaistCm] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const sortedLogs = useMemo(
    () => [...weightLogs].sort((a, b) => a.date.localeCompare(b.date)),
    [weightLogs]
  );

  const initialKg = profile?.initialWeightKg || 84;
  const currentKg = profile?.currentWeightKg || sortedLogs[sortedLogs.length - 1]?.weightKg || 84;
  const heightCm = profile?.heightCm || 165;
  const firstGoal = profile?.firstGoalWeightKg || 80;
  const secondGoal = profile?.secondGoalWeightKg || 76;

  const currentBmi = calculateBMI(currentKg, heightCm);
  const kgLost = Number((initialKg - currentKg).toFixed(1));
  const pctLost = initialKg > 0 ? Number(((kgLost / initialKg) * 100).toFixed(1)) : 0;
  const toFirstGoal = Math.max(0, Number((currentKg - firstGoal).toFixed(1)));
  const toSecondGoal = Math.max(0, Number((currentKg - secondGoal).toFixed(1)));

  const weeklyAvg = useMemo(() => {
    const last7 = sortedLogs.slice(-7);
    if (last7.length === 0) return currentKg;
    return Number((last7.reduce((a, b) => a + b.weightKg, 0) / last7.length).toFixed(1));
  }, [sortedLogs, currentKg]);

  const lastDelta = useMemo(() => {
    if (sortedLogs.length < 2) return 0;
    const prev = sortedLogs[sortedLogs.length - 2].weightKg;
    const curr = sortedLogs[sortedLogs.length - 1].weightKg;
    return Number((curr - prev).toFixed(1));
  }, [sortedLogs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(weightKg);
    if (!Number.isFinite(w) || w < 30 || w > 300) return;
    setSaving(true);
    try {
      await addWeightLog({
        date,
        weightKg: Number(w.toFixed(1)),
        heightCm,
        waistCm: waistCm ? parseFloat(waistCm) : undefined,
        notes: notes.trim() || undefined,
      });
      setWaistCm('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Peso y medidas
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Seguimiento gradual y sostenible · Sin presiones ni cambios extremos
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-500 dark:text-slate-400">Día fijo de pesaje:</label>
          <select
            value={profile?.weighInDay || 'Lunes'}
            onChange={(e) => saveProfile({ weighInDay: e.target.value })}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
          >
            {WEEKDAYS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Empathetic message if slight upward fluctuation */}
      {lastDelta > 0 && (
        <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 p-4 flex items-start gap-3">
          <HeartHandshake className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-sm text-emerald-950 dark:text-emerald-100 leading-relaxed">
            Las pequeñas variaciones de peso entre registros (+{lastDelta} kg) son completamente normales por hidratación, sodio o descanso. Lo más valioso es mantener tus hábitos con calma semana a semana.
          </p>
        </div>
      )}

      {/* Key Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Peso actual · Estatura {heightCm} cm</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{currentKg} kg</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            IMC {currentBmi} · {getBMICategory(currentBmi)}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Cambio acumulado</p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {kgLost >= 0 ? `-${kgLost}` : `+${Math.abs(kgLost)}`} kg
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {pctLost >= 0 ? `${pctLost}% menos` : `${Math.abs(pctLost)}% arriba`} vs inicial ({initialKg} kg)
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Primera meta ({firstGoal} kg)</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {toFirstGoal === 0 ? '¡Alcanzada!' : `-${toFirstGoal} kg`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Segunda meta ({secondGoal} kg): {toSecondGoal === 0 ? 'Lograda' : `faltan ${toSecondGoal} kg`}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Promedio reciente</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{weeklyAvg} kg</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {sortedLogs.length} {sortedLogs.length === 1 ? 'registro guardado' : 'registros guardados'}
          </p>
        </div>
      </div>

      {/* Chart + Add Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">Tendencia de peso</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Línea punteada verde: primera meta ({firstGoal} kg) · Azul: segunda meta ({secondGoal} kg)
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sortedLogs} margin={{ top: 10, right: 14, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={['dataMin - 4', 'dataMax + 2']} tick={{ fontSize: 11 }} />
                <Tooltip />
                <ReferenceLine y={firstGoal} stroke="#059669" strokeDasharray="4 4" />
                <ReferenceLine y={secondGoal} stroke="#0284c7" strokeDasharray="4 4" />
                <Line
                  type="monotone"
                  dataKey="weightKg"
                  name="Peso (kg)"
                  stroke="#059669"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Scale className="w-5 h-5 text-emerald-600" />
            Registrar peso y medidas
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
              Peso (kg)
              <input
                type="number"
                step="0.1"
                min="30"
                max="300"
                required
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
          </div>

          <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
            Cintura opcional (cm)
            <input
              type="number"
              step="0.5"
              min="40"
              max="200"
              value={waistCm}
              onChange={(e) => setWaistCm(e.target.value)}
              placeholder="Ej. 98"
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
            />
          </label>

          <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
            Notas (opcional)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Pesaje en ayunas por la mañana"
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Guardando...' : 'Guardar registro'}
          </button>
        </form>
      </div>

      {/* History Table */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Historial de pesajes</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Fecha</th>
                <th className="px-5 py-3 font-medium">Peso</th>
                <th className="px-5 py-3 font-medium">IMC</th>
                <th className="px-5 py-3 font-medium">Cintura</th>
                <th className="px-5 py-3 font-medium">Notas</th>
                <th className="px-5 py-3 font-medium text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
              {[...sortedLogs].reverse().map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-3 text-slate-900 dark:text-white font-medium">{log.date}</td>
                  <td className="px-5 py-3 text-slate-900 dark:text-white font-semibold">{log.weightKg} kg</td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">{log.bmi}</td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-300">
                    {log.waistCm ? `${log.waistCm} cm` : '—'}
                  </td>
                  <td className="px-5 py-3 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                    {log.notes || '—'}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setDeleteId(log.id)}
                      aria-label="Eliminar pesaje"
                      className="p-2 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Eliminar registro de peso"
        description="¿Seguro que deseas eliminar este pesaje del historial?"
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) await deleteWeightLog(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
};
