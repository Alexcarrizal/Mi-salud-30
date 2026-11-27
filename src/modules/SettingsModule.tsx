import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  LogOut,
  Moon,
  RotateCcw,
  Save,
  Shield,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AppliancesConfig, UserProfile } from '../types/health';

const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export const SettingsModule: React.FC<{ onOpenOnboarding?: () => void }> = ({ onOpenOnboarding }) => {
  const {
    profile,
    saveProfile,
    exportBackupJson,
    restoreBackupJson,
    logout,
    resetAllDataToFresh,
    deleteAccountAndAllData,
  } = useHealth();

  const [form, setForm] = useState<UserProfile | null>(profile);
  const [allergiesStr, setAllergiesStr] = useState('');
  const [dislikedStr, setDislikedStr] = useState('');
  const [favoriteStr, setFavoriteStr] = useState('');
  const [restrictionsStr, setRestrictionsStr] = useState('');
  const [toolsStr, setToolsStr] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [confirmResetFresh, setConfirmResetFresh] = useState(false);
  const [resettingFresh, setResettingFresh] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [accountActionError, setAccountActionError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!profile) return;
    setForm(profile);
    setAllergiesStr((profile.allergies || []).join(', '));
    setDislikedStr((profile.dislikedFoods || []).join(', '));
    setFavoriteStr((profile.favoriteFoods || []).join(', '));
    setRestrictionsStr((profile.medicalRestrictions || []).join(', '));
    setToolsStr((profile.kitchenTools || []).join(', '));
  }, [profile]);

  if (!form) return null;

  const parseList = (s: string) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveProfile({
      displayName: form.displayName,
      sex: form.sex,
      age: Number(form.age) || 35,
      heightCm: Number(form.heightCm) || 170,
      currentWeightKg: Number(form.currentWeightKg) || 70,
      firstGoalWeightKg: Number(form.firstGoalWeightKg) || 70,
      secondGoalWeightKg: Number(form.secondGoalWeightKg) || 70,
      alcoholConsumption: form.alcoholConsumption,
      knownHypertension: form.knownHypertension,
      familyHistoryProstateCancer: form.familyHistoryProstateCancer,
      systemicMedications: form.systemicMedications,
      nocturiaCount: Number(form.nocturiaCount) || 0,
      livesAlone: form.livesAlone,
      cookingExperience: form.cookingExperience,
      householdSize: Number(form.householdSize) || 1,
      weeklyFoodBudgetMxn: Number(form.weeklyFoodBudgetMxn) || 900,
      workHours: form.workHours,
      wakeTime: form.wakeTime,
      sleepTime: form.sleepTime,
      mealTimes: form.mealTimes,
      appliances: form.appliances,
      maxCookingMinutes: Number(form.maxCookingMinutes) || 20,
      hydrationGoalMl: Number(form.hydrationGoalMl) || 1850,
      weighInDay: form.weighInDay,
      menuGenerationDay: form.menuGenerationDay,
      shoppingDay: form.shoppingDay,
      mealPrepDays: form.mealPrepDays,
      units: form.units,
      aiClinicalConsent: form.aiClinicalConsent,
      hideSensitiveNotifications: form.hideSensitiveNotifications,
      allergies: parseList(allergiesStr),
      dislikedFoods: parseList(dislikedStr),
      favoriteFoods: parseList(favoriteStr),
      medicalRestrictions: parseList(restrictionsStr),
      kitchenTools: parseList(toolsStr),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const toggleAppliance = (key: keyof AppliancesConfig) => {
    setForm((prev) =>
      prev ? { ...prev, appliances: { ...prev.appliances, [key]: !prev.appliances[key] } } : prev
    );
  };

  const handleExportBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mi-salud-360-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupNotice('Respaldo descargado en formato JSON.');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await restoreBackupJson(text);
      setBackupNotice('Respaldo restaurado y sincronizado en tu cuenta.');
    } catch {
      setBackupNotice('El archivo seleccionado no es un respaldo válido de Mi Salud 360.');
    }
    e.target.value = '';
  };

  const applianceItems: { key: keyof AppliancesConfig; label: string }[] = [
    { key: 'refrigerator', label: 'Refrigerador' },
    { key: 'freezer', label: 'Congelador' },
    { key: 'microwave', label: 'Microondas' },
    { key: 'stove', label: 'Estufa / Parrilla' },
    { key: 'blender', label: 'Licuadora' },
    { key: 'airFryer', label: 'Freidora de aire' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Configuración y privacidad
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Personaliza tu perfil, horarios, cocina, notificaciones, tema y respaldos de tu cuenta
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => saveProfile({ theme: form.theme === 'dark' ? 'light' : 'dark' })}
            className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2"
          >
            {form.theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            {form.theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
          </button>
        </div>
      </div>

      {/* Prominent Fresh Start Card */}
      <section className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            ¿Quieres subir toda tu información desde cero?
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Borra cualquier dato previo o de ejemplo y abre el asistente guiado para capturar tus datos personales reales y subir tus propios estudios clínicos en PDF o foto.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenOnboarding && (
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              Abrir asistente inicial
            </button>
          )}
          <button
            type="button"
            disabled={resettingFresh}
            onClick={() => setConfirmResetFresh(true)}
            className="min-h-[42px] px-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 text-xs font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/40 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{resettingFresh ? 'Reiniciando...' : 'Empezar desde cero'}</span>
          </button>
        </div>
      </section>

      <form onSubmit={handleSave} className="space-y-5">
        {/* Personal & Clinical Profile */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Datos personales y metas de salud
            </h3>
            {onOpenOnboarding && (
              <button
                type="button"
                onClick={onOpenOnboarding}
                className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                Asistente de configuración
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Nombre
              <input
                type="text"
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Sexo
              <select
                value={form.sex}
                onChange={(e) => setForm({ ...form, sex: e.target.value as UserProfile['sex'] })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="Masculino">Masculino</option>
                <option value="Femenino">Femenino</option>
                <option value="Otro">Otro</option>
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Edad (años)
              <input
                type="number"
                min="18"
                max="110"
                value={form.age}
                onChange={(e) => setForm({ ...form, age: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Estatura (cm)
              <input
                type="number"
                min="100"
                max="240"
                value={form.heightCm}
                onChange={(e) => setForm({ ...form, heightCm: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>

            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Peso actual (kg)
              <input
                type="number"
                step="0.1"
                min="25"
                max="300"
                value={form.currentWeightKg}
                onChange={(e) => setForm({ ...form, currentWeightKg: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>

            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Primera meta de peso (kg)
              <input
                type="number"
                step="0.5"
                value={form.firstGoalWeightKg}
                onChange={(e) => setForm({ ...form, firstGoalWeightKg: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Segunda meta de peso (kg)
              <input
                type="number"
                step="0.5"
                value={form.secondGoalWeightKg}
                onChange={(e) => setForm({ ...form, secondGoalWeightKg: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Unidades
              <select
                value={form.units}
                onChange={(e) => setForm({ ...form, units: e.target.value as 'metric' | 'imperial' })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="metric">Métricas (kg, cm, ml)</option>
                <option value="imperial">Imperiales (lb, ft, oz)</option>
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Medicamentos actuales
              <input
                type="text"
                value={form.systemicMedications}
                onChange={(e) => setForm({ ...form, systemicMedications: e.target.value })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
          </div>
        </section>

        {/* Schedules & Hydration */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Horarios de sueño, comidas e hidratación
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Despertar
              <input
                type="time"
                value={form.wakeTime}
                onChange={(e) => setForm({ ...form, wakeTime: e.target.value })}
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Dormir
              <input
                type="time"
                value={form.sleepTime}
                onChange={(e) => setForm({ ...form, sleepTime: e.target.value })}
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Desayuno
              <input
                type="time"
                value={form.mealTimes.breakfast}
                onChange={(e) =>
                  setForm({ ...form, mealTimes: { ...form.mealTimes, breakfast: e.target.value } })
                }
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Comida
              <input
                type="time"
                value={form.mealTimes.lunch}
                onChange={(e) =>
                  setForm({ ...form, mealTimes: { ...form.mealTimes, lunch: e.target.value } })
                }
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Cena
              <input
                type="time"
                value={form.mealTimes.dinner}
                onChange={(e) =>
                  setForm({ ...form, mealTimes: { ...form.mealTimes, dinner: e.target.value } })
                }
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Meta agua (ml)
              <input
                type="number"
                step="50"
                min="1000"
                max="3500"
                value={form.hydrationGoalMl}
                onChange={(e) => setForm({ ...form, hydrationGoalMl: Number(e.target.value) })}
                className="min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Al cambiar tu hora de dormir o meta de agua, los recordatorios diurnos se recalculan automáticamente para respetar tu descanso nocturno.
          </p>
        </section>

        {/* Nutrition, Budget & Kitchen */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Cocina, presupuesto y preferencias alimentarias
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Presupuesto semanal (MXN)
              <input
                type="number"
                step="50"
                value={form.weeklyFoodBudgetMxn}
                onChange={(e) => setForm({ ...form, weeklyFoodBudgetMxn: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Nivel en cocina
              <select
                value={form.cookingExperience}
                onChange={(e) =>
                  setForm({ ...form, cookingExperience: e.target.value as UserProfile['cookingExperience'] })
                }
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                <option value="Principiante">Principiante</option>
                <option value="Intermedio">Intermedio</option>
                <option value="Avanzado">Avanzado</option>
              </select>
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Tiempo máx. cocina (min)
              <input
                type="number"
                min="5"
                max="120"
                value={form.maxCookingMinutes}
                onChange={(e) => setForm({ ...form, maxCookingMinutes: Number(e.target.value) })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Día de compras
              <select
                value={form.shoppingDay}
                onChange={(e) => setForm({ ...form, shoppingDay: e.target.value })}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Electrodomésticos disponibles</p>
            <div className="flex flex-wrap gap-2">
              {applianceItems.map((ap) => {
                const active = form.appliances[ap.key];
                return (
                  <button
                    key={ap.key}
                    type="button"
                    onClick={() => toggleAppliance(ap.key)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5" />}
                    {ap.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Alimentos favoritos (separados por coma)
              <input
                type="text"
                value={favoriteStr}
                onChange={(e) => setFavoriteStr(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Alimentos que no te gustan (separados por coma)
              <input
                type="text"
                value={dislikedStr}
                onChange={(e) => setDislikedStr(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Alergias o intolerancias
              <input
                type="text"
                value={allergiesStr}
                onChange={(e) => setAllergiesStr(e.target.value)}
                placeholder="Ej. Mariscos, lactosa"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Restricciones médicas específicas
              <input
                type="text"
                value={restrictionsStr}
                onChange={(e) => setRestrictionsStr(e.target.value)}
                placeholder="Ej. Bajo en sodio"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
            <label className="sm:col-span-2 text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
              Utensilios de cocina disponibles
              <input
                type="text"
                value={toolsStr}
                onChange={(e) => setToolsStr(e.target.value)}
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
              />
            </label>
          </div>
        </section>

        {/* Privacy & Consent Controls */}
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600" />
            Privacidad, IA y notificaciones
          </h3>

          <label className="flex items-start gap-3 cursor-pointer py-1">
            <input
              type="checkbox"
              checked={form.hideSensitiveNotifications}
              onChange={(e) => setForm({ ...form, hideSensitiveNotifications: e.target.checked })}
              className="mt-1 w-4 h-4 accent-emerald-600"
            />
            <span className="text-sm text-slate-700 dark:text-slate-200">
              Ocultar datos clínicos sensibles en notificaciones de pantalla bloqueada (recomendado)
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer py-1">
            <input
              type="checkbox"
              checked={form.aiClinicalConsent}
              onChange={(e) => setForm({ ...form, aiClinicalConsent: e.target.checked })}
              className="mt-1 w-4 h-4 accent-emerald-600"
            />
            <span className="text-sm text-slate-700 dark:text-slate-200">
              Autorizo enviar un resumen de mis análisis clínicos al asistente inteligente cuando yo realice una consulta
            </span>
          </label>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              Leer política de privacidad y aviso de bienestar
            </button>

            <button
              type="submit"
              className="min-h-[46px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {savedNotice ? 'Cambios guardados' : 'Guardar configuración'}
            </button>
          </div>
        </section>
      </form>

      {/* Backup, Restore & Account Management */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Respaldo de datos y cuenta ({profile?.email})
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Exportar respaldo JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            <Upload className="w-4 h-4 text-sky-600" />
            Restaurar respaldo JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleRestoreFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={logout}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
          >
            <LogOut className="w-4 h-4" />
            Cerrar sesión
          </button>

          <button
            type="button"
            disabled={deletingAccount}
            onClick={() => {
              setAccountActionError('');
              setConfirmDeleteAccount(true);
            }}
            className="min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-60 inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            {deletingAccount ? 'Eliminando datos y cuenta...' : 'Eliminar cuenta y todos los datos'}
          </button>
        </div>

        {backupNotice && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{backupNotice}</p>
        )}
        {accountActionError && (
          <p className="text-xs text-red-600 dark:text-red-400 font-medium">{accountActionError}</p>
        )}
      </section>

      {/* Privacy Policy Modal */}
      {showPrivacyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Política de privacidad y alcance de bienestar
              </h3>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>
                <strong>Propiedad y aislamiento de datos:</strong> Tu perfil, análisis clínicos, menús, registros de agua, peso, actividad y citas se almacenan de forma privada y aislada bajo tu cuenta autenticada en Firebase Firestore.
              </p>
              <p>
                <strong>Uso de Inteligencia Artificial:</strong> Tus análisis clínicos nunca se envían al asistente de IA sin tu consentimiento explícito, el cual puedes activar o revocar en cualquier momento.
              </p>
              <p>
                <strong>Portabilidad y eliminación:</strong> Puedes exportar un respaldo completo en JSON o eliminar permanentemente tu cuenta y todos tus datos desde esta misma pantalla.
              </p>
              <p>
                <strong>Aviso importante:</strong> Mi Salud 360 es una herramienta de organización personal y hábitos saludables; no sustituye diagnóstico, prescripción ni seguimiento médico profesional.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-600 text-white text-sm font-medium"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmResetFresh}
        title="Empezar desde cero"
        description="Se borrarán los análisis clínicos, registros de peso, agua, citas y metas actuales de tu cuenta (sin eliminar tu inicio de sesión) y se abrirá el asistente para que subas tus datos personales y estudios reales."
        confirmLabel="Sí, limpiar y empezar de cero"
        onCancel={() => setConfirmResetFresh(false)}
        onConfirm={async () => {
          setConfirmResetFresh(false);
          setAccountActionError('');
          setResettingFresh(true);
          try {
            await resetAllDataToFresh();
            setBackupNotice('Tus datos fueron reiniciados. Ahora puedes cargar tu información real.');
            onOpenOnboarding?.();
          } catch (err) {
            console.error('Error resetting data:', err);
            setAccountActionError('No se pudieron reiniciar todos los datos. Revisa tu conexión e intenta de nuevo.');
          } finally {
            setResettingFresh(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirmDeleteAccount}
        title="Eliminar cuenta y todos tus datos"
        description="Esta acción borrará permanentemente tu perfil, historial de análisis clínicos, menús, registros de hidratación, peso, hábitos y citas médicas. Te recomendamos exportar un respaldo JSON antes de continuar."
        confirmLabel="Sí, eliminar todo"
        onCancel={() => setConfirmDeleteAccount(false)}
        onConfirm={async () => {
          setConfirmDeleteAccount(false);
          setAccountActionError('');
          setDeletingAccount(true);
          try {
            await deleteAccountAndAllData();
          } catch (err) {
            console.error('Error deleting account:', err);
            setAccountActionError('No se pudo completar la eliminación de la cuenta. Cierra sesión, vuelve a entrar e intenta de nuevo.');
          } finally {
            setDeletingAccount(false);
          }
        }}
      />
    </div>
  );
};
