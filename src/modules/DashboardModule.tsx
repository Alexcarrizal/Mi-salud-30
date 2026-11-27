import React, { useMemo } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  Check,
  ChefHat,
  Clock,
  Droplets,
  Flame,
  Scale,
  Sparkles,
  Stethoscope,
  Target,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { ModuleId } from '../types/health';
import {
  calculateBMI,
  DAY_LABELS,
  formatSpanishDate,
  getBMICategory,
  getCurrentHHMM,
  getDayKeyForToday,
  getISOWeekKey,
  getTodayKey,
} from '../lib/healthUtils';
import { getRecipeById } from '../data/recipesCatalog';
import { INITIAL_WEEKLY_MENU_DAYS, PROGRESSIVE_ACTIVITY_PLAN } from '../data/initialClinicalData';
import { FoodVisual } from '../components/FoodVisual';

interface DashboardModuleProps {
  onNavigate: (module: ModuleId) => void;
  onOpenRecipe: (recipeId: string, startCooking?: boolean) => void;
  onOpenOnboarding: () => void;
}

export const DashboardModule: React.FC<DashboardModuleProps> = ({
  onNavigate,
  onOpenRecipe,
  onOpenOnboarding,
}) => {
  const {
    profile,
    hydrationLogs,
    activityLogs,
    habits,
    goals,
    appointments,
    weeklyMenus,
    dailyTasks,
    addHydrationLog,
    toggleDailyTask,
  } = useHealth();

  const todayKey = getTodayKey(profile?.timezone);
  const todayDayKey = getDayKeyForToday();
  const currentWeekKey = getISOWeekKey();
  const nowHHMM = getCurrentHHMM(profile?.timezone);

  const greeting = useMemo(() => {
    const hour = parseInt(nowHHMM.split(':')[0] || '12', 10);
    if (hour < 12) return 'Buenos días';
    if (hour < 19) return 'Buenas tardes';
    return 'Buenas noches';
  }, [nowHHMM]);

  const nextAlarmSlot = useMemo(() => {
    const active = (profile?.hydrationSchedule || [])
      .filter((s) => s.enabled)
      .sort((a, b) => a.time.localeCompare(b.time));
    const upcoming = active.find((s) => s.time > nowHHMM);
    return upcoming || active[0] || null;
  }, [profile?.hydrationSchedule, nowHHMM]);

  // Today's menu
  const currentMenu = weeklyMenus.find((m) => m.weekKey === currentWeekKey);
  const todayMenu = currentMenu?.days?.[todayDayKey] || INITIAL_WEEKLY_MENU_DAYS[todayDayKey];
  const breakfast = getRecipeById(todayMenu.desayuno.recipeId);
  const lunch = getRecipeById(todayMenu.comida.recipeId);
  const dinner = getRecipeById(todayMenu.cena.recipeId);

  const nextMeal = useMemo(() => {
    const bTime = profile?.mealTimes?.breakfast || '08:00';
    const lTime = profile?.mealTimes?.lunch || '14:00';
    const dTime = profile?.mealTimes?.dinner || '20:00';
    if (nowHHMM < bTime && !todayMenu.desayuno.consumed) {
      return { label: 'Desayuno', time: bTime, recipe: breakfast };
    }
    if (nowHHMM < lTime && !todayMenu.comida.consumed) {
      return { label: 'Comida', time: lTime, recipe: lunch };
    }
    if (!todayMenu.cena.consumed) {
      return { label: 'Cena', time: dTime, recipe: dinner };
    }
    return { label: 'Desayuno de mañana', time: bTime, recipe: breakfast };
  }, [nowHHMM, profile?.mealTimes, todayMenu, breakfast, lunch, dinner]);

  // Weekly compliance summary (non-guilt)
  const last7Keys = useMemo(() => {
    const keys: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      keys.push(d.toISOString().slice(0, 10));
    }
    return keys;
  }, []);

  if (!profile) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Cargando tu resumen de salud...
        </p>
      </div>
    );
  }

  const bmi = calculateBMI(profile.currentWeightKg, profile.heightCm);
  const kgToFirstGoal = Number(Math.max(0, profile.currentWeightKg - profile.firstGoalWeightKg).toFixed(1));
  const totalLost = Number(Math.max(0, profile.initialWeightKg - profile.currentWeightKg).toFixed(1));
  const weightProgressPct =
    profile.initialWeightKg > profile.firstGoalWeightKg
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((profile.initialWeightKg - profile.currentWeightKg) /
                (profile.initialWeightKg - profile.firstGoalWeightKg)) *
                100
            )
          )
        )
      : 100;

  // Hydration today
  const todayHydrationMl = hydrationLogs
    .filter((h) => h.dateKey === todayKey)
    .reduce((sum, h) => sum + (h.effectiveMl || h.amountMl), 0);
  const hydrationPct = Math.min(100, Math.round((todayHydrationMl / (profile.hydrationGoalMl || 1850)) * 100));

  // Activity today
  const todayActivityMin = activityLogs
    .filter((a) => a.date === todayKey)
    .reduce((sum, a) => sum + a.minutes, 0);
  const currentPlan =
    PROGRESSIVE_ACTIVITY_PLAN.find((p) => p.week === Math.min(4, profile.activityPlanWeek || 1)) ||
    PROGRESSIVE_ACTIVITY_PLAN[0];

  // Habits today
  const activeHabits = habits.filter((h) => !h.paused);
  const habitsDoneToday = activeHabits.filter((h) => h.completedDates.includes(todayKey)).length;
  const habitsPct = activeHabits.length > 0 ? Math.round((habitsDoneToday / activeHabits.length) * 100) : 0;

  const weeklyHabitChecks = activeHabits.reduce(
    (sum, h) => sum + h.completedDates.filter((d) => last7Keys.includes(d)).length,
    0
  );
  const weeklyPossibleChecks = Math.max(1, activeHabits.length * 7);
  const weeklyHabitPct = Math.round((weeklyHabitChecks / weeklyPossibleChecks) * 100);

  // Upcoming appointments & studies
  const upcomingConsults = appointments.filter((a) => a.kind === 'consulta' && a.status !== 'completado');
  const upcomingStudies = appointments.filter((a) => a.kind === 'estudio' && a.status !== 'completado');

  // Auto-generated "¿Qué tengo que hacer hoy?" checklist
  const completedTaskIds = dailyTasks.find((t) => t.dateKey === todayKey)?.completedIds || [];
  const isWeighInDay = DAY_LABELS[todayDayKey].toLowerCase() === (profile.weighInDay || 'Lunes').toLowerCase();

  const todayChecklist = [
    {
      id: 'task-water',
      title: `Tomar agua natural (${todayHydrationMl} / ${profile.hydrationGoalMl} ml)`,
      subtitle: nextAlarmSlot ? `Próximo recordatorio: ${nextAlarmSlot.time} (${nextAlarmSlot.amountMl} ml)` : 'Distribuye tus tomas antes de las 8:00 p. m.',
      autoDone: todayHydrationMl >= profile.hydrationGoalMl,
      actionLabel: 'Hidratación',
      target: 'hidratacion' as ModuleId,
    },
    {
      id: 'task-breakfast',
      title: `Preparar desayuno: ${breakfast.name}`,
      subtitle: `${breakfast.prepMinutes + breakfast.cookMinutes} min · ${breakfast.difficulty}`,
      autoDone: todayMenu.desayuno.consumed,
      actionLabel: 'Receta',
      recipeId: breakfast.id,
    },
    {
      id: 'task-lunch',
      title: `Preparar comida: ${lunch.name}`,
      subtitle: `${lunch.prepMinutes + lunch.cookMinutes} min · ${lunch.difficulty}`,
      autoDone: todayMenu.comida.consumed,
      actionLabel: 'Receta',
      recipeId: lunch.id,
    },
    {
      id: 'task-dinner',
      title: `Preparar cena: ${dinner.name}`,
      subtitle: `${dinner.prepMinutes + dinner.cookMinutes} min · ${dinner.difficulty}`,
      autoDone: todayMenu.cena.consumed,
      actionLabel: 'Receta',
      recipeId: dinner.id,
    },
    {
      id: 'task-walk',
      title: `Actividad física: ${currentPlan.activity}`,
      subtitle: todayActivityMin > 0 ? `Llevas ${todayActivityMin} min hoy` : 'Usa el temporizador o registra tu caminata',
      autoDone: todayActivityMin >= currentPlan.minutes,
      actionLabel: 'Caminar',
      target: 'actividad' as ModuleId,
    },
    ...(isWeighInDay
      ? [
          {
            id: 'task-weigh',
            title: 'Registrar peso semanal (día de pesaje)',
            subtitle: `Día configurado: ${profile.weighInDay}`,
            autoDone: false,
            actionLabel: 'Registrar',
            target: 'peso' as ModuleId,
          },
        ]
      : []),
    {
      id: 'task-habits',
      title: `Completar hábitos diarios (${habitsDoneToday}/${activeHabits.length})`,
      subtitle: 'Verduras, sin refresco, sin alcohol y descanso',
      autoDone: activeHabits.length > 0 && habitsDoneToday === activeHabits.length,
      actionLabel: 'Hábitos',
      target: 'metas' as ModuleId,
    },
    ...(upcomingConsults.length > 0
      ? [
          {
            id: 'task-medical',
            title: `Seguimiento médico: ${upcomingConsults[0].title}`,
            subtitle: upcomingConsults[0].dateTime || upcomingConsults[0].windowLabel || 'Pendiente de agendar',
            autoDone: false,
            actionLabel: 'Ver cita',
            target: 'medico' as ModuleId,
          },
        ]
      : []),
  ];

  const handleQuickWater = async () => {
    await addHydrationLog({
      dateKey: todayKey,
      time: getCurrentHHMM(profile.timezone),
      amountMl: 250,
      drinkType: 'Agua natural',
      hydrationFactor: 1,
      effectiveMl: 250,
    });
  };

  return (
    <div className="space-y-6">
      {/* Welcome & Top Actions */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400 capitalize">{formatSpanishDate()}</p>
          <h1 className="text-2xl md:text-3xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
            {greeting}, {profile.displayName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!profile.onboardingCompleted && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="min-h-[42px] px-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 text-sm font-medium hover:bg-emerald-100 dark:hover:bg-emerald-950/70 transition-colors whitespace-nowrap"
            >
              Personalizar cocina y horarios
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleQuickWater()}
            className="min-h-[42px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Droplets className="w-4 h-4" />
            <span>+250 ml agua</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('asistente')}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>Consultar asistente</span>
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Hydration KPI */}
        <button
          type="button"
          onClick={() => onNavigate('hidratacion')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-sky-400 dark:hover:border-sky-600 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-700 dark:text-sky-400">Hidratación hoy</span>
            <Droplets className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              {todayHydrationMl.toLocaleString('es-MX')}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">/ {profile.hydrationGoalMl} ml</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-sky-500 rounded-full transition-all" style={{ width: `${hydrationPct}%` }} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {todayHydrationMl >= profile.hydrationGoalMl
              ? 'Meta diaria alcanzada'
              : nextAlarmSlot
              ? `Próxima alarma: ${nextAlarmSlot.time} (${nextAlarmSlot.amountMl} ml)`
              : `Restan ${Math.max(0, profile.hydrationGoalMl - todayHydrationMl)} ml`}
          </p>
        </button>

        {/* Weight & BMI KPI */}
        <button
          type="button"
          onClick={() => onNavigate('peso')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Peso e IMC</span>
            <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              {profile.currentWeightKg} kg
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">IMC {bmi}</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${weightProgressPct}%` }} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Meta 1: {profile.firstGoalWeightKg} kg · Faltan {kgToFirstGoal} kg ({getBMICategory(bmi)})
          </p>
        </button>

        {/* Habits KPI */}
        <button
          type="button"
          onClick={() => onNavigate('metas')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Hábitos de hoy</span>
            <Flame className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-display font-bold text-slate-900 dark:text-white">{habitsPct}%</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {habitsDoneToday} de {activeHabits.length}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${habitsPct}%` }} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cumplimiento semanal: {weeklyHabitPct}% · Paso a paso sin presión
          </p>
        </button>

        {/* Activity KPI */}
        <button
          type="button"
          onClick={() => onNavigate('actividad')}
          className="text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Actividad física</span>
            <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              {todayActivityMin} min
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">/ {currentPlan.minutes} min</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${Math.min(100, Math.round((todayActivityMin / currentPlan.minutes) * 100))}%` }}
            />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {currentPlan.title}: {currentPlan.activity}
          </p>
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: ¿Qué tengo que hacer hoy? + Today's Meals */}
        <div className="lg:col-span-7 space-y-6">
          {/* ¿Qué tengo que hacer hoy? */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  ¿Qué tengo que hacer hoy?
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Lista automática basada en tu hidratación, menú de {DAY_LABELS[todayDayKey].toLowerCase()}, actividad y citas
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                {todayChecklist.filter((t) => t.autoDone || completedTaskIds.includes(t.id)).length}/{todayChecklist.length} listas
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {todayChecklist.map((task) => {
                const isDone = task.autoDone || completedTaskIds.includes(task.id);
                return (
                  <div key={task.id} className="py-3 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void toggleDailyTask(todayKey, task.id)}
                      className="flex items-start gap-3 text-left flex-1 min-h-[40px]"
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isDone
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800'
                        }`}
                      >
                        {isDone && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <div>
                        <p
                          className={`text-sm font-medium ${
                            isDone
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{task.subtitle}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if ('recipeId' in task && task.recipeId) {
                          onOpenRecipe(task.recipeId, false);
                        } else if ('target' in task && task.target) {
                          onNavigate(task.target);
                        }
                      }}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      {task.actionLabel}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Today's Scheduled Meals & Next Meal */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Alimentación de hoy ({DAY_LABELS[todayDayKey]})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Próxima comida: {nextMeal.label} ({nextMeal.time}) · Preparación {nextMeal.recipe.prepMinutes + nextMeal.recipe.cookMinutes} min
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                Ver menú semanal
              </button>
            </div>

            {/* Next meal spotlight */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-stretch rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 overflow-hidden">
              <div className="sm:col-span-5">
                <FoodVisual
                  src={nextMeal.recipe.imageUrl}
                  alt={nextMeal.recipe.name}
                  accentColor={nextMeal.recipe.accentColor}
                  className="w-full h-40 sm:h-full"
                />
              </div>
              <div className="sm:col-span-7 p-4 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Siguiente comida · {nextMeal.label} ({nextMeal.time})
                  </p>
                  <h3 className="text-base font-display font-bold text-slate-900 dark:text-white mt-1">
                    {nextMeal.recipe.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5" />
                    <span>{nextMeal.recipe.prepMinutes + nextMeal.recipe.cookMinutes} min total</span>
                    <span>·</span>
                    <span>{nextMeal.recipe.difficulty}</span>
                    <span>·</span>
                    <span>~{nextMeal.recipe.approxNutrition.kcal} kcal</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenRecipe(nextMeal.recipe.id, true)}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
                  >
                    <ChefHat className="w-4 h-4" />
                    <span>Comenzar preparación</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('menu')}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cambiar platillo
                  </button>
                </div>
              </div>
            </div>

            {/* Desayuno, Comida, Cena compact row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { label: 'Desayuno', time: profile.mealTimes.breakfast, recipe: breakfast, state: todayMenu.desayuno },
                { label: 'Comida', time: profile.mealTimes.lunch, recipe: lunch, state: todayMenu.comida },
                { label: 'Cena', time: profile.mealTimes.dinner, recipe: dinner, state: todayMenu.cena },
              ].map((m) => (
                <button
                  key={m.label}
                  type="button"
                  onClick={() => onOpenRecipe(m.recipe.id, false)}
                  className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors space-y-1"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {m.label} · {m.time}
                  </p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white line-clamp-2">
                    {m.recipe.name}
                  </p>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    {m.state.consumed ? 'Consumido' : m.state.prepared ? 'Preparado' : `${m.recipe.prepMinutes + m.recipe.cookMinutes} min`}
                  </p>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Priority Clinical Recommendations, Appointments, Goals & Non-Guilt Summary */}
        <div className="lg:col-span-5 space-y-6">
          {/* Priority Recommendations */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Recomendaciones prioritarias
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('analisis')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Ver análisis
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div className="p-3.5 rounded-xl bg-red-50/80 dark:bg-red-950/30 border border-red-200 dark:border-red-900/70 space-y-1">
                <div className="flex items-center gap-2 text-red-700 dark:text-red-300 font-semibold text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>PSA total: 5.70 ng/mL · Valoración médica</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Agendar consulta con urólogo en las próximas semanas para investigar la causa.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-orange-50/80 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/70 space-y-1">
                <div className="flex items-center gap-2 text-orange-700 dark:text-orange-300 font-semibold text-xs">
                  <Stethoscope className="w-4 h-4 shrink-0" />
                  <span>Creatinina 1.40 mg/dL · GGT 59.2 U/L</span>
                </div>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Prioriza agua natural constante, evita alcohol y no te automediques con antiinflamatorios (AINEs).
                </p>
              </div>
            </div>
          </section>

          {/* Upcoming Appointments & Clinical Studies */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Próximas citas y estudios
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('medico')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Seguimiento médico
              </button>
            </div>
            <div className="space-y-3">
              {[...upcomingConsults.slice(0, 2), ...upcomingStudies.slice(0, 2)].map((item) => (
                <div key={item.id} className="flex items-start gap-3 text-sm">
                  <Calendar className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 leading-snug">{item.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.dateTime || item.windowLabel || 'Por confirmar con profesional'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Weekly Goals & Non-Guilt Summary */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-bold text-slate-900 dark:text-white">
                Metas y balance semanal
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('metas')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Ver todas
              </button>
            </div>
            <div className="space-y-2.5">
              {goals.slice(0, 4).map((g) => (
                <div key={g.id} className="flex items-center gap-2.5 text-sm">
                  <Target className={`w-4 h-4 shrink-0 ${g.completed ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span className={g.completed ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'}>
                    {g.title}
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <strong>Balance semanal:</strong> Llevas {weeklyHabitPct}% de cumplimiento en tus hábitos y{' '}
              {totalLost > 0 ? `${totalLost} kg avanzados` : 'estás construyendo tu línea base saludable'}. Cada paso pequeño cuenta; si un día se complica, simplemente retomamos al siguiente.
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
