import React, { useMemo, useState } from 'react';
import {
  Camera,
  Heart,
  Plus,
  Search,
  Sparkles,
  ThumbsDown,
  X,
} from 'lucide-react';
import { FOOD_CATALOG } from '../data/foodCatalog';
import { useHealth } from '../context/HealthContext';
import { FoodCategoryColor, FoodItem } from '../types/health';
import { FoodVisual } from '../components/FoodVisual';
import { authedFetch } from '../lib/apiClient';
import { RECIPES_CATALOG } from '../data/recipesCatalog';
import { DAY_KEYS, DAY_LABELS, formatWeekLabel, getISOWeekKey } from '../lib/healthUtils';
import { INITIAL_WEEKLY_MENU_DAYS } from '../data/initialClinicalData';

interface FoodCheckResult {
  foodName: string;
  verdict: 'recomendado' | 'moderacion' | 'limitar';
  suitableRegularly: string;
  reasonablePortion: string;
  aspectsToModerate: string;
  relationToGoals: string;
  healthyAlternatives: string[];
  nutritionNote: string;
}

export const FoodGuideModule: React.FC = () => {
  const { profile, labReports, weeklyMenus, saveProfile, saveWeeklyMenu } = useHealth();
  const [search, setSearch] = useState('');
  const [filterColor, setFilterColor] = useState<'todos' | FoodCategoryColor | 'favoritos'>('todos');
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [addToMenuFood, setAddToMenuFood] = useState<FoodItem | null>(null);
  const [selectedDay, setSelectedDay] = useState<(typeof DAY_KEYS)[number]>('lunes');
  const [selectedMealType, setSelectedMealType] = useState<'desayuno' | 'comida' | 'cena'>('comida');
  const [toast, setToast] = useState('');

  // "¿Puedo comer esto?" AI state
  const [checkQuery, setCheckQuery] = useState('');
  const [labelPreview, setLabelPreview] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<FoodCheckResult | null>(null);
  const [checkError, setCheckError] = useState('');

  const filteredFoods = useMemo(() => {
    const q = search.toLowerCase().trim();
    const favs = new Set((profile?.favoriteFoods || []).map((f) => f.toLowerCase()));
    return FOOD_CATALOG.filter((item) => {
      if (filterColor === 'favoritos' && !favs.has(item.name.toLowerCase())) return false;
      if (filterColor !== 'todos' && filterColor !== 'favoritos' && item.categoryColor !== filterColor) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        item.benefits.toLowerCase().includes(q)
      );
    });
  }, [search, filterColor, profile?.favoriteFoods]);

  if (!profile) return null;

  const isFavorite = (name: string) =>
    profile.favoriteFoods.some((f) => f.toLowerCase() === name.toLowerCase());
  const isDisliked = (name: string) =>
    profile.dislikedFoods.some((f) => f.toLowerCase() === name.toLowerCase());

  const toggleFavorite = async (name: string) => {
    const next = isFavorite(name)
      ? profile.favoriteFoods.filter((f) => f.toLowerCase() !== name.toLowerCase())
      : [...profile.favoriteFoods, name];
    await saveProfile({ favoriteFoods: next });
  };

  const toggleDisliked = async (name: string) => {
    const next = isDisliked(name)
      ? profile.dislikedFoods.filter((f) => f.toLowerCase() !== name.toLowerCase())
      : [...profile.dislikedFoods, name];
    await saveProfile({ dislikedFoods: next });
    setToast(
      !isDisliked(name)
        ? `"${name}" se evitará en futuros menús generados.`
        : `"${name}" volvió a estar disponible para tus menús.`
    );
    setTimeout(() => setToast(''), 3500);
  };

  const handleUploadLabel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setCheckError('Usa una fotografía JPG, PNG o WebP de la etiqueta nutricional.');
      return;
    }
    const base64 = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        resolve(res.includes(',') ? res.split(',')[1] : res);
      };
      reader.readAsDataURL(file);
    });
    setLabelPreview({ base64, mimeType: file.type, name: file.name });
    setCheckError('');
    e.target.value = '';
  };

  const handleFoodCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkQuery.trim() && !labelPreview) return;
    setChecking(true);
    setCheckError('');
    setCheckResult(null);
    try {
      const clinicalSummary = profile.aiClinicalConsent
        ? labReports
            .flatMap((r) => r.indicators.filter((i) => i.status !== 'dentro_rango'))
            .map((i) => `${i.name}: ${i.numericValue ?? i.textValue} ${i.unit}`)
            .join('; ')
        : undefined;

      const resp = await authedFetch('/api/ai/food-check', {
        method: 'POST',
        body: JSON.stringify({
          query: checkQuery.trim(),
          imageBase64: labelPreview?.base64,
          mimeType: labelPreview?.mimeType,
          includeClinicalData: profile.aiClinicalConsent,
          profileSummary: `Hombre ${profile.age} años, peso ${profile.currentWeightKg} kg, meta ${profile.firstGoalWeightKg} kg, alergias: ${profile.allergies.join(', ') || 'ninguna'}, restricciones: ${profile.medicalRestrictions.join(', ') || 'evitar alcohol por GGT y exceso de sal'}.`,
          clinicalSummary,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'No se pudo evaluar el alimento.');
      setCheckResult(data.result);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : 'Error al consultar la IA.');
    } finally {
      setChecking(false);
    }
  };

  const handleAddFoodToMenu = async () => {
    if (!addToMenuFood) return;
    const weekKey = getISOWeekKey();
    const existing = weeklyMenus.find((m) => m.weekKey === weekKey);
    const days = structuredClone(existing?.days || INITIAL_WEEKLY_MENU_DAYS);
    const matchedRecipe =
      RECIPES_CATALOG.find(
        (r) =>
          r.mealTypes.includes(selectedMealType) &&
          (r.name.toLowerCase().includes(addToMenuFood.name.toLowerCase().split(' ')[0]) ||
            r.ingredients.some((i) => i.name.toLowerCase().includes(addToMenuFood.name.toLowerCase().split(' ')[0])))
      ) || RECIPES_CATALOG.find((r) => r.mealTypes.includes(selectedMealType)) || RECIPES_CATALOG[0];

    days[selectedDay][selectedMealType] = {
      recipeId: matchedRecipe.id,
      portions: 1,
      locked: false,
      prepared: false,
      consumed: false,
    };

    await saveWeeklyMenu({
      weekKey,
      label: existing?.label || formatWeekLabel(weekKey),
      isFavorite: existing?.isFavorite ?? false,
      days,
    });
    setAddToMenuFood(null);
    setToast(`Se agregó "${matchedRecipe.name}" al ${DAY_LABELS[selectedDay]} (${selectedMealType}).`);
    setTimeout(() => setToast(''), 4000);
  };

  const colorMeta = (c: FoodCategoryColor) => {
    if (c === 'verde') return { label: 'Recomendado habitualmente', cls: 'text-emerald-700 dark:text-emerald-400' };
    if (c === 'amarillo') return { label: 'Consumir con moderación', cls: 'text-amber-700 dark:text-amber-400' };
    return { label: 'Limitar o evitar según metas', cls: 'text-red-700 dark:text-red-400' };
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
          Guía inteligente de alimentos
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Catálogo práctico para México. Ningún alimento se presenta como prohibido salvo alergia o restricción médica confirmada.
        </p>
      </div>

      {toast && (
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-sm text-emerald-800 dark:text-emerald-200">
          {toast}
        </div>
      )}

      {/* ¿Puedo comer esto? AI Analyzer */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <span>¿Puedo comer esto?</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Escribe cualquier alimento, platillo mexicano o producto, o sube una foto de su etiqueta nutricional.
            </p>
          </div>
          {!profile.aiClinicalConsent && (
            <button
              type="button"
              onClick={() => void saveProfile({ aiClinicalConsent: true })}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
            >
              Autorizar contexto clínico
            </button>
          )}
        </div>

        <form onSubmit={handleFoodCheck} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={checkQuery}
            onChange={(e) => setCheckQuery(e.target.value)}
            placeholder="Ej. Tacos al pastor, chilaquiles verdes, yogur griego con fruta, pan tostado..."
            className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <label className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap">
            <Camera className="w-4 h-4" />
            <span>{labelPreview ? 'Foto lista' : 'Foto etiqueta'}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleUploadLabel} className="hidden" />
          </label>
          <button
            type="submit"
            disabled={checking || (!checkQuery.trim() && !labelPreview)}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap"
          >
            {checking ? 'Analizando...' : 'Evaluar'}
          </button>
        </form>

        {labelPreview && (
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-lg">
            <span>Etiqueta adjunta: {labelPreview.name}</span>
            <button type="button" onClick={() => setLabelPreview(null)} className="text-red-600 font-medium">
              Quitar
            </button>
          </div>
        )}

        {checkError && <p className="text-xs text-red-600 dark:text-red-400">{checkError}</p>}

        {checkResult && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-bold text-slate-900 dark:text-white text-base">
                {checkResult.foodName}
              </h3>
              <span
                className={`text-xs font-semibold ${
                  checkResult.verdict === 'recomendado'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : checkResult.verdict === 'moderacion'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {checkResult.verdict === 'recomendado'
                  ? 'Opción adecuada habitualmente'
                  : checkResult.verdict === 'moderacion'
                  ? 'Consumir con moderación'
                  : 'Conviene limitar'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">¿Es adecuado habitualmente?</p>
                <p className="mt-0.5">{checkResult.suitableRegularly}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Porción razonable</p>
                <p className="mt-0.5">{checkResult.reasonablePortion}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Qué conviene moderar</p>
                <p className="mt-0.5">{checkResult.aspectsToModerate}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Relación con tus objetivos</p>
                <p className="mt-0.5">{checkResult.relationToGoals}</p>
              </div>
            </div>
            {checkResult.healthyAlternatives?.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold text-slate-900 dark:text-white">Alternativas prácticas: </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {checkResult.healthyAlternatives.join(' · ')}
                </span>
              </div>
            )}
            <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-700">
              {checkResult.nutritionNote}
            </p>
          </div>
        )}
      </section>

      {/* Search & Category Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar alimento o grupo (ej. nopales, atún, refresco)..."
            className="w-full min-h-[42px] pl-10 pr-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          {(
            [
              ['todos', `Todos (${FOOD_CATALOG.length})`],
              ['verde', 'Verde: Recomendados'],
              ['amarillo', 'Amarillo: Moderación'],
              ['rojo', 'Rojo: Limitar'],
              ['favoritos', 'Favoritos'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterColor(key)}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                filterColor === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Food Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredFoods.map((food) => {
          const meta = colorMeta(food.categoryColor);
          const fav = isFavorite(food.name);
          const dis = isDisliked(food.name);
          return (
            <article
              key={food.id}
              className={`rounded-2xl bg-white dark:bg-slate-900 border overflow-hidden flex flex-col justify-between transition-colors ${
                dis
                  ? 'border-slate-200/70 dark:border-slate-800 opacity-65'
                  : 'border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-700'
              }`}
            >
              <div>
                <button
                  type="button"
                  onClick={() => setSelectedFood(food)}
                  className="w-full text-left block"
                >
                  <FoodVisual
                    src={food.imageUrl}
                    alt={food.name}
                    accentColor={food.accentColor}
                    className="w-full h-36"
                  />
                  <div className="p-4 space-y-1.5">
                    <p className={`text-xs font-semibold ${meta.cls}`}>{meta.label}</p>
                    <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                      {food.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {food.group} · {food.portion}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 pt-1">
                      {food.reason}
                    </p>
                  </div>
                </button>
              </div>

              <div className="px-4 pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void toggleFavorite(food.name)}
                    aria-label="Favorito"
                    title="Agregar a favoritos"
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border transition-colors ${
                      fav
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${fav ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleDisliked(food.name)}
                    aria-label="No me gusta"
                    title="No me gusta (evitar en menús)"
                    className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border transition-colors ${
                      dis
                        ? 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800 text-red-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600'
                    }`}
                  >
                    <ThumbsDown className="w-4 h-4" />
                  </button>
                </div>
                {food.categoryColor !== 'rojo' ? (
                  <button
                    type="button"
                    onClick={() => setAddToMenuFood(food)}
                    className="min-h-[38px] px-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Al menú</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setSelectedFood(food)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Alternativas
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Food Detail Modal */}
      {selectedFood && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden my-8">
            <FoodVisual
              src={selectedFood.imageUrl}
              alt={selectedFood.name}
              accentColor={selectedFood.accentColor}
              className="w-full h-48"
            />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={`text-xs font-semibold ${colorMeta(selectedFood.categoryColor).cls}`}>
                    {colorMeta(selectedFood.categoryColor).label}
                  </p>
                  <h3 className="text-xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedFood.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedFood.group} · Porción orientativa: {selectedFood.portion}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFood(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 tabular-nums">
                <div>
                  <p className="text-[11px] text-slate-500">Energía aprox.</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{selectedFood.approxNutrition.kcal} kcal</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Proteína / Fibra</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedFood.approxNutrition.proteinG}g / {selectedFood.approxNutrition.fiberG}g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Sodio aprox.</p>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{selectedFood.approxNutrition.sodiumMg} mg</p>
                </div>
              </div>

              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                <p><strong className="text-slate-900 dark:text-white">Beneficios:</strong> {selectedFood.benefits}</p>
                <p><strong className="text-slate-900 dark:text-white">Motivo:</strong> {selectedFood.reason}</p>
                <p><strong className="text-slate-900 dark:text-white">Advertencias:</strong> {selectedFood.warnings}</p>
                <p><strong className="text-slate-900 dark:text-white">Alternativas saludables:</strong> {selectedFood.alternatives.join(' · ')}</p>
              </div>

              <p className="text-[11px] text-slate-400">
                Información nutricional aproximada por porción orientativa.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Add to Weekly Menu Modal */}
      {addToMenuFood && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white">
              Agregar "{addToMenuFood.name}" al menú semanal
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Elegiremos automáticamente una receta sencilla de esta semana que incluya este alimento y actualizaremos tu lista de compras.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Día</label>
                <select
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value as (typeof DAY_KEYS)[number])}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                >
                  {DAY_KEYS.map((dk) => (
                    <option key={dk} value={dk}>{DAY_LABELS[dk]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tiempo</label>
                <select
                  value={selectedMealType}
                  onChange={(e) => setSelectedMealType(e.target.value as 'desayuno' | 'comida' | 'cena')}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                >
                  <option value="desayuno">Desayuno</option>
                  <option value="comida">Comida</option>
                  <option value="cena">Cena</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAddToMenuFood(null)} className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm">
                Cancelar
              </button>
              <button type="button" onClick={() => void handleAddFoodToMenu()} className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
                Agregar al menú
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
