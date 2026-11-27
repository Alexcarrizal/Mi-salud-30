export type ModuleId =
  | 'dashboard'
  | 'analisis'
  | 'alimentos'
  | 'menu'
  | 'recetario'
  | 'compras'
  | 'hidratacion'
  | 'peso'
  | 'actividad'
  | 'metas'
  | 'medico'
  | 'asistente'
  | 'reportes'
  | 'configuracion';

export interface HydrationSlot {
  id: string;
  time: string; // HH:MM
  amountMl: number;
  enabled: boolean;
}

export interface NightProtectionConfig {
  enabled: boolean;
  sleepTime: string; // e.g. '23:00'
  reduceBeforeHours: number; // e.g. 3 -> 20:00
  lastIntakeTime: string; // e.g. '19:30'
  quietStart: string; // e.g. '20:00'
  quietEnd: string; // e.g. '07:00'
}

export interface AppliancesConfig {
  refrigerator: boolean;
  freezer: boolean;
  microwave: boolean;
  stove: boolean;
  blender: boolean;
  airFryer: boolean;
}

export interface MealTimesConfig {
  breakfast: string;
  lunch: string;
  dinner: string;
  snack: string;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  email: string;
  sex: 'Masculino' | 'Femenino' | 'Otro';
  age: number;
  initialWeightKg: number;
  currentWeightKg: number;
  heightCm: number;
  firstGoalWeightKg: number;
  secondGoalWeightKg: number;
  initialWaterIntake: string;
  alcoholConsumption: string;
  knownHypertension: boolean;
  familyHistoryProstateCancer: boolean;
  systemicMedications: string;
  fastingLabs: boolean;
  nocturiaCount: number;
  livesAlone: boolean;
  cookingExperience: 'Principiante' | 'Intermedio' | 'Avanzado';
  householdSize: number;
  country: string;
  currency: string;
  timezone: string;
  allergies: string[];
  dislikedFoods: string[];
  favoriteFoods: string[];
  medicalRestrictions: string[];
  weeklyFoodBudgetMxn: number;
  workHours: string;
  mealTimes: MealTimesConfig;
  wakeTime: string;
  sleepTime: string;
  kitchenTools: string[];
  appliances: AppliancesConfig;
  activityLevel: string;
  maxCookingMinutes: number;
  hydrationGoalMl: number;
  hydrationSchedule: HydrationSlot[];
  nightProtection: NightProtectionConfig;
  weighInDay: string;
  menuGenerationDay: string;
  shoppingDay: string;
  mealPrepDays: string[];
  units: 'metric' | 'imperial';
  theme: 'light' | 'dark';
  aiClinicalConsent: boolean;
  hideSensitiveNotifications: boolean;
  onboardingCompleted: boolean;
  activityPlanWeek: number;
  activityRestDays: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LabIndicatorStatus =
  | 'dentro_rango'
  | 'cercano_limite'
  | 'elevado'
  | 'bajo'
  | 'valoracion_medica';

export interface LabIndicator {
  key: string;
  name: string;
  numericValue?: number;
  textValue?: string;
  unit: string;
  labRefText: string;
  labMin?: number;
  labMax?: number;
  clinicalRefText?: string;
  clinicalMax?: number;
  clinicalMin?: number;
  status: LabIndicatorStatus;
  clinicalNote?: string;
}

export interface LabReport {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  labName: string;
  category: string;
  fasting: boolean;
  indicators: LabIndicator[];
  medicalNotes: string;
  attachmentName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PriorityMarkerMeta {
  key: string;
  title: string;
  shortName: string;
  unit: string;
  labRef: string;
  clinicalTarget: string;
  priorityLevel: 'alta' | 'seguimiento' | 'preventivo';
  statusLabel: string;
  simpleExplanation: string;
  possibleCauses: string[];
  recommendations: string[];
  nextReviewWindow: string;
  disclaimerNote?: string;
}

export type FoodCategoryColor = 'verde' | 'amarillo' | 'rojo';

export interface FoodItem {
  id: string;
  name: string;
  categoryColor: FoodCategoryColor;
  group: string;
  portion: string;
  benefits: string;
  reason: string;
  warnings: string;
  alternatives: string[];
  approxNutrition: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fiberG: number;
    fatG: number;
    sodiumMg: number;
  };
  imageUrl?: string;
  accentColor: string;
}

export type RecipeTag =
  | 'sin_cocinar'
  | 'menos_5'
  | 'menos_10'
  | 'menos_20'
  | 'solo_microondas'
  | 'solo_sarten'
  | 'freidora_aire'
  | 'economica'
  | 'principiantes';

export type ShoppingCategory =
  | 'Frutas'
  | 'Verduras'
  | 'Carnes y pescado'
  | 'Huevos'
  | 'Lácteos'
  | 'Cereales'
  | 'Legumbres'
  | 'Enlatados'
  | 'Condimentos'
  | 'Otros';

export interface RecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
  shoppingCategory: ShoppingCategory;
  estimatedUnitCostMxn: number;
}

