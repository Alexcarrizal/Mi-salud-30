import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChefHat,
  Clock,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Search,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Thermometer,
  CalendarClock,
  UtensilsCrossed,
  PlayCircle,
  Video,
} from 'lucide-react';
import { RECIPES_CATALOG, getRecipeById } from '../data/recipesCatalog';
import { Recipe, RecipeTag } from '../types/health';
import { useHealth } from '../context/HealthContext';
import { FoodVisual } from '../components/FoodVisual';
import { RecipeVideoPlayer } from '../components/RecipeVideoPlayer';
import { generateMealPrepPlan, getISOWeekKey, playSoftAlertTone } from '../lib/healthUtils';

interface RecipesModuleProps {
  initialRecipeId?: string | null;
  autoStartCooking?: boolean;
  initialDetailTab?: 'receta' | 'video';
  onClearInitialRecipe?: () => void;
}

const FILTER_OPTIONS: { key: 'todos' | RecipeTag; label: string }[] = [
  { key: 'todos', label: 'Todas' },
  { key: 'sin_cocinar', label: 'Sin cocinar' },
  { key: 'menos_5', label: '< 5 min' },
  { key: 'menos_10', label: '< 10 min' },
  { key: 'menos_20', label: '< 20 min' },
  { key: 'solo_microondas', label: 'Solo microondas' },
  { key: 'solo_sarten', label: 'Solo sartén' },
  { key: 'freidora_aire', label: 'Freidora de aire' },
  { key: 'economica', label: 'Económica' },
  { key: 'principiantes', label: 'Principiantes' },
];

