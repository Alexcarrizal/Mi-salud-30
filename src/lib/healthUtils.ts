import jsPDF from 'jspdf';
import {
  DayKey,
  LabIndicator,
  LabIndicatorStatus,
  LabReport,
  MedicalAppointment,
  PantryItem,
  ShoppingCategory,
  ShoppingItem,
  UserProfile,
  WeeklyMenu,
} from '../types/health';
import { getRecipeById } from '../data/recipesCatalog';

export const DAY_KEYS: DayKey[] = [
  'lunes',
  'martes',
  'miercoles',
  'jueves',
  'viernes',
  'sabado',
  'domingo',
];

export const DAY_LABELS: Record<DayKey, string> = {
  lunes: 'Lunes',
  martes: 'Martes',
  miercoles: 'Miércoles',
  jueves: 'Jueves',
  viernes: 'Viernes',
  sabado: 'Sábado',
  domingo: 'Domingo',
};

export const SHOPPING_CATEGORIES: ShoppingCategory[] = [
  'Frutas',
  'Verduras',
  'Carnes y pescado',
  'Huevos',
  'Lácteos',
  'Cereales',
  'Legumbres',
  'Enlatados',
  'Condimentos',
  'Otros',
];

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  const rand = Math.random().toString(36).slice(2, 9);
  return `${cleanPrefix}-${Date.now()}-${rand}`;
}

export function getTodayKey(timezone = 'America/Mexico_City'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '01';
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function getCurrentHHMM(timezone = 'America/Mexico_City'): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const rawHour = get('hour');
    const hour = rawHour === '24' ? '00' : rawHour;
    return `${hour}:${get('minute')}`;
  } catch {
    return new Date().toTimeString().slice(0, 5);
  }
}

