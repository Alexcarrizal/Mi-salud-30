import React, { useMemo, useState } from 'react';
import { Check, Pause, Play, Plus, Target, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHealth } from '../context/HealthContext';
import { getTodayKey } from '../lib/healthUtils';
import { HealthGoal } from '../types/health';
import { ConfirmDialog } from '../components/ConfirmDialog';

export const GoalsHabitsModule: React.FC = () => {
  const {
    profile,
    habits,
    goals,
    toggleHabitDate,
    saveHabit,
    deleteHabit,
    toggleGoal,
    saveGoal,
    deleteGoal,
  } = useHealth();

  const todayKey = getTodayKey(profile?.timezone);
  const [timeframeFilter, setTimeframeFilter] = useState<'todas' | HealthGoal['timeframe']>('todas');

  // New habit form
  const [newHabitTitle, setNewHabitTitle] = useState('');
  const [newHabitCat, setNewHabitCat] = useState('Alimentación');

  // New goal form
  const [newGoalTitle, setNewGoalTitle] = useState('');
  const [newGoalTimeframe, setNewGoalTimeframe] = useState<HealthGoal['timeframe']>('semanal');
  const [newGoalCat, setNewGoalCat] = useState('Bienestar');

  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'habit' | 'goal'; id: string; title: string } | null>(null);

  const activeHabits = useMemo(() => habits.filter((h) => !h.paused), [habits]);
  const completedTodayCount = useMemo(
    () => activeHabits.filter((h) => h.completedDates.includes(todayKey)).length,
    [activeHabits, todayKey]
  );
  const todayHabitPct =
    activeHabits.length > 0 ? Math.round((completedTodayCount / activeHabits.length) * 100) : 0;

  // Weekly comparison (last 7 days vs prior 7 days)
  const { last7Data, thisWeekPct, prevWeekPct, monthCells } = useMemo(() => {
    const now = new Date();
    const totalActive = Math.max(1, activeHabits.length);
    const l7: { label: string; cumplimiento: number }[] = [];
    let thisSum = 0;
    let prevSum = 0;

    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dk = d.toISOString().slice(0, 10);
      const done = activeHabits.filter((h) => h.completedDates.includes(dk)).length;
      const pct = Math.round((done / totalActive) * 100);
      if (i < 7) {
        l7.push({ label: dk.slice(5), cumplimiento: pct });
        thisSum += pct;
      } else {
        prevSum += pct;
      }
    }

    const cells: { date: string; dayNum: number; pct: number }[] = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const dk = d.toISOString().slice(0, 10);
      const done = activeHabits.filter((h) => h.completedDates.includes(dk)).length;
      cells.push({ date: dk, dayNum: d.getDate(), pct: Math.round((done / totalActive) * 100) });
    }

    return {
      last7Data: l7,
      thisWeekPct: Math.round(thisSum / 7),
      prevWeekPct: Math.round(prevSum / 7),
      monthCells: cells,
    };
  }, [activeHabits]);

  const filteredGoals = useMemo(
    () =>
      timeframeFilter === 'todas' ? goals : goals.filter((g) => g.timeframe === timeframeFilter),
    [goals, timeframeFilter]
  );

  const completedGoalsCount = useMemo(() => goals.filter((g) => g.completed).length, [goals]);

  const handleAddHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHabitTitle.trim()) return;
    await saveHabit({ title: newHabitTitle.trim(), category: newHabitCat });
    setNewHabitTitle('');
  };

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalTitle.trim()) return;
    await saveGoal({
      title: newGoalTitle.trim(),
      timeframe: newGoalTimeframe,
      category: newGoalCat,
      completed: false,
    });
    setNewGoalTitle('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          Metas y hábitos diarios
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Pequeños pasos diarios que construyen salud sostenible · Cada día cuenta, sin culpas si faltas uno
        </p>
      </div>

      {/* Top Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Hábitos de hoy</p>
          <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
            {todayHabitPct}%
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {completedTodayCount} de {activeHabits.length} activos
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Promedio esta semana</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{thisWeekPct}%</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Semana anterior: {prevWeekPct}%
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Metas alcanzadas</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {completedGoalsCount} <span className="text-sm font-normal text-slate-500">/ {goals.length}</span>
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {goals.length - completedGoalsCount} en progreso
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Comparativa semanal</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
            {thisWeekPct - prevWeekPct >= 0 ? `+${thisWeekPct - prevWeekPct}%` : `${thisWeekPct - prevWeekPct}%`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Respecto a los 7 días previos</p>
        </div>
      </div>

      {/* Daily Habits + Visual Tracking */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Registro diario de hábitos
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">{todayKey}</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {habits.map((h) => {
              const checked = h.completedDates.includes(todayKey);
              return (
                <div
                  key={h.id}
                  className={`py-3 flex items-center justify-between gap-3 ${h.paused ? 'opacity-50' : ''}`}
                >
                  <button
                    type="button"
                    disabled={h.paused}
                    onClick={() => toggleHabitDate(h.id, todayKey)}
                    className="flex items-center gap-3 text-left flex-1 min-h-[38px]"
                  >
                    <span
                      className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {checked && <Check className="w-4 h-4" />}
                    </span>
                    <div>
                      <p
                        className={`text-sm font-medium ${
                          checked
                            ? 'text-emerald-800 dark:text-emerald-300'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {h.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {h.category} {h.paused ? '· Pausado' : `· ${h.completedDates.length} días registrados`}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        saveHabit(
                          { title: h.title, category: h.category, paused: !h.paused },
                          h.id
                        )
                      }
                      title={h.paused ? 'Reanudar hábito' : 'Pausar hábito'}
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 flex items-center justify-center"
                    >
                      {h.paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ kind: 'habit', id: h.id, title: h.title })}
                      aria-label="Eliminar hábito"
                      className="min-h-[36px] min-w-[36px] rounded-lg text-slate-400 hover:text-red-600 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddHabit} className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newHabitTitle}
              onChange={(e) => setNewHabitTitle(e.target.value)}
              placeholder="Nuevo hábito diario (ej. Cenar ligero antes de las 8 p. m.)"
              className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={newHabitCat}
              onChange={(e) => setNewHabitCat(e.target.value)}
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="Alimentación">Alimentación</option>
              <option value="Hidratación">Hidratación</option>
              <option value="Movimiento">Movimiento</option>
              <option value="Descanso">Descanso</option>
              <option value="Médico">Médico</option>
            </select>
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
            >
              <Plus className="w-4 h-4" />
              Agregar
            </button>
          </form>
        </div>

        {/* Chart + Monthly Calendar */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cumplimiento últimos 7 días (%)
            </h3>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={last7Data} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="cumplimiento" name="Cumplimiento (%)" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Constancia mensual (28 días)
            </h3>
            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((c) => {
                let bg = 'bg-slate-100 dark:bg-slate-800 text-slate-500';
                if (c.pct >= 75) bg = 'bg-emerald-600 text-white font-semibold';
                else if (c.pct >= 40) bg = 'bg-emerald-300 dark:bg-emerald-800 text-emerald-950 dark:text-emerald-100';
                else if (c.pct > 0) bg = 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300';
                return (
                  <div
                    key={c.date}
                    title={`${c.date}: ${c.pct}%`}
                    className={`aspect-square rounded-lg flex items-center justify-center text-xs tabular-nums ${bg}`}
                  >
                    {c.dayNum}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Healthy Goals Section */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Target className="w-5 h-5 text-emerald-600" />
            Metas saludables
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {(['todas', 'diaria', 'semanal', 'mensual', 'trimestral'] as const).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => setTimeframeFilter(tf)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium capitalize border transition-colors ${
                  timeframeFilter === tf
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredGoals.map((g) => (
            <div key={g.id} className="py-3 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => toggleGoal(g.id)}
                className="flex items-start gap-3 text-left flex-1"
              >
                <span
                  className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                    g.completed
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {g.completed && <Check className="w-4 h-4" />}
                </span>
                <div>
                  <p
                    className={`text-sm font-medium ${
                      g.completed
                        ? 'line-through text-slate-500 dark:text-slate-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {g.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    Meta {g.timeframe} · {g.category}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDeleteTarget({ kind: 'goal', id: g.id, title: g.title })}
                aria-label="Eliminar meta"
                className="p-2 text-slate-400 hover:text-red-600"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddGoal} className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={newGoalTitle}
            onChange={(e) => setNewGoalTitle(e.target.value)}
            placeholder="Nueva meta personal..."
            className="sm:col-span-6 min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
          />
          <select
            value={newGoalTimeframe}
            onChange={(e) => setNewGoalTimeframe(e.target.value as HealthGoal['timeframe'])}
            className="sm:col-span-2 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="diaria">Diaria</option>
            <option value="semanal">Semanal</option>
            <option value="mensual">Mensual</option>
            <option value="trimestral">Trimestral</option>
          </select>
          <input
            type="text"
            value={newGoalCat}
            onChange={(e) => setNewGoalCat(e.target.value)}
            placeholder="Categoría"
            className="sm:col-span-2 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200"
          />
          <button
            type="submit"
            className="sm:col-span-2 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-4 h-4" />
            Crear meta
          </button>
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Eliminar ${deleteTarget?.kind === 'habit' ? 'hábito' : 'meta'}`}
        description={`¿Seguro que deseas eliminar "${deleteTarget?.title}"?`}
        confirmLabel="Eliminar"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          if (deleteTarget.kind === 'habit') await deleteHabit(deleteTarget.id);
          else await deleteGoal(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