export const RecipesModule: React.FC<RecipesModuleProps> = ({
  initialRecipeId,
  autoStartCooking,
  initialDetailTab = 'receta',
  onClearInitialRecipe,
}) => {
  const { weeklyMenus } = useHealth();
  const [activeTab, setActiveTab] = useState<'recetario' | 'preparacion'>('recetario');
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState<'todos' | RecipeTag>('todos');
  const [mealFilter, setMealFilter] = useState<'todos' | 'desayuno' | 'comida' | 'cena' | 'colacion'>('todos');
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const [detailTab, setDetailTab] = useState<'receta' | 'video'>('receta');
  const [expandedPrepVideoKey, setExpandedPrepVideoKey] = useState<string | null>(null);

  // Modo cocina state
  const [cookingRecipe, setCookingRecipe] = useState<Recipe | null>(null);
  const [showCookingVideo, setShowCookingVideo] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [timerSeconds, setTimerSeconds] = useState<number | null>(null);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerFinished, setTimerFinished] = useState(false);
  const timerRef = useRef<number | null>(null);

  const openRecipeDetail = (recipe: Recipe, initialTab: 'receta' | 'video' = 'receta') => {
    setDetailTab(initialTab);
    setSelectedRecipe(recipe);
  };

  // Sync external deep link from Dashboard / WeeklyMenu
  useEffect(() => {
    if (!initialRecipeId) return;
    const found = getRecipeById(initialRecipeId);
    setActiveTab('recetario');
    setDetailTab(initialDetailTab);
    setSelectedRecipe(found);
    if (autoStartCooking) {
      startCookingMode(found, initialDetailTab === 'video');
    }
    onClearInitialRecipe?.();
  }, [initialRecipeId, autoStartCooking, initialDetailTab, onClearInitialRecipe]);

  const currentWeekMenu = useMemo(() => {
    const wk = getISOWeekKey();
    return weeklyMenus.find((m) => m.weekKey === wk) || weeklyMenus[0];
  }, [weeklyMenus]);

  const prepSessions = useMemo(() => generateMealPrepPlan(currentWeekMenu), [currentWeekMenu]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return RECIPES_CATALOG.filter((r) => {
      if (tagFilter !== 'todos' && !r.tags.includes(tagFilter)) return false;
      if (mealFilter !== 'todos' && !r.mealTypes.includes(mealFilter)) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(q)) ||
        r.utensils.some((u) => u.toLowerCase().includes(q))
      );
    });
  }, [search, tagFilter, mealFilter]);

  const speakStep = (text: string) => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'es-MX';
      utter.rate = 0.96;
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech API unavailable
    }
  };

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };

  const startCookingMode = (recipe: Recipe, openWithVideo = false) => {
    setCookingRecipe(recipe);
    setShowCookingVideo(openWithVideo);
    setStepIdx(0);
    setTimerRunning(false);
    setTimerFinished(false);
    const firstStep = recipe.steps[0];
    setTimerSeconds(firstStep?.timerSeconds ?? null);
    if (firstStep && !openWithVideo) {
      speakStep(`Paso 1. ${firstStep.title}. ${firstStep.instruction}`);
    }
  };

  const closeCookingMode = () => {
    stopSpeech();
    setCookingRecipe(null);
    setShowCookingVideo(false);
    setTimerRunning(false);
    setTimerSeconds(null);
    setTimerFinished(false);
  };

  const goToStep = (nextIndex: number) => {
    if (!cookingRecipe) return;
    const clamped = Math.max(0, Math.min(cookingRecipe.steps.length - 1, nextIndex));
    setStepIdx(clamped);
    setTimerRunning(false);
    setTimerFinished(false);
    const st = cookingRecipe.steps[clamped];
    setTimerSeconds(st?.timerSeconds ?? null);
    if (st) {
      speakStep(`Paso ${st.stepNumber}. ${st.title}. ${st.instruction}`);
    }
  };

  // Timer tick effect
  useEffect(() => {
    if (!timerRunning || timerSeconds === null) return;
    if (timerSeconds <= 0) {
      setTimerRunning(false);
      setTimerFinished(true);
      playSoftAlertTone();
      return;
    }
    timerRef.current = window.setTimeout(() => {
      setTimerSeconds((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [timerRunning, timerSeconds]);

  // Cleanup speech on unmount
  useEffect(() => {
    return () => stopSpeech();
  }, []);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const currentStep = cookingRecipe?.steps[stepIdx];

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Recetario y preparación
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Recetas claras para principiantes · Videos de preparación y modo cocina paso a paso con voz y temporizador
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('recetario')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'recetario'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Recetas ({RECIPES_CATALOG.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preparacion')}
            className={`min-h-[40px] px-4 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'preparacion'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Preparación anticipada
          </button>
        </div>
      </div>

      {activeTab === 'recetario' ? (
        <>
          {/* Search & Filters */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por platillo, ingrediente o utensilio (ej. avena, atún, sartén)..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <select
                value={mealFilter}
                onChange={(e) => setMealFilter(e.target.value as typeof mealFilter)}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-sm text-slate-800 dark:text-slate-200"
              >
                <option value="todos">Todos los tiempos</option>
                <option value="desayuno">Desayunos</option>
                <option value="comida">Comidas</option>
                <option value="cena">Cenas</option>
                <option value="colacion">Colaciones</option>
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setTagFilter(opt.key)}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border transition-colors ${
                    tagFilter === opt.key
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Recipe Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredRecipes.map((r) => {
              const totalTime = r.prepMinutes + r.cookMinutes;
              return (
                <div
                  key={r.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col"
                >
                  <FoodVisual
                    src={r.imageUrl}
                    alt={r.name}
                    accentColor={r.accentColor}
                    className="w-full h-40"
                  />
                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                        {r.mealTypes.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(' · ')}
                      </p>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
                        {r.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {totalTime} min · {r.difficulty} · {r.portions} porción · ~${r.estimatedCostMxn} MXN
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        Aprox. {r.approxNutrition.kcal} kcal · {r.approxNutrition.proteinG} g prot · {r.approxNutrition.fiberG} g fibra
                      </p>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => openRecipeDetail(r, 'receta')}
                        className="flex-1 min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        Ver receta
                      </button>
                      <button
                        type="button"
                        onClick={() => openRecipeDetail(r, 'video')}
                        className="min-h-[42px] px-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-medium text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50 inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <PlayCircle className="w-4 h-4" />
                        Video
                      </button>
                      <button
                        type="button"
                        onClick={() => startCookingMode(r)}
                        className="flex-1 min-h-[42px] px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <ChefHat className="w-4 h-4" />
                        Comenzar
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredRecipes.length === 0 && (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No encontramos recetas con ese filtro. Prueba limpiar la búsqueda o cambiar la categoría.
              </p>
            </div>
          )}
        </>
      ) : (
        /* Preparación anticipada semanal */
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <CalendarClock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Plan automático de preparación anticipada
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Basado en tu menú semanal activo ({currentWeekMenu?.label || 'Semana actual'}). Preparar en dos sesiones cortas (Domingo y Miércoles) reduce el tiempo diario en la cocina a menos de 10 minutos y evita desperdicio de alimentos.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {prepSessions.map((session) => (
              <div
                key={session.dayLabel}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div>
                  <h4 className="text-base font-semibold text-slate-900 dark:text-white">{session.dayLabel}</h4>
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">{session.focus}</p>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {session.tasks.map((task, i) => {
                    const taskKey = `${session.dayLabel}__${i}`;
                    const isVideoOpen = expandedPrepVideoKey === taskKey;
                    const videoQuery = `cómo ${task.title.replace(/\([^)]*\)/g, '').slice(0, 75)}`;
                    return (
                      <div key={i} className="py-3 first:pt-0 last:pb-0 space-y-2.5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white">{task.title}</p>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              Conservación: {task.storage} · Duración: {task.duration}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setExpandedPrepVideoKey(isVideoOpen ? null : taskKey)}
                            className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors ${
                              isVideoOpen
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/50'
                            }`}
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>{isVideoOpen ? 'Ocultar video' : 'Ver video'}</span>
                          </button>
                        </div>
                        {isVideoOpen && (
                          <RecipeVideoPlayer query={videoQuery} title={task.title} compact />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400">
            Consejo de seguridad alimentaria: enfría los alimentos cocidos antes de taparlos herméticamente, refrigera en menos de 2 horas y recalienta solo la porción que vas a consumir.
          </div>
        </div>
      )}

      {/* Recipe Detail Modal */}
      {selectedRecipe && !cookingRecipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="relative">
              <FoodVisual
                src={selectedRecipe.imageUrl}
                alt={selectedRecipe.name}
                accentColor={selectedRecipe.accentColor}
                className="w-full h-48 sm:h-56"
              />
              {detailTab === 'receta' && (
                <button
                  type="button"
                  onClick={() => setDetailTab('video')}
                  className="absolute bottom-3 left-3 min-h-[38px] px-3.5 rounded-xl bg-slate-900/80 hover:bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-xs transition-colors"
                >
                  <PlayCircle className="w-4 h-4 text-emerald-400" />
                  Ver video de preparación
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedRecipe(null)}
                aria-label="Cerrar receta"
                className="absolute top-3 right-3 w-10 h-10 rounded-full bg-slate-900/75 text-white flex items-center justify-center hover:bg-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white">{selectedRecipe.name}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
                    Preparación: {selectedRecipe.prepMinutes} min · Cocción: {selectedRecipe.cookMinutes} min · {selectedRecipe.difficulty} · {selectedRecipe.portions} porción · Est. ${selectedRecipe.estimatedCostMxn} MXN
                  </p>
                </div>
                <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 p-1 shrink-0 self-start">
                  <button
                    type="button"
                    onClick={() => setDetailTab('receta')}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      detailTab === 'receta'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Receta y pasos
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('video')}
                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                      detailTab === 'video'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Video className="w-3.5 h-3.5" />
                    Video de preparación
                  </button>
                </div>
              </div>

              {detailTab === 'video' && (
                <RecipeVideoPlayer query={selectedRecipe.name} title={selectedRecipe.name} />
              )}

              {detailTab === 'receta' && (
              <>

              {/* Approximate nutrition bar */}
              <div className="grid grid-cols-5 gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 p-3 text-center tabular-nums">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Energía</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{selectedRecipe.approxNutrition.kcal} kcal</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Proteína</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{selectedRecipe.approxNutrition.proteinG} g</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Carbos</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{selectedRecipe.approxNutrition.carbsG} g</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Grasa</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{selectedRecipe.approxNutrition.fatG} g</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Fibra</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{selectedRecipe.approxNutrition.fiberG} g</p>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 -mt-3">
                Valores nutricionales aproximados por porción.
              </p>

              {/* Utensils & Ingredients */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <UtensilsCrossed className="w-4 h-4 text-emerald-600" />
                    Ingredientes exactos
                  </h4>
                  <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                    {selectedRecipe.ingredients.map((ing, i) => (
                      <li key={i} className="flex items-center justify-between gap-2 tabular-nums">
                        <span>{ing.name}</span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          {ing.quantity} {ing.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Utensilios necesarios</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {selectedRecipe.utensils.join(', ')}
                    </p>
                  </div>
                  {selectedRecipe.safeTempNote && (
                    <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <Thermometer className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{selectedRecipe.safeTempNote}</span>
                    </div>
                  )}
                  <div className="space-y-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Conservación
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{selectedRecipe.storageAdvice}</p>
                  </div>
                  {selectedRecipe.ingredientAlternatives.length > 0 && (
                    <div className="space-y-1">
                      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Alternativas prácticas
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {selectedRecipe.ingredientAlternatives.join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Steps overview */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Pasos de preparación</h4>
                  <button
                    type="button"
                    onClick={() => setDetailTab('video')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    <PlayCircle className="w-3.5 h-3.5" />
                    Ver en video
                  </button>
                </div>
                <ol className="space-y-2.5">
                  {selectedRecipe.steps.map((s) => (
                    <li
                      key={s.stepNumber}
                      className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {s.stepNumber}. {s.title}
                        </span>
                        {s.timerSeconds && (
                          <span className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {Math.round(s.timerSeconds / 60)} min
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{s.instruction}</p>
                      {s.safetyTip && (
                        <p className="text-xs text-amber-700 dark:text-amber-300 mt-1.5">
                          Seguridad: {s.safetyTip}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
              </>
              )}
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setDetailTab((t) => (t === 'video' ? 'receta' : 'video'))}
                className={`min-h-[44px] px-4 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors ${
                  detailTab === 'video'
                    ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                }`}
              >
                <PlayCircle className="w-4 h-4" />
                {detailTab === 'video' ? 'Ver ingredientes y pasos' : 'Ver video'}
              </button>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={() => setSelectedRecipe(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => startCookingMode(selectedRecipe)}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-semibold text-white inline-flex items-center gap-2"
                >
                  <ChefHat className="w-4 h-4" />
                  Comenzar preparación
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Modo Cocina */}
      {cookingRecipe && currentStep && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6 max-h-[94vh] overflow-y-auto">
            {/* Top bar */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  Modo cocina · Paso {stepIdx + 1} de {cookingRecipe.steps.length}
                </p>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                  {cookingRecipe.name}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !showCookingVideo;
                    setShowCookingVideo(next);
                    if (next) stopSpeech();
                  }}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    showCookingVideo
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                  }`}
                >
                  <Video className="w-4 h-4" />
                  <span>{showCookingVideo ? 'Ocultar video' : 'Ver video'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceEnabled;
                    setVoiceEnabled(next);
                    if (!next) stopSpeech();
                    else speakStep(`Paso ${currentStep.stepNumber}. ${currentStep.title}. ${currentStep.instruction}`);
                  }}
                  title={voiceEnabled ? 'Silenciar voz' : 'Activar lectura en voz alta'}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {voiceEnabled ? <Volume2 className="w-5 h-5 text-emerald-600" /> : <VolumeX className="w-5 h-5" />}
                </button>
                <button
                  type="button"
                  onClick={closeCookingMode}
                  aria-label="Salir de modo cocina"
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Step progress bar */}
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${((stepIdx + 1) / cookingRecipe.steps.length) * 100}%` }}
              />
            </div>

            {/* Optional inline preparation video */}
            {showCookingVideo && (
              <RecipeVideoPlayer query={cookingRecipe.name} title={cookingRecipe.name} compact />
            )}

            {/* Big readable instruction */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-6 space-y-3">
              <h4 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
                {currentStep.stepNumber}. {currentStep.title}
              </h4>
              <p className="text-base sm:text-lg text-slate-700 dark:text-slate-200 leading-relaxed">
                {currentStep.instruction}
              </p>
              {currentStep.safetyTip && (
                <div className="pt-2 flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
                  <Flame className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{currentStep.safetyTip}</span>
                </div>
              )}
              <button
                type="button"
                onClick={() => speakStep(`Paso ${currentStep.stepNumber}. ${currentStep.title}. ${currentStep.instruction}`)}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                <Volume2 className="w-4 h-4" />
                Repetir paso en voz alta
              </button>
            </div>

            {/* Optional interactive countdown timer */}
            {timerSeconds !== null && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Temporizador del paso</p>
                  <p className="text-4xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {formatTimer(timerSeconds)}
                  </p>
                  {timerFinished && (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-1">
                      Tiempo cumplido. Revisa tu preparación y avanza al siguiente paso.
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTimerFinished(false);
                      setTimerRunning((r) => !r);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium inline-flex items-center gap-1.5"
                  >
                    {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {timerRunning ? 'Pausar' : 'Iniciar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setTimerFinished(false);
                      setTimerSeconds(currentStep.timerSeconds ?? 60);
                    }}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Reiniciar
                  </button>
                </div>
              </div>
            )}

            {/* Navigation buttons */}
            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={stepIdx === 0}
                onClick={() => goToStep(stepIdx - 1)}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                Anterior
              </button>

              {stepIdx < cookingRecipe.steps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => goToStep(stepIdx + 1)}
                  className="min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-semibold text-white inline-flex items-center gap-1.5"
                >
                  Siguiente paso
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={closeCookingMode}
                  className="min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-sm font-semibold text-white inline-flex items-center gap-2"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  Finalizar preparación
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