export function formatSpanishDate(dateStr?: string): string {
  const d = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return dateStr || '';
  return new Intl.DateTimeFormat('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function getDayKeyForToday(): DayKey {
  const map: DayKey[] = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
  return map[new Date().getDay()] || 'lunes';
}

function getISOWeekKeyFromUTC(utcDate: Date): string {
  const d = new Date(Date.UTC(utcDate.getUTCFullYear(), utcDate.getUTCMonth(), utcDate.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getISOWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  return getISOWeekKeyFromUTC(d);
}

export function getMondayDateForWeekKey(weekKey: string): Date {
  const match = weekKey.match(/^(\d{4})-W(\d{2})$/);
  if (!match) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - (dayNum - 1));
    return d;
  }
  const year = parseInt(match[1], 10);
  const week = parseInt(match[2], 10);
  const jan4 = new Date(Date.UTC(year, 0, 4, 12, 0, 0));
  const jan4Day = jan4.getUTCDay() || 7;
  const monday = new Date(jan4.getTime() + ((week - 1) * 7 - (jan4Day - 1)) * 86400000);
  return monday;
}

export function shiftWeekKey(weekKey: string, deltaWeeks: number): string {
  const monday = getMondayDateForWeekKey(weekKey);
  monday.setUTCDate(monday.getUTCDate() + deltaWeeks * 7);
  return getISOWeekKeyFromUTC(monday);
}

const SPANISH_MONTHS_LONG = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const SPANISH_MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

export function formatWeekDateRange(weekKey: string): string {
  const monday = getMondayDateForWeekKey(weekKey);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  const mDay = monday.getUTCDate();
  const mMonth = SPANISH_MONTHS_LONG[monday.getUTCMonth()];
  const mYear = monday.getUTCFullYear();
  const sDay = sunday.getUTCDate();
  const sMonth = SPANISH_MONTHS_LONG[sunday.getUTCMonth()];
  const sYear = sunday.getUTCFullYear();

  if (mYear !== sYear) {
    return `Del ${mDay} de ${mMonth} de ${mYear} al ${sDay} de ${sMonth} de ${sYear}`;
  }
  if (monday.getUTCMonth() === sunday.getUTCMonth()) {
    return `Del ${mDay} al ${sDay} de ${mMonth}`;
  }
  return `Del ${mDay} de ${mMonth} al ${sDay} de ${sMonth}`;
}

export function formatWeekFullSpan(weekKey: string): string {
  const monday = getMondayDateForWeekKey(weekKey);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  const mDay = monday.getUTCDate();
  const mMonth = SPANISH_MONTHS_LONG[monday.getUTCMonth()];
  const sDay = sunday.getUTCDate();
  const sMonth = SPANISH_MONTHS_LONG[sunday.getUTCMonth()];
  return `Inicia lunes ${mDay} de ${mMonth} · Termina domingo ${sDay} de ${sMonth}`;
}

export function getWeekRelativeLabel(weekKey: string): string {
  const current = getISOWeekKey();
  const currentMon = getMondayDateForWeekKey(current).getTime();
  const targetMon = getMondayDateForWeekKey(weekKey).getTime();
  const diffWeeks = Math.round((targetMon - currentMon) / (7 * 86400000));
  if (diffWeeks === 0) return 'Semana actual';
  if (diffWeeks === 1) return 'Próxima semana';
  if (diffWeeks === -1) return 'Semana anterior';
  if (diffWeeks > 1) return `En ${diffWeeks} semanas`;
  return `Hace ${Math.abs(diffWeeks)} semanas`;
}

export function formatWeekLabel(weekKey: string): string {
  const range = formatWeekDateRange(weekKey);
  return `Semana ${range.charAt(0).toLowerCase()}${range.slice(1)}`;
}

export function formatDayDateInWeek(weekKey: string, dayKey: DayKey): { short: string; full: string } {
  const idx = DAY_KEYS.indexOf(dayKey);
  const monday = getMondayDateForWeekKey(weekKey);
  const d = new Date(monday.getTime() + Math.max(0, idx) * 86400000);
  const day = d.getUTCDate();
  const shortMonth = SPANISH_MONTHS_SHORT[d.getUTCMonth()];
  const longMonth = SPANISH_MONTHS_LONG[d.getUTCMonth()];
  return {
    short: `${day} ${shortMonth}`,
    full: `${DAY_LABELS[dayKey]} ${day} de ${longMonth}`,
  };
}

export function calculateBMI(weightKg: number, heightCm: number): number {
  if (!weightKg || !heightCm) return 0;
  const m = heightCm / 100;
  return Number((weightKg / (m * m)).toFixed(2));
}

export function getBMICategory(bmi: number): string {
  if (bmi < 18.5) return 'Bajo peso';
  if (bmi < 25) return 'Peso saludable';
  if (bmi < 30) return 'Sobrepeso';
  return 'Obesidad grado I+';
}

export interface ParsedReferenceRange {
  min?: number;
  max?: number;
  minExclusive?: boolean;
  maxExclusive?: boolean;
}

function normalizeRefNumbers(raw: string): string {
  return raw
    .replace(/[\u00A0\u200B\uFEFF]/g, ' ')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212\uFF0D]/g, '-')
    // Remove thousands separators like 150,000 -> 150000
    .replace(/(\d{1,3}),(\d{3})(?!\d)/g, '$1$2')
    // Convert decimal commas like 0,70 -> 0.70
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2');
}

function parseSingleRangeSegment(segment: string): ParsedReferenceRange {
  const cleaned = normalizeRefNumbers(segment).trim();
  if (!cleaned) return {};

  // Strip scientific notation multipliers like "x10^3/uL", "×10^6", or "10^3" without touching numbers like 100 or 109
  const withoutUnits = cleaned.replace(/(?:[x×]\s*10\s*\^?\s*\d+|\b10\s*\^\s*\d+)\b/gi, '');

  // 1. Explicit interval: "0.70 - 1.33", "60 a 109", "7 al 55", "1.005~1.030"
  const rangeMatch = withoutUnits.match(
    /(-?\d+(?:\.\d+)?)\s*(?:%|[a-zA-Z/µμ°²³]*)\s*(?:-|~|\ba\b|\bal\b|\bto\b|\bhasta\b)\s*(-?\d+(?:\.\d+)?)/i
  );
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      return { min, max };
    }
  }

  // 2. Upper bound: "< 4.0", "<= 200", "≤ 55", "Menor de 150", "Menor a 200", "Hasta 40", "Máximo 1.33"
  const upperMatch = withoutUnits.match(
    /(<=|≤|<|\bmenor(?:es)?\s+(?:de|a|o\s+igual\s+a)\b|\bhasta\b|\bm[aá]ximo\b|\bno\s+mayor\s+(?:de|a)\b)\s*(-?\d+(?:\.\d+)?)/i
  );
  if (upperMatch) {
    const op = upperMatch[1].toLowerCase().trim();
    const max = Number(upperMatch[2]);
    if (Number.isFinite(max)) {
      const inclusive =
        op === '<=' ||
        op === '≤' ||
        op.includes('igual') ||
        op.includes('hasta') ||
        op.includes('max') ||
        op.includes('máx') ||
        op.includes('no mayor');
      return { max, maxExclusive: !inclusive };
    }
  }

  // 3. Lower bound: "> 60", ">= 40", "≥ 60", "Mayor de 60", "Mayor a 40", "Mínimo 40"
  const lowerMatch = withoutUnits.match(
    /(>=|≥|>|\bmayor(?:es)?\s+(?:de|a|o\s+igual\s+a)\b|\bm[ií]nimo\b|\bdesde\b)\s*(-?\d+(?:\.\d+)?)/i
  );
  if (lowerMatch) {
    const op = lowerMatch[1].toLowerCase().trim();
    const min = Number(lowerMatch[2]);
    if (Number.isFinite(min)) {
      const inclusive =
        op === '>=' ||
        op === '≥' ||
        op.includes('igual') ||
        op.includes('min') ||
        op.includes('mín') ||
        op.includes('desde');
      return { min, minExclusive: !inclusive };
    }
  }

  return {};
}