export interface RecipeStep {
  stepNumber: number;
  title: string;
  instruction: string;
  timerSeconds?: number;
  safetyTip?: string;
}

export interface Recipe {
  id: string;
  name: string;
  mealTypes: ('desayuno' | 'comida' | 'cena' | 'colacion')[];
  imageUrl?: string;
  accentColor: string;
  portions: number;
  prepMinutes: number;
  cookMinutes: number;
  difficulty: 'Muy fácil' | 'Fácil' | 'Media';
  estimatedCostMxn: number;
  tags: RecipeTag[];
  utensils: string[];
  safeTempNote?: string;
  storageAdvice: string;
  ingredientAlternatives: string[];
  approxNutrition: {
    kcal: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG: number;
  };
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
}

export interface MealSlotState {
  recipeId: string;
  portions: number;
  locked: boolean;
  prepared: boolean;
  consumed: boolean;
}

export type DayKey = 'lunes' | 'martes' | 'miercoles' | 'jueves' | 'viernes' | 'sabado' | 'domingo';

export interface DayMenu {
  desayuno: MealSlotState;
  comida: MealSlotState;
  cena: MealSlotState;
  colacion?: MealSlotState;
  bebidas: string;
}

export interface WeeklyMenu {
  id: string;
  userId: string;
  weekKey: string; // e.g., '2026-W48'
  label: string;
  isFavorite: boolean;
  days: Record<DayKey, DayMenu>;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PantryItem {
  id: string;
  userId: string;
  name: string;
  category: ShoppingCategory;
  quantity: number;
  unit: string;
  purchaseDate: string;
  expiryDate: string;
  location: 'Despensa' | 'Refrigerador' | 'Congelador';
  wasted?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShoppingItem {
  id: string;
  userId: string;
  weekKey: string;
  name: string;
  category: ShoppingCategory;
  quantity: number;
  unit: string;
  estimatedPrice: number;
  actualPrice?: number;
  purchased: boolean;
  isManual: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HydrationLog {
  id: string;
  userId: string;
  dateKey: string;
  time: string;
  amountMl: number;
  drinkType: string;
  hydrationFactor: number;
  effectiveMl: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SleepLog {
  id: string;
  userId: string;
  dateKey: string;
  nocturiaCount: number;
  bedTime: string;
  wakeTime: string;
  quality: number; // 1-5
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WeightLog {
  id: string;
  userId: string;
  date: string;
  weightKg: number;
  heightCm: number;
  bmi: number;
  waistCm?: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityLog {
  id: string;
  userId: string;
  date: string;
  type: string;
  minutes: number;
  distanceKm?: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HabitItem {
  id: string;
  userId: string;
  title: string;
  category: string;
  paused: boolean;
  completedDates: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HealthGoal {
  id: string;
  userId: string;
  title: string;
  timeframe: 'diaria' | 'semanal' | 'mensual' | 'trimestral';
  category: string;
  completed: boolean;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicalAppointment {
  id: string;
  userId: string;
  title: string;
  kind: 'consulta' | 'estudio';
  windowLabel?: string;
  doctor?: string;
  specialty?: string;
  dateTime?: string;
  address?: string;
  phone?: string;
  reason?: string;
  questions?: string[];
  diagnosis?: string;
  medications?: string;
  instructions?: string;
  attachmentName?: string;
  reminderMinutes?: number;
  status: 'sugerido' | 'programado' | 'completado';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyTaskState {
  id: string;
  userId: string;
  dateKey: string;
  completedIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}
