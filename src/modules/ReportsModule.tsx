import React, { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import {
  BarChart3,
  CalendarRange,
  Download,
  FileText,
  Sparkles,
  Stethoscope,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHealth } from '../context/HealthContext';
import {
  calculateBMI,
  computeShoppingList,
  DAY_KEYS,
  exportMedicalSummaryPDF,
  getISOWeekKey,
  getTodayKey,
} from '../lib/healthUtils';
import { ModuleId } from '../types/health';

interface ReportsModuleProps {
  onNavigate?: (mod: ModuleId) => void;
}

type RangeKey = 'dia' | 'semana' | 'mes' | 'trimestre' | 'anio' | 'personalizado';

export const ReportsModule: React.FC<ReportsModuleProps> = ({ onNavigate }) => {
  const {
    profile,
    labReports,
    hydrationLogs,
    weightLogs,
    activityLogs,
    habits,
    goals,
    appointments,
    weeklyMenus,
    pantry,
    shoppingItems,
  } = useHealth();

  const [tab, setTab] = useState<'semanal' | 'historial'>('semanal');
  const [range, setRange] = useState<RangeKey>('mes');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState(getTodayKey(profile?.timezone));

  const cutoffDate = useMemo(() => {
    if (range === 'personalizado' && customStart) return customStart;
    const now = new Date();
    const daysMap: Record<RangeKey, number> = {
      dia: 1,
      semana: 7,
      mes: 30,
      trimestre: 90,
      anio: 365,
      personalizado: 30,
    };
    now.setDate(now.getDate() - daysMap[range]);
    return now.toISOString().slice(0, 10);
  }, [range, customStart]);

  const endDate = range === 'personalizado' && customEnd ? customEnd : '9999-12-31';

  const inRange = (d: string) => d >= cutoffDate && d <= endDate;

  // === AUTOMATIC WEEKLY REPORT COMPUTATION ===
  const weeklyReport = useMemo(() => {
    const now = new Date();
    const last7Dates: string[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      last7Dates.push(d.toISOString().slice(0, 10));
    }

    const hydTotal = hydrationLogs
      .filter((h) => last7Dates.includes(h.dateKey))
      .reduce((a, b) => a + b.effectiveMl, 0);
    const hydAvg = Math.round(hydTotal / 7);

    const actTotal = activityLogs
      .filter((a) => last7Dates.includes(a.date))
      .reduce((a, b) => a + b.minutes, 0);

    const weekKey = getISOWeekKey();
    const menu = weeklyMenus.find((m) => m.weekKey === weekKey) || weeklyMenus[0];
    let totalMeals = 0;
    let consumedMeals = 0;
    if (menu) {
      for (const dk of DAY_KEYS) {
        const d = menu.days[dk];
        if (!d) continue;
        const slots = [d.desayuno, d.comida, d.cena];
        totalMeals += slots.length;
        consumedMeals += slots.filter((s) => s.consumed || s.prepared).length;
      }
    }
    const menuPct = totalMeals > 0 ? Math.round((consumedMeals / totalMeals) * 100) : 0;

    const activeHabits = habits.filter((h) => !h.paused);
    const possibleHabitChecks = Math.max(1, activeHabits.length * 7);
    const actualHabitChecks = activeHabits.reduce(
      (sum, h) => sum + h.completedDates.filter((d) => last7Dates.includes(d)).length,
      0
    );
    const habitsPct = Math.round((actualHabitChecks / possibleHabitChecks) * 100);

    const computedShop = computeShoppingList(menu, pantry, shoppingItems, menu?.weekKey || weekKey);
    const estSpend = Math.round(computedShop.reduce((a, b) => a + b.estimatedPrice, 0));
    const realSpend = Math.round(
      computedShop.reduce(
        (a, b) => a + (b.actualPrice !== undefined ? b.actualPrice : b.purchased ? b.estimatedPrice : 0),
        0
      )
    );
    const wastedItems = pantry.filter((p) => p.wasted);

    const sortedW = [...weightLogs].sort((a, b) => a.date.localeCompare(b.date));
    const latestW = sortedW[sortedW.length - 1]?.weightKg ?? profile?.currentWeightKg ?? 84;
    const prevW = sortedW.length > 1 ? sortedW[sortedW.length - 2].weightKg : profile?.initialWeightKg ?? 84;
    const weightDiff = Number((latestW - prevW).toFixed(1));

    const upcomingAppts = appointments.filter((a) => a.status !== 'completado').slice(0, 3);
    const achievedGoals = goals.filter((g) => g.completed);

    const improvements: string[] = [];
    if (hydAvg < (profile?.hydrationGoalMl || 1850) * 0.75) {
      improvements.push('Acercarte poco a poco a tu meta diurna de agua natural (usando recordatorios entre 7:00 a. m. y 7:00 p. m.).');
    }
    if (actTotal < 75) {
      improvements.push('Sumar al menos 5 caminatas cortas de 15–20 minutos la próxima semana.');
    }
    if (wastedItems.length > 0) {
      improvements.push(`Aprovechar primero los productos frescos de tu refrigerador (${wastedItems.length} vencido(s) registrados).`);
    }
    if (improvements.length === 0) {
      improvements.push('Mantener el ritmo constante y dar seguimiento a tus citas médicas sugeridas.');
    }

    return {
      hydAvg,
      actTotal,
      menuPct,
      habitsPct,
      estSpend,
      realSpend,
      wastedItems,
      latestW,
      weightDiff,
      upcomingAppts,
      achievedGoals,
      improvements,
    };
  }, [
    hydrationLogs,
    activityLogs,
    weeklyMenus,
    habits,
    pantry,
    shoppingItems,
    weightLogs,
    profile,
    appointments,
    goals,
  ]);

  // === CHARTS DATA FOR HISTORIAL ===
  const weightChartData = useMemo(
    () =>
      [...weightLogs]
        .filter((w) => inRange(w.date))
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((w) => ({ date: w.date, peso: w.weightKg, imc: w.bmi })),
    [weightLogs, cutoffDate, endDate]
  );

  const hydrationChartData = useMemo(() => {
    const map = new Map<string, number>();
    hydrationLogs
      .filter((h) => inRange(h.dateKey))
      .forEach((h) => map.set(h.dateKey, (map.get(h.dateKey) || 0) + h.effectiveMl));
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, ml]) => ({ date: date.slice(5), ml: Math.round(ml) }));
  }, [hydrationLogs, cutoffDate, endDate]);

  const activityChartData = useMemo(() => {
    const map = new Map<string, number>();
    activityLogs
      .filter((a) => inRange(a.date))
      .forEach((a) => map.set(a.date, (map.get(a.date) || 0) + a.minutes));
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, minutos]) => ({ date: date.slice(5), minutos }));
  }, [activityLogs, cutoffDate, endDate]);

  const habitChartData = useMemo(() => {
    const active = habits.filter((h) => !h.paused);
    const total = Math.max(1, active.length);
    const dates = new Set<string>();
    active.forEach((h) => h.completedDates.filter((d) => inRange(d)).forEach((d) => dates.add(d)));
    return Array.from(dates)
      .sort()
      .map((d) => ({
        date: d.slice(5),
        pct: Math.round((active.filter((h) => h.completedDates.includes(d)).length / total) * 100),
      }));
  }, [habits, cutoffDate, endDate]);

  const labTrendSeries = useMemo(() => {
    const extract = (key: string) =>
      [...labReports]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((r) => {
          const ind = r.indicators.find((i) => i.key === key);
          return ind && ind.numericValue !== undefined ? { date: r.date, valor: ind.numericValue } : null;
        })
        .filter((x): x is { date: string; valor: number } => x !== null);

    return {
      glucosa: extract('glucosa'),
      creatinina: extract('creatinina'),
      ggt: extract('ggt'),
      psa: extract('psa_total'),
      colesterol: extract('colesterol'),
      trigliceridos: extract('trigliceridos'),
    };
  }, [labReports]);

  const spendChartData = useMemo(() => {
    return weeklyMenus.map((m) => {
      const list = computeShoppingList(m, pantry, shoppingItems, m.weekKey);
      return {
        semana: m.weekKey,
        estimado: Math.round(list.reduce((a, b) => a + b.estimatedPrice, 0)),
        real: Math.round(
          list.reduce((a, b) => a + (b.actualPrice !== undefined ? b.actualPrice : b.purchased ? b.estimatedPrice : 0), 0)
        ),
      };
    });
  }, [weeklyMenus, pantry, shoppingItems]);

  const exportWeeklyPDF = () => {
    const doc = new jsPDF();
    let y = 18;
    doc.setFontSize(16);
    doc.text('Mi Salud 360 — Informe Semanal Automático', 14, y);
    y += 8;
    doc.setFontSize(10);
    doc.text(`Usuario: ${profile?.displayName || 'Usuario'} | Fecha: ${getTodayKey(profile?.timezone)}`, 14, y);
    y += 9;
    const lines = [
      `Promedio de hidratación: ${weeklyReport.hydAvg} ml/día (meta: ${profile?.hydrationGoalMl || 1850} ml)`,
      `Cumplimiento del menú semanal: ${weeklyReport.menuPct}%`,
      `Actividad física semanal: ${weeklyReport.actTotal} minutos`,
      `Peso actual: ${weeklyReport.latestW} kg (variación reciente: ${weeklyReport.weightDiff >= 0 ? '+' : ''}${weeklyReport.weightDiff} kg)`,
      `Cumplimiento de hábitos diarios: ${weeklyReport.habitsPct}%`,
      `Gasto estimado vs real en alimentación: $${weeklyReport.estSpend} MXN vs $${weeklyReport.realSpend} MXN`,
      `Productos marcados como vencidos/desperdiciados: ${weeklyReport.wastedItems.length}`,
      `Metas alcanzadas: ${weeklyReport.achievedGoals.length} de ${goals.length}`,
      '',
      'Áreas de mejora sugeridas:',
      ...weeklyReport.improvements.map((i) => `- ${i}`),
    ];
    for (const l of lines) {
      const split = doc.splitTextToSize(l, 180);
      doc.text(split, 14, y);
      y += split.length * 6;
    }
    doc.save(`mi-salud-360-informe-semanal-${getTodayKey()}.pdf`);
  };

  const handleExportMedical = () => {
    if (!profile) return;
    const bmi = calculateBMI(profile.currentWeightKg, profile.heightCm);
    exportMedicalSummaryPDF(profile, labReports, appointments, [
      `Peso actual: ${profile.currentWeightKg} kg · IMC ${bmi}`,
      `Hidratación promedio semanal: ${weeklyReport.hydAvg} ml/día`,
      `Actividad física semanal: ${weeklyReport.actTotal} minutos`,
      `Cumplimiento de hábitos: ${weeklyReport.habitsPct}%`,
    ]);
  };

  const renderSmallLabChart = (title: string, unit: string, data: { date: string; valor: number }[], color: string) => (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h4>
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {data.length > 0 ? `${data[data.length - 1].valor} ${unit}` : 'Sin datos'}
        </span>
      </div>
      <div className="h-36 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} />
            <YAxis tick={{ fontSize: 10 }} domain={['auto', 'auto']} />
            <Tooltip />
            <Line type="monotone" dataKey="valor" name={title} stroke={color} strokeWidth={2.5} dot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Historial y reportes
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Informe semanal automático, gráficas históricas y expediente resumido para tu médico
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setTab('semanal')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 ${
              tab === 'semanal'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileText className="w-4 h-4" />
            Informe semanal
          </button>
          <button
            type="button"
            onClick={() => setTab('historial')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 ${
              tab === 'historial'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Gráficas e historial
          </button>
        </div>
      </div>

      {tab === 'semanal' ? (
        <div className="space-y-5">
          {/* Weekly KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 tabular-nums">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Hidratación promedio</p>
              <p className="text-2xl font-bold text-sky-700 dark:text-sky-400 mt-1">
                {weeklyReport.hydAvg} ml/día
              </p>
              <p className="text-xs text-slate-500 mt-1">Meta: {profile?.hydrationGoalMl || 1850} ml</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Cumplimiento del menú</p>
              <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                {weeklyReport.menuPct}%
              </p>
              <p className="text-xs text-slate-500 mt-1">Comidas preparadas o consumidas</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Actividad física</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {weeklyReport.actTotal} min
              </p>
              <p className="text-xs text-slate-500 mt-1">Acumulados en los últimos 7 días</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Evolución de peso</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {weeklyReport.latestW} kg
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Variación reciente: {weeklyReport.weightDiff >= 0 ? `+${weeklyReport.weightDiff}` : weeklyReport.weightDiff} kg
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Hábitos completados</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                {weeklyReport.habitsPct}%
              </p>
              <p className="text-xs text-slate-500 mt-1">Constancia diaria de la semana</p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">Gasto en alimentación</p>
              <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                ${weeklyReport.realSpend} <span className="text-xs font-normal text-slate-500">/ est. ${weeklyReport.estSpend}</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Desperdicio registrado: {weeklyReport.wastedItems.length} producto(s)
              </p>
            </div>
          </div>

          {/* Recommendations & Upcoming Medical */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                Enfoque práctico para la próxima semana
              </h3>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                {weeklyReport.improvements.map((imp, i) => (
                  <li key={i}>· {imp}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-orange-600" />
                Próximas citas y estudios sugeridos
              </h3>
              {weeklyReport.upcomingAppts.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">Sin citas pendientes.</p>
              ) : (
                <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                  {weeklyReport.upcomingAppts.map((a) => (
                    <li key={a.id}>
                      <strong>{a.title}</strong> · {a.dateTime ? a.dateTime.replace('T', ' ') : a.windowLabel}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={exportWeeklyPDF}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Exportar informe semanal (PDF)
            </button>
            <button
              type="button"
              onClick={handleExportMedical}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2"
            >
              <Stethoscope className="w-4 h-4 text-emerald-600" />
              Expediente resumido para el médico (PDF)
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="min-h-[44px] px-4 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-300 text-sm font-medium"
              >
                Generar menú de la próxima semana
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Historial y 12 Gráficas */
        <div className="space-y-5">
          {/* Range filter */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <CalendarRange className="w-4 h-4 text-emerald-600 mr-1" />
              {(
                [
                  ['dia', 'Día'],
                  ['semana', 'Semana'],
                  ['mes', 'Mes'],
                  ['trimestre', 'Trimestre'],
                  ['anio', 'Año'],
                  ['personalizado', 'Personalizado'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRange(k)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border ${
                    range === k
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {range === 'personalizado' && (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <span>a</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            )}
          </div>

          {/* 6 Lifestyle Charts: Weight, BMI, Hydration, Activity, Habits, Food Spending */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Peso (kg)</h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} domain={['dataMin - 2', 'dataMax + 2']} />
                    <Tooltip />
                    <Line type="monotone" dataKey="peso" name="Peso (kg)" stroke="#059669" strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Índice de masa corporal (IMC)</h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={weightChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} domain={['dataMin - 1', 'dataMax + 1']} />
                    <Tooltip />
                    <Line type="monotone" dataKey="imc" name="IMC" stroke="#0d9488" strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Hidratación diaria (ml)</h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hydrationChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="ml" name="Agua efectiva (ml)" fill="#0284c7" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Actividad física (min)</h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activityChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="minutos" name="Minutos" fill="#059669" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Cumplimiento de hábitos (%)</h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={habitChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="pct" name="Cumplimiento (%)" fill="#10b981" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Gasto semanal en alimentación (MXN)</h4>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={spendChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="semana" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="estimado" name="Estimado ($)" fill="#94a3b8" radius={[5, 5, 0, 0]} />
                    <Bar dataKey="real" name="Real ($)" fill="#059669" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* 6 Clinical Lab Indicator Charts */}
          <h3 className="text-base font-semibold text-slate-900 dark:text-white pt-2">
            Evolución de indicadores clínicos prioritarios
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {renderSmallLabChart('Glucosa en ayunas', 'mg/dL', labTrendSeries.glucosa, '#d97706')}
            {renderSmallLabChart('Creatinina', 'mg/dL', labTrendSeries.creatinina, '#ea580c')}
            {renderSmallLabChart('GGT', 'U/L', labTrendSeries.ggt, '#ea580c')}
            {renderSmallLabChart('PSA total', 'ng/mL', labTrendSeries.psa, '#dc2626')}
            {renderSmallLabChart('Colesterol total', 'mg/dL', labTrendSeries.colesterol, '#0284c7')}
            {renderSmallLabChart('Triglicéridos', 'mg/dL', labTrendSeries.trigliceridos, '#0284c7')}
          </div>
        </div>
      )}
    </div>
  );
};