export function parseLabReferenceRange(refText?: string): ParsedReferenceRange {
  if (!refText || typeof refText !== 'string') return {};
  const trimmed = refText.trim();
  if (!trimmed) return {};

  const segments = trimmed
    .split(/[;|\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length > 1) {
    // Prioritize healthy/normal tier in multi-tier references (e.g. "Deseable < 200; Riesgo 200-239; Elevado > 240")
    const normalTier = segments.find((s) =>
      /\b(deseable|normal|optimo|óptimo|ideal|bajo\s+riesgo|sin\s+riesgo|referencia)\b/i.test(s)
    );
    if (normalTier) {
      const parsed = parseSingleRangeSegment(normalTier);
      if (parsed.min !== undefined || parsed.max !== undefined) return parsed;
    }

    for (const seg of segments) {
      const parsed = parseSingleRangeSegment(seg);
      if (parsed.min !== undefined || parsed.max !== undefined) return parsed;
    }
  }

  return parseSingleRangeSegment(trimmed);
}

export function resolveLabBounds(ind: Partial<LabIndicator>): ParsedReferenceRange {
  const parsed = parseLabReferenceRange(ind.labRefText);
  if (parsed.min !== undefined || parsed.max !== undefined) {
    return parsed;
  }
  const min = typeof ind.labMin === 'number' && Number.isFinite(ind.labMin) ? ind.labMin : undefined;
  const max = typeof ind.labMax === 'number' && Number.isFinite(ind.labMax) ? ind.labMax : undefined;
  return { min, max };
}

function getNumericLabValue(ind: Partial<LabIndicator>): number | undefined {
  const rawNum: unknown = ind.numericValue;
  if (typeof rawNum === 'number' && Number.isFinite(rawNum)) {
    return rawNum;
  }
  if (typeof rawNum === 'string') {
    const normalized = rawNum.trim().replace(',', '.');
    if (/^-?\d+(?:\.\d+)?$/.test(normalized)) {
      const parsed = Number(normalized);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  if (typeof ind.textValue === 'string') {
    const normalized = ind.textValue.trim().replace(',', '.');
    if (/^-?\d+(?:\.\d+)?$/.test(normalized)) {
      const parsed = Number(normalized);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

export function classifyLabIndicator(ind: Partial<LabIndicator>): LabIndicatorStatus {
  const val = getNumericLabValue(ind);
  if (val === undefined) {
    return ind.status || 'dentro_rango';
  }

  const key = `${ind.key || ''} ${ind.name || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Priority clinical thresholds requiring medical evaluation
  if ((key.includes('psa') || key.includes('prostatic')) && val >= 4.0) {
    return 'valoracion_medica';
  }
  if (key.includes('tfge') || key.includes('filtracion glomerular') || key.includes('egfr')) {
    if (val < 60) return 'valoracion_medica';
    if (val < 75) return 'cercano_limite';
  }
  if (key.includes('albumina_creatinina') || (key.includes('albumina') && key.includes('creatinina'))) {
    if (val >= 30) return 'valoracion_medica';
    if (val >= 20) return 'cercano_limite';
  }

  const { min, max, minExclusive, maxExclusive } = resolveLabBounds(ind);

  // Strict out-of-range checks against reference interval
  if (max !== undefined && (maxExclusive ? val >= max : val > max)) {
    return 'elevado';
  }
  if (min !== undefined && val < min) {
    return 'bajo';
  }
  if (min !== undefined && minExclusive && val === min) {
    return 'cercano_limite';
  }

  // Fasting glucose ADA prediabetes threshold inside broader lab upper range (e.g. 60-109)
  if (
    key.includes('glucosa') &&
    !key.includes('promedio') &&
    !key.includes('orina') &&
    !key.includes('ego') &&
    val >= 100 &&
    val <= 109
  ) {
    return 'cercano_limite';
  }

  // Near upper limit (top 10% of interval when bounded on both sides, or >= 92% of upper-only bound)
  if (max !== undefined) {
    if (min !== undefined) {
      const span = max - min;
      if (span > 0 && val >= min + span * 0.9) {
        return 'cercano_limite';
      }
    } else if (max > 0 && val >= max * 0.92) {
      return 'cercano_limite';
    }
  }

  return 'dentro_rango';
}

export function normalizeLabIndicator(ind: LabIndicator): LabIndicator {
  const bounds = resolveLabBounds(ind);
  const labMin = bounds.min;
  const labMax = bounds.max;
  const status = classifyLabIndicator({ ...ind, labMin, labMax });

  const normalized: LabIndicator = {
    ...ind,
    status,
  };
  if (labMin !== undefined) {
    normalized.labMin = labMin;
  } else {
    delete normalized.labMin;
  }
  if (labMax !== undefined) {
    normalized.labMax = labMax;
  } else {
    delete normalized.labMax;
  }
  return normalized;
}

export function normalizeLabReport(report: LabReport): LabReport {
  if (!report || !Array.isArray(report.indicators)) return report;
  return {
    ...report,
    indicators: report.indicators.map(normalizeLabIndicator),
  };
}

export function getLabStatusDisplay(status: LabIndicatorStatus): {
  label: string;
  shortPrefix: string;
  textClass: string;
  bgClass: string;
  rowClass: string;
  valueClass: string;
  nameClass: string;
  cardClass: string;
} {
  switch (status) {
    case 'valoracion_medica':
      return {
        label: 'Requiere valoración médica',
        shortPrefix: '▲',
        textClass: 'text-red-700 dark:text-red-300 font-bold',
        bgClass: 'bg-red-50 dark:bg-red-950/50 border-red-300 dark:border-red-800',
        rowClass: 'bg-red-100/75 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-950/70',
        valueClass: 'text-red-700 dark:text-red-300 font-bold text-[15px]',
        nameClass: 'font-bold text-red-950 dark:text-red-100',
        cardClass: 'bg-red-50/60 dark:bg-red-950/30 border-red-300 dark:border-red-800/80',
      };
    case 'elevado':
      return {
        label: 'Elevado',
        shortPrefix: '↑',
        textClass: 'text-rose-700 dark:text-rose-300 font-bold',
        bgClass: 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800',
        rowClass: 'bg-rose-50/95 dark:bg-rose-950/40 hover:bg-rose-100/75 dark:hover:bg-rose-950/60',
        valueClass: 'text-rose-700 dark:text-rose-300 font-bold text-[15px]',
        nameClass: 'font-bold text-rose-950 dark:text-rose-100',
        cardClass: 'bg-rose-50/55 dark:bg-rose-950/25 border-rose-300 dark:border-rose-800/80',
      };
    case 'bajo':
      return {
        label: 'Bajo',
        shortPrefix: '↓',
        textClass: 'text-sky-700 dark:text-sky-300 font-bold',
        bgClass: 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-800',
        rowClass: 'bg-sky-50/75 dark:bg-sky-950/30 hover:bg-sky-100/60 dark:hover:bg-sky-950/50',
        valueClass: 'text-sky-700 dark:text-sky-300 font-bold',
        nameClass: 'font-semibold text-sky-950 dark:text-sky-100',
        cardClass: 'bg-sky-50/40 dark:bg-sky-950/20 border-sky-200 dark:border-sky-900',
      };
    case 'cercano_limite':
      return {
        label: 'Cercano al límite',
        shortPrefix: '',
        textClass: 'text-amber-700 dark:text-amber-300 font-semibold',
        bgClass: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900',
        rowClass: 'bg-amber-50/40 dark:bg-amber-950/15 hover:bg-amber-50/70 dark:hover:bg-amber-950/25',
        valueClass: 'text-amber-800 dark:text-amber-200 font-semibold',
        nameClass: 'font-medium text-slate-900 dark:text-slate-100',
        cardClass: 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-900/70',
      };
    default:
      return {
        label: 'Dentro del rango',
        shortPrefix: '',
        textClass: 'text-emerald-700 dark:text-emerald-400 font-medium',
        bgClass: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900',
        rowClass: 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30',
        valueClass: 'text-slate-900 dark:text-white font-semibold',
        nameClass: 'font-medium text-slate-900 dark:text-slate-100',
        cardClass: 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800',
      };
  }
}

export interface ComputedShoppingEntry {
  key: string;
  name: string;
  category: ShoppingCategory;
  neededQty: number;
  unit: string;
  pantryQty: number;
  toBuyQty: number;
  estimatedPrice: number;
  actualPrice?: number;
  purchased: boolean;
  isManual: boolean;
  overrideId?: string;
}

export function computeShoppingList(
  menu: WeeklyMenu | undefined,
  pantry: PantryItem[],
  savedItems: ShoppingItem[],
  weekKey: string
): ComputedShoppingEntry[] {
  const agg = new Map<
    string,
    {
      name: string;
      category: ShoppingCategory;
      neededQty: number;
      unit: string;
      estimatedPrice: number;
    }
  >();

  if (menu) {
    for (const dayKey of DAY_KEYS) {
      const day = menu.days[dayKey];
      if (!day) continue;
      const slots = [day.desayuno, day.comida, day.cena, ...(day.colacion ? [day.colacion] : [])];
      for (const slot of slots) {
        if (!slot) continue;
        const recipe = getRecipeById(slot.recipeId);
        const multiplier = (slot.portions || 1) / (recipe.portions || 1);
        for (const ing of recipe.ingredients) {
          const normKey = `${ing.name.toLowerCase().trim()}__${ing.unit.toLowerCase().trim()}`;
          const existing = agg.get(normKey);
          const qty = Number((ing.quantity * multiplier).toFixed(2));
          const cost = Number((ing.estimatedUnitCostMxn * multiplier).toFixed(2));
          if (existing) {
            existing.neededQty = Number((existing.neededQty + qty).toFixed(2));
            existing.estimatedPrice = Number((existing.estimatedPrice + cost).toFixed(2));
          } else {
            agg.set(normKey, {
              name: ing.name,
              category: ing.shoppingCategory,
              neededQty: qty,
              unit: ing.unit,
              estimatedPrice: cost,
            });
          }
        }
      }
    }
  }

  const weekOverrides = savedItems.filter((s) => s.weekKey === weekKey);
  const overrideByKey = new Map<string, ShoppingItem>();
  for (const ov of weekOverrides) {
    if (!ov.isManual) {
      const normKey = `${ov.name.toLowerCase().trim()}__${ov.unit.toLowerCase().trim()}`;
      overrideByKey.set(normKey, ov);
    }
  }

  const result: ComputedShoppingEntry[] = [];

  for (const [key, item] of agg.entries()) {
    const pantryMatches = pantry.filter(
      (p) =>
        !p.wasted &&
        p.name.toLowerCase().trim() === item.name.toLowerCase().trim() &&
        p.unit.toLowerCase().trim() === item.unit.toLowerCase().trim()
    );
    const pantryQty = Number(pantryMatches.reduce((acc, p) => acc + p.quantity, 0).toFixed(2));
    const override = overrideByKey.get(key);
    const neededQty = override ? override.quantity : item.neededQty;
    const toBuyQty = Math.max(0, Number((neededQty - pantryQty).toFixed(2)));
    const ratio = neededQty > 0 ? toBuyQty / neededQty : 0;
    const estPrice = override?.estimatedPrice ?? Math.round(item.estimatedPrice * ratio);

    result.push({
      key,
      name: item.name,
      category: item.category,
      neededQty,
      unit: item.unit,
      pantryQty,
      toBuyQty,
      estimatedPrice: estPrice,
      actualPrice: override?.actualPrice,
      purchased: override?.purchased ?? toBuyQty === 0,
      isManual: false,
      overrideId: override?.id,
    });
  }

  // Add manual items
  for (const m of weekOverrides.filter((s) => s.isManual)) {
    result.push({
      key: `manual__${m.id}`,
      name: m.name,
      category: m.category,
      neededQty: m.quantity,
      unit: m.unit,
      pantryQty: 0,
      toBuyQty: m.quantity,
      estimatedPrice: m.estimatedPrice || 0,
      actualPrice: m.actualPrice,
      purchased: m.purchased,
      isManual: true,
      overrideId: m.id,
    });
  }

  return result.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export interface MealPrepSession {
  dayLabel: string;
  focus: string;
  tasks: { title: string; storage: string; duration: string }[];
}

export function generateMealPrepPlan(menu: WeeklyMenu | undefined): MealPrepSession[] {
  const firstHalfDays: DayKey[] = ['lunes', 'martes', 'miercoles'];
  const secondHalfDays: DayKey[] = ['jueves', 'viernes', 'sabado', 'domingo'];

  const inspectProteinsAndGrains = (days: DayKey[]) => {
    let hasChicken = false;
    let hasRice = false;
    let hasLentils = false;
    let hasVeggies = false;
    let hasFish = false;

    if (menu) {
      for (const dk of days) {
        const d = menu.days[dk];
        if (!d) continue;
        const ids = [d.desayuno.recipeId, d.comida.recipeId, d.cena.recipeId];
        for (const id of ids) {
          const r = getRecipeById(id);
          const n = r.name.toLowerCase();
          if (n.includes('pollo')) hasChicken = true;
          if (n.includes('arroz')) hasRice = true;
          if (n.includes('lentejas')) hasLentils = true;
          if (n.includes('pescado')) hasFish = true;
          if (n.includes('verdura') || n.includes('ensalada') || n.includes('nopales') || n.includes('brócoli')) {
            hasVeggies = true;
          }
        }
      }
    }

    const tasks: { title: string; storage: string; duration: string }[] = [];
    if (hasChicken) {
      tasks.push({
        title: 'Cocer o asar 2–3 porciones de pechuga de pollo sin piel (alcanzar 74 °C internos)',
        storage: 'Refrigerador en recipientes herméticos individuales',
        duration: 'Hasta 3 días en refrigeración o 30 días congelado',
      });
    }
    if (hasRice) {
      tasks.push({
        title: 'Cocer 1 taza de arroz integral y dividir en porciones de 1/2 taza',
        storage: 'Enfriar rápido y refrigerar tapado',
        duration: 'Hasta 3–4 días en refrigeración',
      });
    }
    if (hasLentils) {
      tasks.push({
        title: 'Preparar una olla de lentejas con zanahoria y calabacita (2 porciones)',
        storage: 'Refrigerador o congelador en porciones individuales',
        duration: 'Hasta 4 días en refrigeración o 2 meses en congelador',
      });
    }
    if (hasVeggies) {
      tasks.push({
        title: 'Lavar, desinfectar y secar lechuga/espinacas; picar brócoli, zanahoria y calabacita',
        storage: 'Refrigerador con servilleta absorbente en recipiente tapado',
        duration: '3 a 4 días frescas y listas para usar',
      });
    }
    if (hasFish) {
      tasks.push({
        title: 'Pasar los filetes de pescado del congelador al refrigerador la noche previa a cocinarlos',
        storage: 'Descongelar siempre en refrigeración (nunca a temperatura ambiente)',
        duration: 'Cocinar al momento y consumir en máximo 24–48 horas',
      });
    }
    if (tasks.length === 0) {
      tasks.push({
        title: 'Lavar frutas y verduras frescas y organizar porciones de desayuno',
        storage: 'Refrigerador en recipientes limpios',
        duration: '3 días',
      });
    }
    return tasks;
  };

  return [
    {
      dayLabel: 'Domingo (Preparación 1 de 2)',
      focus: 'Base para Lunes, Martes y Miércoles',
      tasks: inspectProteinsAndGrains(firstHalfDays),
    },
    {
      dayLabel: 'Miércoles (Preparación 2 de 2)',
      focus: 'Base fresca para Jueves, Viernes, Sábado y Domingo',
      tasks: inspectProteinsAndGrains(secondHalfDays),
    },
  ];
}

export function playSoftAlertTone(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.56);
  } catch {
    // Audio playback blocked before user gesture
  }
}

// === EXPORTERS (PDF & CSV) ===

export function exportLabsCSV(reports: LabReport[]): void {
  const rows = [['Fecha', 'Categoría', 'Laboratorio', 'Indicador', 'Resultado', 'Unidad', 'Referencia Lab', 'Estado', 'Notas']];
  for (const r of reports) {
    for (const ind of r.indicators) {
      rows.push([
        r.date,
        r.category,
        r.labName || '',
        ind.name,
        ind.numericValue !== undefined ? String(ind.numericValue) : ind.textValue || '',
        ind.unit || '',
        ind.labRefText || '',
        getLabStatusDisplay(classifyLabIndicator(ind)).label,
        (ind.clinicalNote || r.medicalNotes || '').replace(/[\r\n,]+/g, ' '),
      ]);
    }
  }
  const csv = rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mi-salud-360-analisis-${getTodayKey()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportLabsPDF(profile: UserProfile, reports: LabReport[]): void {
  const doc = new jsPDF();
  let y = 18;
  doc.setFontSize(16);
  doc.text('Mi Salud 360 — Expediente de Análisis Clínicos', 14, y);
  y += 8;
  doc.setFontSize(10);
  doc.text(
    `Paciente: ${profile.displayName} | Edad: ${profile.age} años | Peso actual: ${profile.currentWeightKg} kg | IMC: ${calculateBMI(profile.currentWeightKg, profile.heightCm)}`,
    14,
    y
  );
  y += 6;
  doc.text(`Generado el: ${formatSpanishDate()} (Herramienta de organización personal, no sustituye valoración médica)`, 14, y);
  y += 10;

  for (const r of reports) {
    if (y > 265) {
      doc.addPage();
      y = 18;
    }
    doc.setFontSize(12);
    doc.text(`${r.category} — ${r.date}`, 14, y);
    y += 6;
    doc.setFontSize(9);
    for (const ind of r.indicators) {
      if (y > 278) {
        doc.addPage();
        y = 18;
      }
      const valStr = ind.numericValue !== undefined ? `${ind.numericValue} ${ind.unit}` : ind.textValue || '';
      const st = getLabStatusDisplay(classifyLabIndicator(ind)).label;
      doc.text(`• ${ind.name}: ${valStr}  (Ref: ${ind.labRefText}) — ${st}`, 16, y);
      y += 5;
    }
    y += 4;
  }

  doc.save(`mi-salud-360-analisis-${getTodayKey()}.pdf`);
}

export function exportWeeklyMenuPDF(menu: WeeklyMenu): void {
  const doc = new jsPDF();
  let y = 18;
  doc.setFontSize(14);
  doc.text(`Mi Salud 360 — Menú Semanal`, 14, y);
  y += 6;
  doc.setFontSize(10);
  doc.text(`${formatWeekLabel(menu.weekKey)} (${formatWeekFullSpan(menu.weekKey)})`, 14, y);
  y += 6;
  doc.setFontSize(9);
  doc.text('Estimaciones nutricionales aproximadas · Diseñado para preparaciones sencillas y económicas en México.', 14, y);
  y += 10;

  for (const dk of DAY_KEYS) {
    if (y > 250) {
      doc.addPage();
      y = 18;
    }
    const d = menu.days[dk];
    if (!d) continue;
    doc.setFontSize(12);
    doc.text(DAY_LABELS[dk], 14, y);
    y += 6;
    doc.setFontSize(9.5);
    doc.text(`  Desayuno: ${getRecipeById(d.desayuno.recipeId).name} (${d.desayuno.portions} porc.)`, 14, y);
    y += 5;
    doc.text(`  Comida: ${getRecipeById(d.comida.recipeId).name} (${d.comida.portions} porc.)`, 14, y);
    y += 5;
    doc.text(`  Cena: ${getRecipeById(d.cena.recipeId).name} (${d.cena.portions} porc.)`, 14, y);
    y += 5;
    if (d.colacion) {
      doc.text(`  Colación opcional: ${getRecipeById(d.colacion.recipeId).name}`, 14, y);
      y += 5;
    }
    doc.text(`  Bebidas: ${d.bebidas}`, 14, y);
    y += 8;
  }
  doc.save(`mi-salud-360-menu-${menu.weekKey}.pdf`);
}

export function exportShoppingListPDF(items: ComputedShoppingEntry[], weekKey: string): void {
  const doc = new jsPDF();
  let y = 18;
  doc.setFontSize(14);
  doc.text(`Mi Salud 360 — Lista de Compras`, 14, y);
  y += 6;
  doc.setFontSize(10);
  doc.text(`${formatWeekLabel(weekKey)} (${formatWeekFullSpan(weekKey)})`, 14, y);
  y += 6;
  const estTotal = items.reduce((a, b) => a + b.estimatedPrice, 0);
  doc.setFontSize(10);
  doc.text(`Presupuesto estimado: $${estTotal} MXN | Productos pendientes: ${items.filter((i) => !i.purchased).length}`, 14, y);
  y += 10;

  for (const cat of SHOPPING_CATEGORIES) {
    const group = items.filter((i) => i.category === cat);
    if (group.length === 0) continue;
    if (y > 260) {
      doc.addPage();
      y = 18;
    }
    doc.setFontSize(11);
    doc.text(cat, 14, y);
    y += 6;
    doc.setFontSize(9.5);
    for (const item of group) {
      if (y > 278) {
        doc.addPage();
        y = 18;
      }
      const mark = item.purchased ? '[x]' : '[ ]';
      doc.text(
        `${mark} ${item.name} — Comprar: ${item.toBuyQty} ${item.unit} (En casa: ${item.pantryQty}) · Est: $${item.estimatedPrice} MXN`,
        16,
        y
      );
      y += 5;
    }
    y += 4;
  }

  doc.save(`mi-salud-360-compras-${weekKey}.pdf`);
}

export function exportMedicalSummaryPDF(
  profile: UserProfile,
  reports: LabReport[],
  appointments: MedicalAppointment[],
  summaryLines: string[]
): void {
  const doc = new jsPDF();
  let y = 18;
  doc.setFontSize(15);
  doc.text('Mi Salud 360 — Resumen para Consulta Médica', 14, y);
  y += 8;
  doc.setFontSize(9.5);
  doc.text(
    `Nombre: ${profile.displayName} | Sexo: ${profile.sex} | Edad: ${profile.age} años | Peso: ${profile.currentWeightKg} kg | Estatura: ${profile.heightCm} cm | IMC: ${calculateBMI(profile.currentWeightKg, profile.heightCm)}`,
    14,
    y
  );
  y += 6;
  doc.text(
    `Hipertensión conocida: ${profile.knownHypertension ? 'Sí' : 'No'} | Antec. fam. próstata: ${profile.familyHistoryProstateCancer ? 'Sí' : 'No'} | Medicamentos: ${profile.systemicMedications}`,
    14,
    y
  );
  y += 9;

  doc.setFontSize(11);
  doc.text('Resumen de evolución y hábitos recientes:', 14, y);
  y += 6;
  doc.setFontSize(9.5);
  for (const line of summaryLines) {
    if (y > 272) {
      doc.addPage();
      y = 18;
    }
    const split = doc.splitTextToSize(`• ${line}`, 180);
    doc.text(split, 16, y);
    y += split.length * 5;
  }

  y += 5;
  doc.setFontSize(11);
  doc.text('Indicadores clínicos más recientes que requieren seguimiento:', 14, y);
  y += 6;
  doc.setFontSize(9.5);
  const flagged = reports.flatMap((r) =>
    r.indicators
      .map((i) => ({ ind: i, liveStatus: classifyLabIndicator(i) }))
      .filter(({ liveStatus }) => liveStatus !== 'dentro_rango')
      .map(
        ({ ind: i, liveStatus }) =>
          `${r.date} — ${i.name}: ${i.numericValue ?? i.textValue} ${i.unit} (Ref: ${i.labRefText}) [${getLabStatusDisplay(liveStatus).label}]`
      )
  );
  for (const f of flagged.slice(0, 20)) {
    if (y > 272) {
      doc.addPage();
      y = 18;
    }
    doc.text(`• ${f}`, 16, y);
    y += 5;
  }

  y += 5;
  doc.setFontSize(11);
  doc.text('Preguntas preparadas para el médico:', 14, y);
  y += 6;
  doc.setFontSize(9.5);
  const questions = appointments.flatMap((a) => a.questions || []);
  for (const q of questions.slice(0, 15)) {
    if (y > 272) {
      doc.addPage();
      y = 18;
    }
    const split = doc.splitTextToSize(`• ${q}`, 180);
    doc.text(split, 16, y);
    y += split.length * 5;
  }

  doc.save(`mi-salud-360-resumen-consulta-${getTodayKey()}.pdf`);
}
