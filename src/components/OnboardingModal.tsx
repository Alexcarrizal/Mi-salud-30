import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileHeart,
  FileUp,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  User,
  Utensils,
  X,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { AppliancesConfig, LabIndicator, UserProfile } from '../types/health';
import { classifyLabIndicator, getTodayKey } from '../lib/healthUtils';
import { authedFetch } from '../lib/apiClient';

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

const LAB_CATEGORIES = [
  'Química sanguínea',
  'Biometría hemática',
  'Perfil de lípidos',
  'Hemoglobina glucosilada',
  'Perfil hepático',
  'Función renal',
  'Examen general de orina',
  'Perfil tiroideo',
  'Antígeno prostático',
  'Otro estudio',
];

const STANDARD_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|bmp|gif|jfif|heic|heif)$/i.test(file.name)
  );
}

async function prepareLabFilePayload(file: File): Promise<{ base64: string; mimeType: string }> {
  const isPdf = isPdfFile(file);
  if (!isPdf && (file.size > 850 * 1024 || !STANDARD_IMAGE_MIMES.has(file.type))) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      reader.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(
          new Error(
            'El navegador no pudo abrir este formato de imagen. Intenta guardarla como JPG o PNG y súbela de nuevo.'
          )
        );
      image.src = dataUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      return {
        base64: compressed.includes(',') ? compressed.split(',')[1] : compressed,
        mimeType: 'image/jpeg',
      };
    }
  }

  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.includes(',') ? res.split(',')[1] : res);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
  return { base64, mimeType: isPdf ? 'application/pdf' : file.type || 'image/jpeg' };
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const {
    profile,
    labReports,
    saveProfile,
    addWeightLog,
    addLabReport,
    resetAllDataToFresh,
  } = useHealth();

  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Personal & Biometric Data
  const [displayName, setDisplayName] = useState('');
  const [sex, setSex] = useState<UserProfile['sex']>('Masculino');
  const [age, setAge] = useState<number>(35);
  const [heightCm, setHeightCm] = useState<number>(170);
  const [currentWeightKg, setCurrentWeightKg] = useState<number>(70);
  const [firstGoalWeightKg, setFirstGoalWeightKg] = useState<number>(70);
  const [secondGoalWeightKg, setSecondGoalWeightKg] = useState<number>(70);
  const [systemicMedications, setSystemicMedications] = useState('Ninguno');
  const [alcoholConsumption, setAlcoholConsumption] = useState('Ocasional');
  const [knownHypertension, setKnownHypertension] = useState(false);
  const [hydrationGoalMl, setHydrationGoalMl] = useState<number>(2000);
  const [activityLevel, setActivityLevel] = useState('Principiante / Sedentario');
  const [weeklyBudget, setWeeklyBudget] = useState<number>(900);
  const [workHours, setWorkHours] = useState('09:00 - 18:00');
  const [wakeTime, setWakeTime] = useState('07:00');
  const [sleepTime, setSleepTime] = useState('23:00');
  const [breakfastTime, setBreakfastTime] = useState('08:00');
  const [lunchTime, setLunchTime] = useState('14:00');
  const [dinnerTime, setDinnerTime] = useState('20:00');

  // Step 2: Kitchen & Preferences
  const [allergiesText, setAllergiesText] = useState('');
  const [dislikedText, setDislikedText] = useState('');
  const [favoriteText, setFavoriteText] = useState('');
  const [restrictionsText, setRestrictionsText] = useState('');
  const [cookingExperience, setCookingExperience] = useState<UserProfile['cookingExperience']>('Principiante');
  const [maxCookingMinutes, setMaxCookingMinutes] = useState<number>(25);
  const [householdSize, setHouseholdSize] = useState<number>(1);
  const [tools, setTools] = useState<string[]>(KITCHEN_TOOLS_OPTIONS.slice(0, 4));
  const [appliances, setAppliances] = useState<AppliancesConfig>({
    refrigerator: true,
    freezer: true,
    microwave: true,
    stove: true,
    blender: true,
    airFryer: false,
  });

  // Step 3: Upload / Manual Lab Reports
  const [labDate, setLabDate] = useState(getTodayKey());
  const [labName, setLabName] = useState('');
  const [labCategory, setLabCategory] = useState('Química sanguínea');
  const [labCustomCategory, setLabCustomCategory] = useState('');
  const [labFasting, setLabFasting] = useState(true);
  const [labNotes, setLabNotes] = useState('');
  const [labAttachmentName, setLabAttachmentName] = useState('');
  const [labIndicators, setLabIndicators] = useState<LabIndicator[]>([
    { key: 'ind_1', name: '', numericValue: undefined, textValue: '', unit: 'mg/dL', labRefText: '', status: 'dentro_rango' },
  ]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrNotice, setOcrNotice] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [labSaveMsg, setLabSaveMsg] = useState('');
  const [savingLab, setSavingLab] = useState(false);
  const [addedLabsCount, setAddedLabsCount] = useState(0);

  // Global status
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const hydratedOpenRef = useRef(false);
  const pendingRehydrateRef = useRef(false);

  useEffect(() => {
    if (!open) {
      hydratedOpenRef.current = false;
      pendingRehydrateRef.current = false;
      return;
    }
    if (!profile) return;
    if (hydratedOpenRef.current && !pendingRehydrateRef.current) return;
    hydratedOpenRef.current = true;
    pendingRehydrateRef.current = false;

    setStep(1);
    setErrorMsg('');
    setLabSaveMsg('');
    setOcrError('');
    setOcrNotice('');
    setAddedLabsCount(0);

    setDisplayName(profile.displayName || '');
    setSex(profile.sex || 'Masculino');
    setAge(profile.age || 35);
    setHeightCm(profile.heightCm || 170);
    setCurrentWeightKg(profile.currentWeightKg || 70);
    setFirstGoalWeightKg(profile.firstGoalWeightKg || profile.currentWeightKg || 70);
    setSecondGoalWeightKg(profile.secondGoalWeightKg || profile.firstGoalWeightKg || 70);
    setSystemicMedications(profile.systemicMedications || 'Ninguno');
    setAlcoholConsumption(profile.alcoholConsumption || 'Ocasional');
    setKnownHypertension(Boolean(profile.knownHypertension));
    setHydrationGoalMl(profile.hydrationGoalMl || 2000);
    setActivityLevel(profile.activityLevel || 'Principiante / Sedentario');
    setWeeklyBudget(profile.weeklyFoodBudgetMxn || 900);
    setWorkHours(profile.workHours || '09:00 - 18:00');
    setWakeTime(profile.wakeTime || '07:00');
    setSleepTime(profile.sleepTime || '23:00');
    setBreakfastTime(profile.mealTimes?.breakfast || '08:00');
    setLunchTime(profile.mealTimes?.lunch || '14:00');
    setDinnerTime(profile.mealTimes?.dinner || '20:00');

    setAllergiesText((profile.allergies || []).join(', '));
    setDislikedText((profile.dislikedFoods || []).join(', '));
    setFavoriteText((profile.favoriteFoods || []).join(', '));
    setRestrictionsText((profile.medicalRestrictions || []).join(', '));
    setCookingExperience(profile.cookingExperience || 'Principiante');
    setMaxCookingMinutes(profile.maxCookingMinutes || 25);
    setHouseholdSize(profile.householdSize || 1);
    setTools(profile.kitchenTools || KITCHEN_TOOLS_OPTIONS.slice(0, 4));
    setAppliances(
      profile.appliances || {
        refrigerator: true,
        freezer: true,
        microwave: true,
        stove: true,
        blender: true,
        airFryer: false,
      }
    );
  }, [open, profile]);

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

  const persistPersonalAndKitchen = async (markCompleted: boolean) => {
    const safeAge = Math.min(120, Math.max(1, Number(age) || 35));
    const safeHeight = Math.min(250, Math.max(50, Number(heightCm) || 170));
    const safeWeight = Math.min(350, Math.max(20, Number(currentWeightKg) || 70));
    const safeGoal1 = Math.min(350, Math.max(20, Number(firstGoalWeightKg) || safeWeight));
    const safeGoal2 = Math.min(350, Math.max(20, Number(secondGoalWeightKg) || safeGoal1));
    const safeWater = Math.min(6000, Math.max(500, Number(hydrationGoalMl) || 2000));

    await saveProfile({
      displayName: (displayName.trim() || profile.displayName || 'Usuario').slice(0, 120),
      sex,
      age: safeAge,
      heightCm: safeHeight,
      initialWeightKg: safeWeight,
      currentWeightKg: safeWeight,
      firstGoalWeightKg: safeGoal1,
      secondGoalWeightKg: safeGoal2,
      systemicMedications: (systemicMedications.trim() || 'Ninguno').slice(0, 400),
      alcoholConsumption: alcoholConsumption.slice(0, 80),
      knownHypertension,
      hydrationGoalMl: safeWater,
      activityLevel: activityLevel.slice(0, 80),
      weeklyFoodBudgetMxn: Math.min(100000, Math.max(0, Number(weeklyBudget) || 900)),
      workHours: workHours.slice(0, 80),
      wakeTime,
      sleepTime,
      mealTimes: {
        breakfast: breakfastTime,
        lunch: lunchTime,
        dinner: dinnerTime,
        snack: profile.mealTimes?.snack || '17:00',
      },
      allergies: parseCsv(allergiesText),
      dislikedFoods: parseCsv(dislikedText),
      favoriteFoods: parseCsv(favoriteText),
      medicalRestrictions: parseCsv(restrictionsText),
      cookingExperience,
      maxCookingMinutes: Math.min(180, Math.max(5, Number(maxCookingMinutes) || 25)),
      householdSize: Math.min(20, Math.max(1, Number(householdSize) || 1)),
      livesAlone: (Number(householdSize) || 1) <= 1,
      kitchenTools: tools,
      appliances,
      onboardingCompleted: markCompleted,
    });
  };

  const handleNextToStep3 = async () => {
    setErrorMsg('');
    setSaving(true);
    try {
      await persistPersonalAndKitchen(false);
      await addWeightLog({
        date: getTodayKey(profile.timezone),
        weightKg: Math.min(350, Math.max(20, Number(currentWeightKg) || 70)),
        heightCm: Math.min(250, Math.max(50, Number(heightCm) || 170)),
        notes: 'Peso inicial registrado en configuración desde cero.',
      });
      setStep(3);
    } catch (err) {
      console.error('Error saving profile in onboarding:', err);
      setErrorMsg('No se pudieron guardar tus datos en la nube. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileOCR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setOcrError('');
    setOcrNotice('');
    setLabSaveMsg('');
    const pdf = isPdfFile(file);
    const img = isImageFile(file);
    if (!pdf && !img) {
      setOcrError('Sube una fotografía (JPG, PNG, WebP) o un archivo PDF.');
      return;
    }
    const maxBytes = pdf ? 3.2 * 1024 * 1024 : 15 * 1024 * 1024;
    if (file.size > maxBytes) {
      setOcrError(
        pdf
          ? 'El PDF supera los 3.2 MB. Comprímelo o toma una foto clara de cada hoja.'
          : 'La imagen es demasiado grande. Intenta con una foto menor a 15 MB.'
      );
      return;
    }

    setOcrLoading(true);
    setLabAttachmentName(file.name.slice(0, 200));
    try {
      const { base64, mimeType } = await prepareLabFilePayload(file);
      const resp = await authedFetch('/api/ai/extract-lab', {
        method: 'POST',
        body: JSON.stringify({ fileBase64: base64, mimeType }),
      });

      const rawText = await resp.text();
      let data: { error?: string; extracted?: Record<string, unknown> } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        if (resp.status === 413) {
          throw new Error('El archivo es demasiado pesado. Comprime el PDF o toma una foto más ligera.');
        }
        if (resp.status === 504) {
          throw new Error('El análisis tardó demasiado tiempo. Intenta subir una foto más nítida o por hoja.');
        }
        throw new Error(
          `El servidor devolvió una respuesta inesperada (HTTP ${resp.status}). Puedes intentar de nuevo o capturar los valores abajo.`
        );
      }
      if (!resp.ok) throw new Error(data.error || `No se pudo extraer el estudio (HTTP ${resp.status}).`);

      const ext = (data.extracted || {}) as {
        date?: string;
        labName?: string;
        category?: string;
        fasting?: boolean;
        indicators?: Array<{
          name: string;
          numericValue?: number;
          textValue?: string;
          unit?: string;
          labRefText?: string;
          labMin?: number;
          labMax?: number;
        }>;
      };

      if (ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date)) setLabDate(ext.date);
      if (ext.labName) setLabName(ext.labName);
      if (ext.category) {
        if (LAB_CATEGORIES.includes(ext.category)) {
          setLabCategory(ext.category);
        } else {
          setLabCategory('Otro estudio');
          setLabCustomCategory(ext.category);
        }
      }
      if (typeof ext.fasting === 'boolean') setLabFasting(ext.fasting);

      if (Array.isArray(ext.indicators) && ext.indicators.length > 0) {
        const mapped: LabIndicator[] = ext.indicators.slice(0, 60).map((item) => {
          const key = item.name
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_|_$/g, '');
          const base: Partial<LabIndicator> = {
            key: key || 'indicador',
            name: item.name,
            numericValue: typeof item.numericValue === 'number' ? item.numericValue : undefined,
            textValue: item.textValue || undefined,
            unit: item.unit || '',
            labRefText: item.labRefText || '',
            labMin: typeof item.labMin === 'number' ? item.labMin : undefined,
            labMax: typeof item.labMax === 'number' ? item.labMax : undefined,
          };
          return {
            ...base,
            status: classifyLabIndicator(base),
          } as LabIndicator;
        });
        setLabIndicators(mapped);
        setOcrNotice('Valores extraídos automáticamente. Revísalos y da clic en "Guardar estudio en mi expediente".');
      } else {
        setOcrError('No se detectaron valores claros en el archivo. Captúralos manualmente abajo.');
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Error al procesar el documento.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveSingleLab = async () => {
    setOcrError('');
    setLabSaveMsg('');
    const cleaned = labIndicators
      .filter((i) => i.name.trim().length > 0)
      .slice(0, 60)
      .map((i) => ({
        ...i,
        key:
          i.key ||
          i.name
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '_'),
        status: classifyLabIndicator({ ...i, status: i.status }),
      }));

    if (cleaned.length === 0) {
      setOcrError('Agrega al menos un indicador con nombre y valor o sube un PDF/foto primero.');
      return;
    }

    setSavingLab(true);
    try {
      const finalCategory = (
        labCategory === 'Otro estudio' && labCustomCategory.trim() ? labCustomCategory.trim() : labCategory
      ).slice(0, 80);

      await addLabReport({
        date: labDate,
        labName: (labName.trim() || 'Laboratorio clínico').slice(0, 160),
        category: finalCategory,
        fasting: labFasting,
        indicators: cleaned,
        medicalNotes: labNotes.trim().slice(0, 2000),
        attachmentName: labAttachmentName ? labAttachmentName.slice(0, 200) : undefined,
      });

      setAddedLabsCount((c) => c + 1);
      setLabSaveMsg(`Estudio "${finalCategory}" guardado en tu expediente. Puedes subir otro o finalizar.`);
      setOcrNotice('');
      setLabName('');
      setLabNotes('');
      setLabAttachmentName('');
      setLabIndicators([
        { key: 'ind_1', name: '', numericValue: undefined, textValue: '', unit: 'mg/dL', labRefText: '', status: 'dentro_rango' },
      ]);
    } catch (err) {
      console.error('Error saving lab in onboarding:', err);
      setOcrError('No se pudo guardar el estudio. Intenta de nuevo.');
    } finally {
      setSavingLab(false);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      await persistPersonalAndKitchen(true);
      onClose();
    } catch (err) {
      console.error('Error finishing onboarding:', err);
      setErrorMsg('No se pudo completar la configuración. Intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetToZero = async () => {
    setResetting(true);
    setErrorMsg('');
    try {
      pendingRehydrateRef.current = true;
      await resetAllDataToFresh();
      setAddedLabsCount(0);
      setStep(1);
    } catch (err) {
      console.error('Error resetting data:', err);
      setErrorMsg('No se pudieron borrar los datos anteriores. Intenta de nuevo.');
    } finally {
      setResetting(false);
    }
  };

  const suggestedWaterMl = Math.min(3000, Math.max(1500, Math.round(((Number(currentWeightKg) || 70) * 30) / 50) * 50));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 my-6 space-y-5 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
              Configura tu expediente desde cero
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              Ingresa tus datos personales reales, tus preferencias de cocina y sube tus propios análisis clínicos.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await saveProfile({ onboardingCompleted: true });
              onClose();
            }}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper */}
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { n: 1 as const, label: '1. Datos personales', icon: User },
              { n: 2 as const, label: '2. Cocina y hábitos', icon: Utensils },
              { n: 3 as const, label: '3. Tus estudios', icon: FileHeart },
            ]
          ).map(({ n, label, icon: Icon }) => {
            const active = step === n;
            const done = step > n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => setStep(n)}
                className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : done
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {done ? <Check className="w-3.5 h-3.5 shrink-0" /> : <Icon className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        {/* Optional quick reset bar if user still has previous lab reports */}
        {labReports.length > 0 && addedLabsCount === 0 && step === 1 && (
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-amber-900 dark:text-amber-200">
              Tienes <strong>{labReports.length}</strong> estudio(s) cargado(s) actualmente. ¿Deseas limpiar todos los registros previos para empezar completamente en blanco?
            </p>
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetToZero}
              className="min-h-[38px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              {resetting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              <span>{resetting ? 'Limpiando...' : 'Limpiar todo y empezar en blanco'}</span>
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* STEP 1: PERSONAL & BIOMETRICS */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Tu nombre
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej. Alejandro"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Sexo
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as UserProfile['sex'])}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option value="Masculino">Masculino</option>
                  <option value="Femenino">Femenino</option>
                  <option value="Otro">Otro</option>
                </select>
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Edad (años)
                <input
                  type="number"
                  min={12}
                  max={115}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Estatura (cm)
                <input
                  type="number"
                  min={100}
                  max={240}
                  value={heightCm}
                  onChange={(e) => setHeightCm(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Peso actual (kg)
                <input
                  type="number"
                  step="0.1"
                  min={25}
                  max={300}
                  value={currentWeightKg}
                  onChange={(e) => setCurrentWeightKg(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Primera meta de peso (kg)
                <input
                  type="number"
                  step="0.5"
                  min={25}
                  max={300}
                  value={firstGoalWeightKg}
                  onChange={(e) => setFirstGoalWeightKg(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Segunda meta de peso (kg)
                <input
                  type="number"
                  step="0.5"
                  min={25}
                  max={300}
                  value={secondGoalWeightKg}
                  onChange={(e) => setSecondGoalWeightKg(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                <span className="flex items-center justify-between gap-1">
                  <span>Meta diaria de agua (ml)</span>
                  <button
                    type="button"
                    onClick={() => setHydrationGoalMl(suggestedWaterMl)}
                    className="text-[11px] text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Sugerido: {suggestedWaterMl} ml
                  </button>
                </span>
                <input
                  type="number"
                  step={50}
                  min={800}
                  max={5000}
                  value={hydrationGoalMl}
                  onChange={(e) => setHydrationGoalMl(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white tabular-nums"
                />
              </label>

              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Nivel de actividad física
                <select
                  value={activityLevel}
                  onChange={(e) => setActivityLevel(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option>Principiante / Sedentario</option>
                  <option>Ligero (1–2 días/sem)</option>
                  <option>Moderado (3–5 días/sem)</option>
                  <option>Activo (5+ días/sem)</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Medicamentos o suplementos actuales
                <input
                  type="text"
                  value={systemicMedications}
                  onChange={(e) => setSystemicMedications(e.target.value)}
                  placeholder="Ej. Ninguno, Losartán 50 mg"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Consumo de alcohol
                <select
                  value={alcoholConsumption}
                  onChange={(e) => setAlcoholConsumption(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option>Ninguno</option>
                  <option>Ocasional</option>
                  <option>Moderado</option>
                  <option>Frecuente</option>
                </select>
              </label>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={knownHypertension}
                onChange={(e) => setKnownHypertension(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Tengo diagnóstico previo de presión arterial alta (hipertensión)</span>
            </label>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Horarios habituales</p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                  Despertar
                  <input type="time" value={wakeTime} onChange={(e) => setWakeTime(e.target.value)} className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                  Desayuno
                  <input type="time" value={breakfastTime} onChange={(e) => setBreakfastTime(e.target.value)} className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                  Comida
                  <input type="time" value={lunchTime} onChange={(e) => setLunchTime(e.target.value)} className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                  Cena
                  <input type="time" value={dinnerTime} onChange={(e) => setDinnerTime(e.target.value)} className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
                </label>
                <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                  Dormir
                  <input type="time" value={sleepTime} onChange={(e) => setSleepTime(e.target.value)} className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-sm tabular-nums" />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <span>Siguiente: Cocina y preferencias</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: KITCHEN & DIETARY PREFERENCES */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Alergias alimentarias (separadas por coma)
                <input
                  type="text"
                  value={allergiesText}
                  onChange={(e) => setAllergiesText(e.target.value)}
                  placeholder="Ej. Mariscos, cacahuate (o dejar vacío)"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Alimentos que no te gustan
                <input
                  type="text"
                  value={dislikedText}
                  onChange={(e) => setDislikedText(e.target.value)}
                  placeholder="Ej. Hígado, coliflor"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Alimentos favoritos
                <input
                  type="text"
                  value={favoriteText}
                  onChange={(e) => setFavoriteText(e.target.value)}
                  placeholder="Ej. Pollo, aguacate, nopales, pescado"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Restricciones médicas confirmadas
                <input
                  type="text"
                  value={restrictionsText}
                  onChange={(e) => setRestrictionsText(e.target.value)}
                  placeholder="Ej. Bajo en sodio, sin azúcar añadida"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Presupuesto semanal (MXN)
                <input
                  type="number"
                  min={200}
                  max={20000}
                  value={weeklyBudget}
                  onChange={(e) => setWeeklyBudget(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Nivel en cocina
                <select
                  value={cookingExperience}
                  onChange={(e) => setCookingExperience(e.target.value as UserProfile['cookingExperience'])}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="Principiante">Principiante</option>
                  <option value="Intermedio">Intermedio</option>
                  <option value="Avanzado">Avanzado</option>
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Tiempo máx. (min)
                <input
                  type="number"
                  min={5}
                  max={120}
                  value={maxCookingMinutes}
                  onChange={(e) => setMaxCookingMinutes(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Personas en casa
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={householdSize}
                  onChange={(e) => setHouseholdSize(Number(e.target.value))}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm tabular-nums"
                />
              </label>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Electrodomésticos disponibles</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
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
                    className={`min-h-[40px] px-3 rounded-xl border text-xs font-medium flex items-center justify-between transition-colors ${
                      appliances[key]
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span>{label}</span>
                    {appliances[key] && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Utensilios disponibles</p>
              <div className="flex flex-wrap gap-2">
                {KITCHEN_TOOLS_OPTIONS.map((tool) => {
                  const active = tools.includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => toggleTool(tool)}
                      className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-medium transition-colors ${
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Atrás</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleNextToStep3}
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                <span>{saving ? 'Guardando datos...' : 'Guardar y subir mis estudios'}</span>
                {!saving && <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: UPLOAD OR CAPTURE CLINICAL LABS */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Sube tus análisis clínicos en PDF o fotografía
                  </p>
                  <p className="mt-0.5">
                    La IA extraerá los indicadores automáticamente para que los revises y guardes. Puedes subir todos los estudios que necesites uno por uno, o capturarlos abajo.
                  </p>
                </div>
              </div>
              <label className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0">
                {ocrLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
                <span>{ocrLoading ? 'Analizando...' : 'Subir PDF o foto'}</span>
                <input
                  type="file"
                  accept="image/*,.pdf,application/pdf"
                  disabled={ocrLoading}
                  onChange={handleFileOCR}
                  className="hidden"
                />
              </label>
            </div>

            {ocrNotice && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
                {ocrNotice}
              </div>
            )}
            {ocrError && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {ocrError}
              </div>
            )}
            {labSaveMsg && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{labSaveMsg}</span>
              </div>
            )}

            {/* Lab metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Fecha del estudio
                <input
                  type="date"
                  value={labDate}
                  onChange={(e) => setLabDate(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                />
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Tipo de estudio
                <select
                  value={labCategory}
                  onChange={(e) => setLabCategory(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                >
                  {LAB_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Laboratorio
                <input
                  type="text"
                  value={labName}
                  onChange={(e) => setLabName(e.target.value)}
                  placeholder="Ej. Salud Digna / Chopo"
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                />
              </label>
            </div>

            {labCategory === 'Otro estudio' && (
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300 flex flex-col gap-1">
                Nombre del estudio
                <input
                  type="text"
                  value={labCustomCategory}
                  onChange={(e) => setLabCustomCategory(e.target.value)}
                  placeholder="Ej. Vitamina D, Insulina basal"
                  className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm"
                />
              </label>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={labFasting}
                onChange={(e) => setLabFasting(e.target.checked)}
                className="w-4 h-4 accent-emerald-600"
              />
              <span>Estudio realizado en ayunas</span>
            </label>

            {/* Indicators table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Indicadores del estudio
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setLabIndicators((prev) => [
                      ...prev,
                      { key: `ind_${prev.length + 1}`, name: '', numericValue: undefined, textValue: '', unit: '', labRefText: '', status: 'dentro_rango' },
                    ])
                  }
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar fila</span>
                </button>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {labIndicators.map((ind, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={ind.name}
                      onChange={(e) => {
                        const copy = [...labIndicators];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setLabIndicators(copy);
                      }}
                      placeholder="Indicador (ej. Glucosa)"
                      className="col-span-4 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                    />
                    <input
                      type="text"
                      value={ind.numericValue !== undefined ? String(ind.numericValue) : ind.textValue || ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const num = Number(raw);
                        const copy = [...labIndicators];
                        copy[idx] =
                          raw !== '' && Number.isFinite(num)
                            ? { ...copy[idx], numericValue: num, textValue: undefined }
                            : { ...copy[idx], numericValue: undefined, textValue: raw };
                        setLabIndicators(copy);
                      }}
                      placeholder="Valor"
                      className="col-span-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs tabular-nums"
                    />
                    <input
                      type="text"
                      value={ind.unit}
                      onChange={(e) => {
                        const copy = [...labIndicators];
                        copy[idx] = { ...copy[idx], unit: e.target.value };
                        setLabIndicators(copy);
                      }}
                      placeholder="Unidad"
                      className="col-span-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                    />
                    <input
                      type="text"
                      value={ind.labRefText}
                      onChange={(e) => {
                        const copy = [...labIndicators];
                        copy[idx] = { ...copy[idx], labRefText: e.target.value };
                        setLabIndicators(copy);
                      }}
                      placeholder="Rango ref."
                      className="col-span-3 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setLabIndicators((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Quitar indicador"
                      className="col-span-1 min-h-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Estudios guardados en tu expediente: <strong>{labReports.length}</strong>
              </p>
              <button
                type="button"
                disabled={savingLab}
                onClick={handleSaveSingleLab}
                className="min-h-[40px] px-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5"
              >
                {savingLab ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{savingLab ? 'Guardando estudio...' : 'Guardar estudio en mi expediente'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Atrás</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>
                  {saving
                    ? 'Finalizando...'
                    : labReports.length > 0
                    ? 'Finalizar e ir a mi panel'
                    : 'Finalizar (subiré mis estudios después)'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
