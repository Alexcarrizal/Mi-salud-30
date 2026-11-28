import { LabIndicator } from '../types/health';
import { classifyLabIndicator, getTodayKey } from './healthUtils';
import { auth } from './firebase';

export const LAB_UPLOAD_CATEGORIES = [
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
const MAX_SAFE_BASE64_CHARS = 1_800_000; // ~1.35 MB binary -> safely under Vercel's 4.5 MB request cap

export interface ExtractedLabDraft {
  id: string;
  date: string;
  labName: string;
  category: string;
  fasting: boolean;
  indicators: LabIndicator[];
  medicalNotes: string;
  attachmentNames: string[];
}

export interface FileQueueItem {
  id: string;
  file: File;
  status: 'pending' | 'processing' | 'done' | 'error';
  indicatorCount?: number;
  category?: string;
  error?: string;
  extracted?: ExtractedLabDraft;
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|bmp|gif|jfif|heic|heif)$/i.test(file.name)
  );
}

function makeIndicatorKey(name: string): string {
  const key = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return key || 'indicador';
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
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
}

/**
 * Adaptively compresses images via canvas so every single photo is guaranteed
 * to stay crisp for OCR and comfortably below serverless body size limits.
 */
export async function prepareLabFilePayload(
  file: File
): Promise<{ base64: string; mimeType: string }> {
  const pdf = isPdfFile(file);
  if (pdf) {
    if (file.size > 3.2 * 1024 * 1024) {
      throw new Error('El PDF supera los 3.2 MB. Comprímelo o sube fotos de cada hoja.');
    }
    const dataUrl = await readAsDataUrl(file);
    return {
      base64: dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl,
      mimeType: 'application/pdf',
    };
  }

  if (file.size > 15 * 1024 * 1024) {
    throw new Error('La imagen supera los 15 MB. Intenta con una foto más ligera.');
  }

  const dataUrl = await readAsDataUrl(file);
  const rawBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

  // Keep small standard JPG/PNG/WebP directly when already well under threshold
  if (
    STANDARD_IMAGE_MIMES.has(file.type) &&
    file.size <= 650 * 1024 &&
    rawBase64.length <= 950_000
  ) {
    return { base64: rawBase64, mimeType: file.type };
  }

  const img = await loadImageElement(dataUrl);
  const steps: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1600, quality: 0.82 },
    { maxDim: 1300, quality: 0.72 },
    { maxDim: 1050, quality: 0.62 },
  ];

  let lastBase64 = rawBase64;
  for (const step of steps) {
    const scale = Math.min(1, step.maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const encoded = canvas.toDataURL('image/jpeg', step.quality);
    lastBase64 = encoded.includes(',') ? encoded.split(',')[1] : encoded;
    if (lastBase64.length <= MAX_SAFE_BASE64_CHARS) {
      return { base64: lastBase64, mimeType: 'image/jpeg' };
    }
  }

  return { base64: lastBase64, mimeType: 'image/jpeg' };
}

async function fetchExtractWithRetry(
  fileBase64: string,
  mimeType: string
): Promise<{ status: number; ok: boolean; data: { error?: string; extracted?: Record<string, unknown> } }> {
  let forceRefresh = false;

  for (let attempt = 0; attempt < 3; attempt++) {
    const token = auth.currentUser ? await auth.currentUser.getIdToken(forceRefresh) : '';
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    let resp: Response;
    try {
      resp = await fetch('/api/ai/extract-lab', {
        method: 'POST',
        headers,
        body: JSON.stringify({ fileBase64, mimeType }),
      });
    } catch {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1400 * (attempt + 1)));
        continue;
      }
      throw new Error('Sin conexión con el servidor. Revisa tu internet y reintenta.');
    }

    if (resp.status === 401 && !forceRefresh) {
      forceRefresh = true;
      continue;
    }

    const rawText = await resp.text();
    let parsed: { error?: string; extracted?: Record<string, unknown> } | null = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    const retryable = [429, 502, 503, 504].includes(resp.status);
    if (retryable && attempt < 2) {
      await new Promise((r) => setTimeout(r, 1800 * (attempt + 1)));
      continue;
    }

    if (!parsed) {
      if (resp.status === 413) {
        throw new Error('El archivo es demasiado pesado. Intenta con una foto más ligera.');
      }
      if (resp.status === 504) {
        throw new Error('El análisis tardó demasiado. Reintenta con esta imagen.');
      }
      throw new Error(`Respuesta inesperada del servidor (HTTP ${resp.status}).`);
    }

    return { status: resp.status, ok: resp.ok, data: parsed };
  }

  throw new Error('No se pudo completar el análisis tras varios intentos.');
}

