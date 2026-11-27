import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { AppliancesConfig } from '../types/health';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

const KITCHEN_TOOLS_OPTIONS = [
  'Sartén antiadherente',
  'Olla mediana',
  'Tabla y cuchillo',
  'Comal',
  'Colador',
  'Recipientes con tapa',
  'Termómetro de cocina',
  'Pelador de verduras',
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const { profile, saveProfile } = useHealth();
  const [allergiesText, setAllergiesText] = useState((profile?.allergies || []).join(', '));
  const [dislikedText, setDislikedText] = useState((profile?.dislikedFoods || []).join(', '));
  const [favoriteText, setFavoriteText] = useState((profile?.favoriteFoods || []).join(', '));
  const [restrictionsText, setRestrictionsText] = useState((profile?.medicalRestrictions || []).join(', '));
  const [weeklyBudget, setWeeklyBudget] = useState(profile?.weeklyFoodBudgetMxn || 900);
  const [workHours, setWorkHours] = useState(profile?.workHours || '09:00 - 18:00');
  const [wakeTime, setWakeTime] = useState(profile?.wakeTime || '07:00');
  const [sleepTime, setSleepTime] = useState(profile?.sleepTime || '23:00');
  const [breakfastTime, setBreakfastTime] = useState(profile?.mealTimes?.breakfast || '08:00');
  const [lunchTime, setLunchTime] = useState(profile?.mealTimes?.lunch || '14:00');
  const [dinnerTime, setDinnerTime] = useState(profile?.mealTimes?.dinner || '20:00');
  const [activityLevel, setActivityLevel] = useState(profile?.activityLevel || 'Principiante / Sedentario');
  const [tools, setTools] = useState<string[]>(profile?.kitchenTools || KITCHEN_TOOLS_OPTIONS.slice(0, 5));
  const [appliances, setAppliances] = useState<AppliancesConfig>(
    profile?.appliances || {
      refrigerator: true,
      freezer: true,
      microwave: true,
      stove: true,
      blender: true,
      airFryer: false,
    }
  );
  const [saving, setSaving] = useState(false);

  if (!open || !profile) return null;

  const parseCsv = (val: string) =>
    val
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 40);

  const toggleTool = (t: string) => {
    setTools((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveProfile({
        allergies: parseCsv(allergiesText),
        dislikedFoods: parseCsv(dislikedText),
        favoriteFoods: parseCsv(favoriteText),
        medicalRestrictions: parseCsv(restrictionsText),
        weeklyFoodBudgetMxn: Number(weeklyBudget) || 900,
        workHours,
        wakeTime,
        sleepTime,
        mealTimes: {
          breakfast: breakfastTime,
          lunch: lunchTime,
          dinner: dinnerTime,
          snack: profile.mealTimes.snack || '17:00',
        },
        activityLevel,
        kitchenTools: tools,
        appliances,
        onboardingCompleted: true,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-8 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Configuración inicial de tus hábitos y cocina
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Ya precargamos tu perfil base (50 años, 84 kg, 165 cm, IMC 30.85, metas 80 y 76 kg). Personaliza tus horarios, cocina y preferencias para adaptar tus menús e hidratación.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await saveProfile({ onboardingCompleted: true });
              onClose();
            }}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Alergias alimentarias (separadas por coma)
              </label>
              <input
                type="text"
                value={allergiesText}
                onChange={(e) => setAllergiesText(e.target.value)}
                placeholder="Ej. Mariscos, cacahuate (o dejar vacío)"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Alimentos que no te gustan
              </label>
              <input
                type="text"
                value={dislikedText}
                onChange={(e) => setDislikedText(e.target.value)}
                placeholder="Ej. Hígado, coliflor"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Alimentos favoritos
              </label>
              <input
                type="text"
                value={favoriteText}
                onChange={(e) => setFavoriteText(e.target.value)}
                placeholder="Ej. Pollo, aguacate, nopales, frijoles"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Restricciones médicas confirmadas
              </label>
              <input
                type="text"
                value={restrictionsText}
                onChange={(e) => setRestrictionsText(e.target.value)}
                placeholder="Ej. Sin alcohol por seguimiento de GGT"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Presupuesto semanal (MXN)
              </label>
              <input
                type="number"
                min={200}
                max={20000}
                value={weeklyBudget}
                onChange={(e) => setWeeklyBudget(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Horario de trabajo
              </label>
              <input
                type="text"
                value={workHours}
                onChange={(e) => setWorkHours(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Nivel de actividad física
              </label>
              <select
                value={activityLevel}
                onChange={(e) => setActivityLevel(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
              >
                <option>Principiante / Sedentario</option>
                <option>Ligero (1–2 días/sem)</option>
                <option>Moderado (3–5 días/sem)</option>
                <option>Activo (5+ días/sem)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Despertar</label>
              <input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Desayuno</label>
              <input type="time" value={breakfastTime} onChange={(e) => setBreakfastTime(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Comida</label>
              <input type="time" value={lunchTime} onChange={(e) => setLunchTime(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Cena</label>
              <input type="time" value={dinnerTime} onChange={(e) => setDinnerTime(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Dormir</label>
              <input type="time" value={sleepTime} onChange={(e) => setSleepTime(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Electrodomésticos disponibles</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {(
                [
                  ['refrigerator', 'Refrigerador'],
                  ['freezer', 'Congelador'],
                  ['microwave', 'Microondas'],
                  ['stove', 'Estufa'],
                  ['blender', 'Licuadora'],
                  ['airFryer', 'Freidora de aire'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAppliances((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className={`min-h-[42px] px-3 rounded-xl border text-sm font-medium flex items-center justify-between transition-colors ${
                    appliances[key]
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span>{label}</span>
                  {appliances[key] && <Check className="w-4 h-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Utensilios de cocina disponibles</p>
            <div className="flex flex-wrap gap-2">
              {KITCHEN_TOOLS_OPTIONS.map((tool) => {
                const active = tools.includes(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    onClick={() => toggleTool(tool)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors ${
                      active
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {tool}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={async () => {
                await saveProfile({ onboardingCompleted: true });
                onClose();
              }}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              Configurar después
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
            >
              {saving ? 'Guardando...' : 'Guardar preferencias'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
