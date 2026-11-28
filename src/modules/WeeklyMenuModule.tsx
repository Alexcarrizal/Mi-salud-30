import React, { useMemo, useState } from 'react';
import {
  Check,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Lock,
  PlayCircle,
  Printer,
  RefreshCw,
  Repeat,
  Star,
  Unlock,
  X,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { DayKey, MealSlotState, Recipe, RecipeTag } from '../types/health';
import {
  DAY_KEYS,
  DAY_LABELS,
  exportWeeklyMenuPDF,
  formatDayDateInWeek,
  formatWeekFullSpan,
  formatWeekLabel,
  getISOWeekKey,
  getWeekRelativeLabel,
  shiftWeekKey,
} from '../lib/healthUtils';
import { getRecipeById, RECIPES_CATALOG } from '../data/recipesCatalog';
import { INITIAL_WEEKLY_MENU_DAYS } from '../data/initialClinicalData';
import { FoodVisual } from '../components/FoodVisual';

interface WeeklyMenuModuleProps {
  onOpenRecipe: (recipeId: string, startCooking?: boolean, initialTab?: 'receta' | 'video') => void;
}

const FILTER_TAGS: { id: RecipeTag; label: string }[] = [
  { id: 'sin_cocinar', label: 'Sin cocinar' },
  { id: 'menos_5', label: '< 5 min' },
  { id: 'menos_10', label: '< 10 min' },
  { id: 'menos_20', label: '< 20 min' },
  { id: 'solo_microondas', label: 'Solo microondas' },
  { id: 'solo_sarten', label: 'Solo sartén' },
  { id: 'freidora_aire', label: 'Freidora de aire' },
  { id: 'economica', label: 'Económicas' },
  { id: 'principiantes', label: 'Principiantes' },
];

const SWAP_REASONS = [
  'No me gusta',
  'No tengo los ingredientes',
  'Es demasiado complicado',
  'Es demasiado caro',
  'No tengo tiempo',
  'Prefiero otro alimento',
];

export const WeeklyMenuModule: React.FC<WeeklyMenuModuleProps> = ({ onOpenRecipe }) => {
  const { profile, weeklyMenus, saveWeeklyMenu, saveProfile, selectedWeekKey, setSelectedWeekKey } = useHealth();
  const [activeDay, setActiveDay] = useState<DayKey>('lunes');
  const [activeTags, setActiveTags] = useState<RecipeTag[]>([]);
  const [swapTarget, setSwapTarget] = useState<{
    day: DayKey;
    slotKey: 'desayuno' | 'comida' | 'cena';
  } | null>(null);
  const [swapReason, setSwapReason] = useState(SWAP_REASONS[0]);
  const [toast, setToast] = useState('');

  const showMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const currentMenu = useMemo(() => {
    const found = weeklyMenus.find((m) => m.weekKey === selectedWeekKey);
    if (found) return found;
    return {
      id: selectedWeekKey,
      userId: profile?.userId || '',
      weekKey: selectedWeekKey,
      label: formatWeekLabel(selectedWeekKey),
      isFavorite: false,
      days: structuredClone(INITIAL_WEEKLY_MENU_DAYS),
    };
  }, [weeklyMenus, selectedWeekKey, profile?.userId]);

  const filterRecipeForProfile = (r: Recipe, mealType: 'desayuno' | 'comida' | 'cena', extraTags: RecipeTag[] = []) => {
    if (!r.mealTypes.includes(mealType)) return false;
    const excluded = [...(profile?.dislikedFoods || []), ...(profile?.allergies || [])].map((x) =>
      x.toLowerCase().trim()
    );
    if (excluded.length > 0) {
      const hit = excluded.some(
        (ex) =>
          ex &&
          (r.name.toLowerCase().includes(ex) ||
            r.ingredients.some((i) => i.name.toLowerCase().includes(ex)))
      );
      if (hit) return false;
    }
    if (profile && !profile.appliances?.airFryer && r.tags.includes('freidora_aire') && !r.tags.includes('solo_sarten')) {
      return false;
    }
    if (extraTags.length > 0 && !extraTags.every((t) => r.tags.includes(t))) {
      return false;
    }
    return true;
  };

  const pickAlternativePool = (mealType: 'desayuno' | 'comida' | 'cena', excludeId?: string) => {
    let pool = RECIPES_CATALOG.filter((r) => filterRecipeForProfile(r, mealType, activeTags) && r.id !== excludeId);
    if (pool.length < 3) {
      pool = RECIPES_CATALOG.filter((r) => r.mealTypes.includes(mealType) && r.id !== excludeId);
    }
    if (swapReason === 'Es demasiado caro') {
      pool = [...pool].sort((a, b) => a.estimatedCostMxn - b.estimatedCostMxn);
    } else if (swapReason === 'No tengo tiempo' || swapReason === 'Es demasiado complicado') {
      pool = [...pool].sort((a, b) => a.prepMinutes + a.cookMinutes - (b.prepMinutes + b.cookMinutes));
    }
    return pool;
  };

  const updateDays = async (nextDays: typeof currentMenu.days, fav = currentMenu.isFavorite) => {
    await saveWeeklyMenu({
      weekKey: selectedWeekKey,
      label: formatWeekLabel(selectedWeekKey),
      isFavorite: fav,
      days: nextDays,
    });
  };

  const handleRegenerateWeek = async () => {
    const nextDays = structuredClone(currentMenu.days);
    const usedCounts = new Map<string, number>();

    for (const dk of DAY_KEYS) {
      for (const mealType of ['desayuno', 'comida', 'cena'] as const) {
        const slot = nextDays[dk][mealType];
        if (slot.locked) continue;
        const pool = pickAlternativePool(mealType, slot.recipeId);
        // Prefer economical recipes if budget is tight
        const budgetPerMeal = (profile?.weeklyFoodBudgetMxn || 900) / 21;
        const sorted = [...pool].sort((a, b) => {
          const useDiff = (usedCounts.get(a.id) || 0) - (usedCounts.get(b.id) || 0);
          if (useDiff !== 0) return useDiff;
          const aOver = a.estimatedCostMxn > budgetPerMeal ? 1 : 0;
          const bOver = b.estimatedCostMxn > budgetPerMeal ? 1 : 0;
          return aOver - bOver;
        });
        const chosen = sorted[Math.floor(Math.random() * Math.min(3, sorted.length))] || sorted[0];
        if (chosen) {
          usedCounts.set(chosen.id, (usedCounts.get(chosen.id) || 0) + 1);
          nextDays[dk][mealType] = {
            ...slot,
            recipeId: chosen.id,
            prepared: false,
            consumed: false,
          };
        }
      }
    }
    await updateDays(nextDays);
    showMsg('Menú semanal regenerado respetando tus platillos bloqueados, presupuesto y preferencias.');
  };

  const handleRegenerateDay = async (dayKey: DayKey) => {
    const nextDays = structuredClone(currentMenu.days);
    for (const mealType of ['desayuno', 'comida', 'cena'] as const) {
      const slot = nextDays[dayKey][mealType];
      if (slot.locked) continue;
      const pool = pickAlternativePool(mealType, slot.recipeId);
      const chosen = pool[Math.floor(Math.random() * pool.length)];
      if (chosen) {
        nextDays[dayKey][mealType] = { ...slot, recipeId: chosen.id, prepared: false, consumed: false };
      }
    }
    await updateDays(nextDays);
    showMsg(`Se actualizaron los platillos del ${DAY_LABELS[dayKey]} y tu lista de compras.`);
  };

  const handleCopyPreviousWeek = async () => {
    const prevKey = shiftWeekKey(selectedWeekKey, -1);
    const prevMenu = weeklyMenus.find((m) => m.weekKey === prevKey);
    if (!prevMenu) {
      showMsg('No hay un menú guardado en la semana anterior para copiar.');
      return;
    }
    const cloned = structuredClone(prevMenu.days);
    for (const dk of DAY_KEYS) {
      for (const mk of ['desayuno', 'comida', 'cena'] as const) {
        cloned[dk][mk].prepared = false;
        cloned[dk][mk].consumed = false;
      }
    }
    await updateDays(cloned);
    showMsg(`Se copió el menú de ${prevKey} a esta semana.`);
  };

  const updateSlot = async (
    dayKey: DayKey,
    mealKey: 'desayuno' | 'comida' | 'cena',
    patch: Partial<MealSlotState>
  ) => {
    const nextDays = structuredClone(currentMenu.days);
    nextDays[dayKey][mealKey] = { ...nextDays[dayKey][mealKey], ...patch };
    await updateDays(nextDays);
  };

  const handleConfirmSwap = async (newRecipe: Recipe) => {
    if (!swapTarget || !profile) return;
    const oldRecipe = getRecipeById(currentMenu.days[swapTarget.day][swapTarget.slotKey].recipeId);
    await updateSlot(swapTarget.day, swapTarget.slotKey, {
      recipeId: newRecipe.id,
      prepared: false,
      consumed: false,
    });
    if (swapReason === 'No me gusta') {
      const nextDisliked = Array.from(new Set([...profile.dislikedFoods, oldRecipe.name]));
      await saveProfile({ dislikedFoods: nextDisliked });
    }
    setSwapTarget(null);
    showMsg(
      `Platillo cambiado a "${newRecipe.name}". Lista de compras, presupuesto y plan de preparación actualizados automáticamente.`
    );
  };

  const weeklyStats = useMemo(() => {
    let totalCost = 0;
    let totalMeals = 0;
    let consumedMeals = 0;
    for (const dk of DAY_KEYS) {
      const d = currentMenu.days[dk];
      if (!d) continue;
      for (const mk of ['desayuno', 'comida', 'cena'] as const) {
        const s = d[mk];
        const r = getRecipeById(s.recipeId);
        totalCost += r.estimatedCostMxn * (s.portions || 1);
        totalMeals += 1;
        if (s.consumed) consumedMeals += 1;
      }
    }
    return { totalCost: Math.round(totalCost), totalMeals, consumedMeals };
  }, [currentMenu]);

  if (!profile) return null;

  const dayData = currentMenu.days[activeDay];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Menú semanal inteligente
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Recetas mexicanas sencillas para 1 persona · Estimaciones nutricionales aproximadas · Sincronizado con tus compras.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => void updateDays(currentMenu.days, !currentMenu.isFavorite)}
            className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
              currentMenu.isFavorite
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Star className={`w-4 h-4 ${currentMenu.isFavorite ? 'fill-current' : ''}`} />
            <span>{currentMenu.isFavorite ? 'Menú favorito' : 'Guardar favorito'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopyPreviousWeek()}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
          >
            <Copy className="w-4 h-4" />
            <span>Copiar anterior</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={() => exportWeeklyMenuPDF(currentMenu)}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRegenerateWeek()}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Regenerar semana</span>
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
          {toast}
        </div>
      )}

      {/* Week Navigation + Budget Summary */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedWeekKey((k) => shiftWeekKey(k, -1))}
            aria-label="Semana anterior"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="px-2 min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white">{formatWeekLabel(selectedWeekKey)}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {getWeekRelativeLabel(selectedWeekKey)} · {formatWeekFullSpan(selectedWeekKey)}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
              <button
                type="button"
                onClick={() => setSelectedWeekKey(getISOWeekKey())}
                className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                Semana actual
              </button>
              <span className="text-xs text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setSelectedWeekKey(shiftWeekKey(getISOWeekKey(), 1))}
                className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap"
              >
                Próxima semana
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedWeekKey((k) => shiftWeekKey(k, 1))}
            aria-label="Semana siguiente"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs tabular-nums">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Costo semanal estimado: </span>
            <strong
              className={
                weeklyStats.totalCost <= profile.weeklyFoodBudgetMxn
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-orange-600 dark:text-orange-400'
              }
            >
              ${weeklyStats.totalCost} MXN
            </strong>
            <span className="text-slate-400"> / ${profile.weeklyFoodBudgetMxn} MXN</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Cumplimiento: </span>
            <strong className="text-slate-900 dark:text-white">
              {weeklyStats.consumedMeals}/{weeklyStats.totalMeals} comidas
            </strong>
          </div>
        </div>
      </div>

      {/* Recipe Quick Filters */}
      <div className="flex flex-wrap items-center gap-2 no-print">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Filtros al regenerar o sustituir:</span>
        {FILTER_TAGS.map((tag) => {
          const active = activeTags.includes(tag.id);
          return (
            <button
              key={tag.id}
              type="button"
              onClick={() =>
                setActiveTags((prev) =>
                  prev.includes(tag.id) ? prev.filter((t) => t !== tag.id) : [...prev, tag.id]
                )
              }
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium transition-colors ${
                active
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              {tag.label}
            </button>
          );
        })}
      </div>

      {/* Day Selector Bar */}
      <div className="grid grid-cols-7 gap-1.5 overflow-x-auto pb-1">
        {DAY_KEYS.map((dk) => {
          const dayDate = formatDayDateInWeek(selectedWeekKey, dk);
          return (
            <button
              key={dk}
              type="button"
              onClick={() => setActiveDay(dk)}
              className={`min-h-[50px] px-2 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap flex flex-col items-center justify-center ${
                activeDay === dk
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
              }`}
            >
              <span className="hidden sm:inline">{DAY_LABELS[dk]}</span>
              <span className="sm:hidden">{DAY_LABELS[dk].slice(0, 3)}</span>
              <span
                className={`text-[10px] font-normal mt-0.5 tabular-nums ${
                  activeDay === dk ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {dayDate.short}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Day Meals */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
            {formatDayDateInWeek(selectedWeekKey, activeDay).full}
          </h2>
          <button
            type="button"
            onClick={() => void handleRegenerateDay(activeDay)}
            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 no-print"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Cambiar todo el día</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {(
            [
              ['desayuno', 'Desayuno', profile.mealTimes.breakfast],
              ['comida', 'Comida', profile.mealTimes.lunch],
              ['cena', 'Cena', profile.mealTimes.dinner],
            ] as const
          ).map(([mealKey, label, mealTime]) => {
            const slot = dayData[mealKey];
            const recipe = getRecipeById(slot.recipeId);
            const scaledKcal = Math.round(recipe.approxNutrition.kcal * (slot.portions || 1));
            const scaledCost = Math.round(recipe.estimatedCostMxn * (slot.portions || 1));

            return (
              <article
                key={mealKey}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <FoodVisual
                    src={recipe.imageUrl}
                    alt={recipe.name}
                    accentColor={recipe.accentColor}
                    className="w-full h-40"
                  />
                  <div className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {label} · {mealTime}
                      </span>
                      <button
                        type="button"
                        onClick={() => void updateSlot(activeDay, mealKey, { locked: !slot.locked })}
                        title={slot.locked ? 'Desbloquear platillo' : 'Bloquear platillo favorito'}
                        className={`min-h-[32px] px-2 rounded-lg text-xs font-medium flex items-center gap-1 ${
                          slot.locked
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                        }`}
                      >
                        {slot.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        <span>{slot.locked ? 'Fijo' : 'Fijar'}</span>
                      </button>
                    </div>

                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-white leading-snug">
                      {recipe.name}
                    </h3>

                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {recipe.prepMinutes + recipe.cookMinutes} min · {recipe.difficulty} · ~{scaledKcal} kcal · ~${scaledCost} MXN
                    </p>

                    {/* Portion adjuster */}
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-slate-500">Porciones:</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void updateSlot(activeDay, mealKey, {
                              portions: Math.max(0.5, Number(((slot.portions || 1) - 0.5).toFixed(1))),
                            })
                          }
                          className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold"
                        >
                          -
                        </button>
                        <span className="tabular-nums font-semibold w-8 text-center">{slot.portions || 1}</span>
                        <button
                          type="button"
                          onClick={() =>
                            void updateSlot(activeDay, mealKey, {
                              portions: Math.min(4, Number(((slot.portions || 1) + 0.5).toFixed(1))),
                            })
                          }
                          className="w-7 h-7 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center font-bold"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 no-print">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void updateSlot(activeDay, mealKey, { prepared: !slot.prepared })}
                      className={`min-h-[38px] rounded-xl border text-xs font-medium flex items-center justify-center gap-1 transition-colors ${
                        slot.prepared
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Preparado</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateSlot(activeDay, mealKey, { consumed: !slot.consumed })}
                      className={`min-h-[38px] rounded-xl border text-xs font-medium flex items-center justify-center gap-1 transition-colors ${
                        slot.consumed
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Consumido</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenRecipe(recipe.id, false, 'receta')}
                      className="min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <ChefHat className="w-3.5 h-3.5" />
                      <span>Ver receta</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenRecipe(recipe.id, false, 'video')}
                      className="min-h-[40px] rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      <span>Ver video</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSwapReason(SWAP_REASONS[0]);
                      setSwapTarget({ day: activeDay, slotKey: mealKey });
                    }}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>Cambiar platillo</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {/* Optional Snack & Recommended Drinks */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Colación opcional</p>
              <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                {dayData.colacion ? getRecipeById(dayData.colacion.recipeId).name : 'Manzana con almendras naturales'}
              </p>
            </div>
            {dayData.colacion && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onOpenRecipe(dayData.colacion!.recipeId, false, 'video')}
                  className="min-h-[38px] px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  Video
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRecipe(dayData.colacion!.recipeId, false, 'receta')}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Ver preparación
                </button>
              </div>
            )}
          </div>
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">Bebidas recomendadas del día</p>
            <p className="text-sm text-slate-700 dark:text-slate-200 mt-0.5">{dayData.bebidas}</p>
          </div>
        </div>
      </div>

      {/* Compact Full-Week Overview Table */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
            Resumen completo de lunes a domingo
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 text-left">
                <th className="py-2.5 px-4 font-semibold">Día</th>
                <th className="py-2.5 px-4 font-semibold">Desayuno</th>
                <th className="py-2.5 px-4 font-semibold">Comida</th>
                <th className="py-2.5 px-4 font-semibold">Cena</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {DAY_KEYS.map((dk) => {
                const d = currentMenu.days[dk];
                return (
                  <tr
                    key={dk}
                    onClick={() => setActiveDay(dk)}
                    className={`cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      activeDay === dk ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">{DAY_LABELS[dk]}</td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{getRecipeById(d.desayuno.recipeId).name}</td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{getRecipeById(d.comida.recipeId).name}</td>
                    <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{getRecipeById(d.cena.recipeId).name}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cambiar platillo Modal */}
      {swapTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  Cambiar platillo · {DAY_LABELS[swapTarget.day]} ({swapTarget.slotKey})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Solo cambiaremos este tiempo de comida y actualizaremos automáticamente tus compras y preparación.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwapTarget(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">¿Por qué deseas cambiar este platillo?</p>
              <div className="flex flex-wrap gap-2">
                {SWAP_REASONS.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    onClick={() => setSwapReason(reason)}
                    className={`min-h-[36px] px-3 rounded-xl border text-xs font-medium ${
                      swapReason === reason
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {reason}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pickAlternativePool(
                swapTarget.slotKey,
                currentMenu.days[swapTarget.day][swapTarget.slotKey].recipeId
              )
                .slice(0, 6)
                .map((alt) => (
                  <div
                    key={alt.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      <FoodVisual src={alt.imageUrl} alt={alt.name} accentColor={alt.accentColor} className="w-full h-32" />
                      <div className="p-4 space-y-2">
                        <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">{alt.name}</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {alt.prepMinutes + alt.cookMinutes} min · {alt.difficulty} · {alt.portions} porc. · ~${alt.estimatedCostMxn} MXN · ~{alt.approxNutrition.kcal} kcal
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          Ingredientes: {alt.ingredients.map((i) => i.name).join(', ')}
                        </p>
                      </div>
                    </div>
                    <div className="p-3 pt-0">
                      <button
                        type="button"
                        onClick={() => void handleConfirmSwap(alt)}
                        className="w-full min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Elegir este platillo
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