export async function extractLabFromFile(file: File): Promise<ExtractedLabDraft> {
  if (!isPdfFile(file) && !isImageFile(file)) {
    throw new Error('Formato no compatible. Sube fotos (JPG, PNG, WebP) o PDF.');
  }

  const { base64, mimeType } = await prepareLabFilePayload(file);
  const { ok, status, data } = await fetchExtractWithRetry(base64, mimeType);
  if (!ok) {
    throw new Error(data.error || `No se pudo leer este archivo (HTTP ${status}).`);
  }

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

  const indicators: LabIndicator[] = Array.isArray(ext.indicators)
    ? ext.indicators
        .filter((item) => item && typeof item.name === 'string' && item.name.trim().length > 0)
        .slice(0, 60)
        .map((item) => {
          const base: Partial<LabIndicator> = {
            key: makeIndicatorKey(item.name),
            name: item.name.trim(),
            numericValue:
              typeof item.numericValue === 'number' && Number.isFinite(item.numericValue)
                ? item.numericValue
                : undefined,
            textValue: typeof item.textValue === 'string' && item.textValue.trim() ? item.textValue.trim() : undefined,
            unit: typeof item.unit === 'string' ? item.unit.trim() : '',
            labRefText: typeof item.labRefText === 'string' ? item.labRefText.trim() : '',
            labMin:
              typeof item.labMin === 'number' && Number.isFinite(item.labMin)
                ? item.labMin
                : undefined,
            labMax:
              typeof item.labMax === 'number' && Number.isFinite(item.labMax)
                ? item.labMax
                : undefined,
          };
          return {
            ...base,
            status: classifyLabIndicator(base),
          } as LabIndicator;
        })
    : [];

  if (indicators.length === 0) {
    throw new Error('No se detectaron indicadores legibles en esta imagen.');
  }

  const validDate = ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date) ? ext.date : getTodayKey();
  const category = (ext.category || 'Otro estudio').trim().slice(0, 80) || 'Otro estudio';

  return {
    id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date: validDate,
    labName: (ext.labName || 'Laboratorio clínico').trim().slice(0, 160),
    category,
    fasting: typeof ext.fasting === 'boolean' ? ext.fasting : true,
    indicators,
    medicalNotes: '',
    attachmentNames: [file.name],
  };
}

/**
 * Merges multi-page extractions that share the same category & date into one study
 * (respecting Firestore's 60-indicator limit per report) while keeping distinct
 * clinical categories (e.g. Química sanguínea, Biometría hemática, EGO) cleanly separated.
 */
export function groupExtractedDrafts(drafts: ExtractedLabDraft[]): ExtractedLabDraft[] {
  const grouped: ExtractedLabDraft[] = [];

  for (const draft of drafts) {
    const existing = grouped.find(
      (g) =>
        g.category.toLowerCase() === draft.category.toLowerCase() &&
        g.date === draft.date &&
        g.indicators.length + draft.indicators.length <= 60
    );

    if (!existing) {
      grouped.push({
        ...draft,
        indicators: [...draft.indicators],
        attachmentNames: [...draft.attachmentNames],
      });
      continue;
    }

    const byKey = new Map<string, LabIndicator>();
    for (const ind of existing.indicators) {
      byKey.set(ind.key || makeIndicatorKey(ind.name), ind);
    }
    for (const ind of draft.indicators) {
      const k = ind.key || makeIndicatorKey(ind.name);
      const prev = byKey.get(k);
      if (!prev || (prev.numericValue === undefined && ind.numericValue !== undefined)) {
        byKey.set(k, ind);
      }
    }

    const merged = Array.from(byKey.values());
    if (merged.length <= 60) {
      existing.indicators = merged;
      if (existing.labName === 'Laboratorio clínico' && draft.labName !== 'Laboratorio clínico') {
        existing.labName = draft.labName;
      }
      for (const name of draft.attachmentNames) {
        if (!existing.attachmentNames.includes(name)) {
          existing.attachmentNames.push(name);
        }
      }
    } else {
      grouped.push({
        ...draft,
        indicators: [...draft.indicators],
        attachmentNames: [...draft.attachmentNames],
      });
    }
  }

  return grouped;
}
