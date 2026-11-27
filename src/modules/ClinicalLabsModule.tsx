import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  FileUp,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useHealth } from '../context/HealthContext';
import { PRIORITY_MARKERS } from '../data/initialClinicalData';
import { LabIndicator, LabReport } from '../types/health';
import {
  classifyLabIndicator,
  exportLabsCSV,
  exportLabsPDF,
  getLabStatusDisplay,
  getTodayKey,
} from '../lib/healthUtils';
import { authedFetch } from '../lib/apiClient';
import { ConfirmDialog } from '../components/ConfirmDialog';

export const ClinicalLabsModule: React.FC = () => {
  const { profile, labReports, addLabReport, updateLabReport, deleteLabReport } = useHealth();
  const [subTab, setSubTab] = useState<'prioritarios' | 'expediente' | 'comparar'>('prioritarios');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [selectedTrendKey, setSelectedTrendKey] = useState<string>('psa_total');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingReport, setEditingReport] = useState<LabReport | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  // Form state for manual add / edit / AI OCR confirmation
  const [formDate, setFormDate] = useState(getTodayKey());
  const [formLabName, setFormLabName] = useState('');
  const [formCategory, setFormCategory] = useState('Química sanguínea');
  const [formCustomCategory, setFormCustomCategory] = useState('');
  const [formFasting, setFormFasting] = useState(true);
  const [formNotes, setFormNotes] = useState('');
  const [formAttachmentName, setFormAttachmentName] = useState('');
  const [formIndicators, setFormIndicators] = useState<LabIndicator[]>([
    {
      key: 'glucosa',
      name: 'Glucosa en ayunas',
      numericValue: 98,
      unit: 'mg/dL',
      labRefText: '60–109',
      labMin: 60,
      labMax: 109,
      status: 'dentro_rango',
    },
  ]);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrNotice, setOcrNotice] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  // Quick renal follow-up form (TFGe + Albúmina/Creatinina)
  const [showRenalQuick, setShowRenalQuick] = useState(false);
  const [tfgeVal, setTfgeVal] = useState('');
  const [acrVal, setAcrVal] = useState('');
  const [renalDate, setRenalDate] = useState(getTodayKey());

  const sortedReports = useMemo(
    () => [...labReports].sort((a, b) => b.date.localeCompare(a.date)),
    [labReports]
  );

  const categories = useMemo(() => {
    const set = new Set<string>(sortedReports.map((r) => r.category));
    return ['Todas', ...Array.from(set)];
  }, [sortedReports]);

  // Extract historical series for any indicator key
  const getIndicatorHistory = (key: string) => {
    const points: { date: string; value: number; labRef: string; notes: string }[] = [];
    const chronological = [...labReports].sort((a, b) => a.date.localeCompare(b.date));
    for (const r of chronological) {
      const match = r.indicators.find(
        (i) => i.key === key || i.name.toLowerCase().includes(key.replace(/_/g, ' '))
      );
      if (match && match.numericValue !== undefined) {
        points.push({
          date: r.date,
          value: match.numericValue,
          labRef: match.labRefText,
          notes: r.medicalNotes || '',
        });
      }
    }
    return points;
  };

  // All unique numeric indicator keys for trend comparison
  const comparableKeys = useMemo(() => {
    const map = new Map<string, { key: string; name: string; unit: string }>();
    for (const r of labReports) {
      for (const i of r.indicators) {
        if (i.numericValue !== undefined && !map.has(i.key)) {
          map.set(i.key, { key: i.key, name: i.name, unit: i.unit });
        }
      }
    }
    return Array.from(map.values());
  }, [labReports]);

  // Dynamic priority cards computed strictly from user's uploaded lab reports
  const dynamicPriorityCards = useMemo(() => {
    const chronological = [...labReports].sort((a, b) => a.date.localeCompare(b.date));
    const latestByKey = new Map<string, { ind: LabIndicator; date: string; reportNotes: string }>();
    for (const rep of chronological) {
      for (const ind of rep.indicators) {
        const k = ind.key || ind.name.toLowerCase();
        latestByKey.set(k, { ind, date: rep.date, reportNotes: rep.medicalNotes || '' });
      }
    }

    const flagged = Array.from(latestByKey.entries()).filter(
      ([, entry]) => entry.ind.status !== 'dentro_rango'
    );

    const priorityRank: Record<string, number> = {
      valoracion_medica: 0,
      elevado: 1,
      cercano_limite: 2,
      bajo: 3,
      dentro_rango: 4,
    };

    return flagged
      .sort((a, b) => (priorityRank[a[1].ind.status] ?? 9) - (priorityRank[b[1].ind.status] ?? 9))
      .map(([key, entry]) => {
        const known = PRIORITY_MARKERS.find(
          (pm) =>
            pm.key === key ||
            entry.ind.name.toLowerCase().includes(pm.shortName.toLowerCase())
        );
        return {
          key,
          indicator: entry.ind,
          date: entry.date,
          reportNotes: entry.reportNotes,
          knownMeta: known || null,
        };
      });
  }, [labReports]);

  const resetCreateForm = () => {
    setEditingReport(null);
    setFormDate(getTodayKey());
    setFormLabName('');
    setFormCategory('Química sanguínea');
    setFormCustomCategory('');
    setFormFasting(true);
    setFormNotes('');
    setFormAttachmentName('');
    setOcrNotice('');
    setOcrError('');
    setSaveError('');
    setFormIndicators([
      {
        key: 'indicador_1',
        name: '',
        numericValue: undefined,
        textValue: '',
        unit: 'mg/dL',
        labRefText: '',
        status: 'dentro_rango',
      },
    ]);
  };

  const openCreateModal = () => {
    resetCreateForm();
    setShowAddModal(true);
  };

  const openEditModal = (rep: LabReport) => {
    setEditingReport(rep);
    setFormDate(rep.date);
    setFormLabName(rep.labName || '');
    setFormCategory(rep.category);
    setFormCustomCategory('');
    setFormFasting(rep.fasting);
    setFormNotes(rep.medicalNotes || '');
    setFormAttachmentName(rep.attachmentName || '');
    setOcrNotice('');
    setOcrError('');
    setSaveError('');
    setFormIndicators(rep.indicators);
    setShowAddModal(true);
  };

  const isPdfFile = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImageFile = (file: File) =>
    file.type.startsWith('image/') ||
    /\.(jpe?g|png|webp|bmp|gif|jfif|heic|heif)$/i.test(file.name);

  const prepareFilePayload = async (file: File): Promise<{ base64: string; mimeType: string }> => {
    const standardImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const pdf = isPdfFile(file);
    // Compress large or non-standard photos so the JSON payload fits cleanly inside Vercel limits
    if (!pdf && (file.size > 850 * 1024 || !standardImageMimes.has(file.type))) {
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
    return { base64, mimeType: pdf ? 'application/pdf' : file.type || 'image/jpeg' };
  };

  const processSelectedLabFile = async (file: File) => {
    setOcrError('');
    setOcrNotice('');
    setSaveError('');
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
    setFormAttachmentName(file.name.slice(0, 200));
    try {
      const { base64, mimeType } = await prepareFilePayload(file);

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
          throw new Error('El archivo es demasiado pesado para procesarlo. Comprime el PDF o toma una foto más ligera.');
        }
        if (resp.status === 504) {
          throw new Error('El análisis tardó demasiado tiempo. Intenta subir una foto más nítida o por hoja.');
        }
        throw new Error(
          `El servidor devolvió una respuesta inesperada (HTTP ${resp.status}). Puedes intentar de nuevo o capturar los valores manualmente abajo.`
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
      if (ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date)) setFormDate(ext.date);
      if (ext.labName) setFormLabName(ext.labName);
      if (ext.category) setFormCategory(ext.category);
      if (typeof ext.fasting === 'boolean') setFormFasting(ext.fasting);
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
        setFormIndicators(mapped);
        setOcrNotice(
          'Valores extraídos automáticamente. Revisa cada cifra y rango de referencia antes de confirmar y guardar.'
        );
      } else {
        setOcrError('No se detectaron indicadores claros en el archivo. Puedes ingresarlos manualmente abajo.');
      }
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Error al procesar el documento.');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleFileOCR = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedLabFile(file);
  };

  const handleDirectUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    resetCreateForm();
    setShowAddModal(true);
    await processSelectedLabFile(file);
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError('');
    const cleaned = formIndicators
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
      setSaveError('Agrega al menos un indicador con nombre y valor antes de guardar.');
      return;
    }

    setSaving(true);
    try {
      const finalCategory = (
        formCategory === 'Otro estudio' && formCustomCategory.trim() ? formCustomCategory.trim() : formCategory
      ).slice(0, 80);
      const payload = {
        date: formDate,
        labName: (formLabName.trim() || 'Laboratorio clínico').slice(0, 160),
        category: finalCategory,
        fasting: formFasting,
        indicators: cleaned,
        medicalNotes: formNotes.trim().slice(0, 2000),
        attachmentName: formAttachmentName ? formAttachmentName.slice(0, 200) : undefined,
      };
      if (editingReport) {
        await updateLabReport(editingReport.id, payload);
      } else {
        await addLabReport(payload);
      }
      setShowAddModal(false);
    } catch (err) {
      console.error('Error saving lab report:', err);
      setSaveError('No se pudo guardar el estudio en la nube. Verifica tu conexión e intenta de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRenalComplementary = async (e: React.FormEvent) => {
    e.preventDefault();
    const indicators: LabIndicator[] = [];
    if (tfgeVal) {
      const v = Number(tfgeVal);
      indicators.push({
        key: 'tfge',
        name: 'Filtración glomerular estimada (TFGe)',
        numericValue: v,
        unit: 'mL/min/1.73m²',
        labRefText: 'Mayor de 60',
        labMin: 60,
        status: v < 60 ? 'valoracion_medica' : v < 75 ? 'cercano_limite' : 'dentro_rango',
      });
    }
    if (acrVal) {
      const v = Number(acrVal);
      indicators.push({
        key: 'albumina_creatinina',
        name: 'Relación albúmina/creatinina en orina',
        numericValue: v,
        unit: 'mg/g',
        labRefText: 'Menor de 30',
        labMax: 30,
        status: v >= 30 ? 'valoracion_medica' : v >= 20 ? 'cercano_limite' : 'dentro_rango',
      });
    }
    if (indicators.length === 0) return;
    await addLabReport({
      date: renalDate,
      labName: 'Estudio complementario renal',
      category: 'Función renal',
      fasting: true,
      indicators,
      medicalNotes: 'Registro complementario de función renal (TFGe / albúmina-creatinina).',
    });
    setTfgeVal('');
    setAcrVal('');
    setShowRenalQuick(false);
  };

  if (!profile) {
    return (
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center">
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Cargando tu expediente de análisis clínicos...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
            Mis análisis clínicos
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Expediente personal con diferenciación entre rangos de laboratorio y criterios clínicos. Sin diagnósticos automáticos.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportLabsCSV(sortedReports)}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => exportLabsPDF(profile, sortedReports)}
            className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar análisis / Subir PDF</span>
          </button>
        </div>
      </div>

      {/* Prominent One-Click Upload / Manual Entry Card */}
      <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <FileUp className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              Sube tus análisis clínicos en PDF o fotografía
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
              Adjunta tu estudio de laboratorio (PDF, JPG, PNG o WebP) para extraer los valores automáticamente y confirmarlos antes de guardar, o captúralos manualmente.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap">
            <FileUp className="w-4 h-4" />
            <span>Subir PDF o foto</span>
            <input
              type="file"
              accept="image/*,.pdf,application/pdf"
              onChange={handleDirectUpload}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-4 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-emerald-800 dark:text-emerald-200 text-sm font-semibold hover:bg-emerald-100/60 dark:hover:bg-emerald-950/60 flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Capturar manualmente</span>
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 rounded-xl w-fit border border-slate-200 dark:border-slate-800">
        {(
          [
            ['prioritarios', `Valores a vigilar (${dynamicPriorityCards.length})`],
            ['expediente', `Expediente completo (${sortedReports.length})`],
            ['comparar', 'Gráficas y tendencias'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Valores a vigilar (100% dinámico según estudios del usuario) */}
      {subTab === 'prioritarios' && (
        <div className="space-y-5">
          {sortedReports.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
              <p className="text-base font-display font-bold text-slate-900 dark:text-white">
                Tu expediente clínico está listo para empezar desde cero
              </p>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                Sube tus análisis clínicos en PDF o fotografía con el botón de arriba (o captúralos manualmente). Aquí aparecerán automáticamente los valores que estén fuera o cerca del límite de referencia.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                <label className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer">
                  <FileUp className="w-4 h-4" />
                  <span>Subir mi primer estudio (PDF o foto)</span>
                  <input
                    type="file"
                    accept="image/*,.pdf,application/pdf"
                    onChange={handleDirectUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Capturar manualmente
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-sm text-slate-600 dark:text-slate-300">
                  ¿Deseas registrar estudios renales complementarios (<strong>TFGe</strong> o{' '}
                  <strong>albúmina/creatinina en orina</strong>)?
                </div>
                <button
                  type="button"
                  onClick={() => setShowRenalQuick((v) => !v)}
                  className="min-h-[40px] px-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-semibold hover:bg-emerald-100"
                >
                  {showRenalQuick ? 'Ocultar formulario' : 'Registrar TFGe / Albúmina-Creatinina'}
                </button>
              </div>

              {showRenalQuick && (
                <form
                  onSubmit={handleSaveRenalComplementary}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
                >
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Fecha</label>
                    <input type="date" value={renalDate} onChange={(e) => setRenalDate(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">TFGe (mL/min/1.73m²)</label>
                    <input type="number" step="0.1" value={tfgeVal} onChange={(e) => setTfgeVal(e.target.value)} placeholder="Ej. 85" className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Albúmina/Creatinina (mg/g)</label>
                    <input type="number" step="0.1" value={acrVal} onChange={(e) => setAcrVal(e.target.value)} placeholder="Ej. 12" className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm tabular-nums" />
                  </div>
                  <button type="submit" className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold">
                    Guardar estudio renal
                  </button>
                </form>
              )}

              {dynamicPriorityCards.length === 0 ? (
                <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-6 text-center space-y-2">
                  <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    Todos los indicadores registrados están dentro de su rango de referencia
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Puedes consultar el detalle completo en la pestaña «Expediente completo» o seguir subiendo nuevos análisis para comparar tendencias.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                  {dynamicPriorityCards.map(({ key, indicator, date, reportNotes, knownMeta }) => {
                    const history = getIndicatorHistory(key);
                    const latest = history[history.length - 1];
                    const previous = history.length > 1 ? history[history.length - 2] : null;
                    const diff = latest && previous ? Number((latest.value - previous.value).toFixed(2)) : null;
                    const disp = getLabStatusDisplay(indicator.status);

                    const lineStroke =
                      indicator.status === 'valoracion_medica'
                        ? '#dc2626'
                        : indicator.status === 'elevado'
                        ? '#ea580c'
                        : '#d97706';

                    return (
                      <article
                        key={key}
                        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 md:p-6 space-y-4"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className={`text-xs font-semibold ${disp.textClass}`}>{disp.label}</p>
                            <h3 className="text-lg font-display font-bold text-slate-900 dark:text-white mt-0.5">
                              {indicator.name}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Ref. laboratorio: {indicator.labRefText || knownMeta?.labRef || 'Según reporte'}
                              {knownMeta?.clinicalTarget ? ` · Meta clínica: ${knownMeta.clinicalTarget}` : ''}
                            </p>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <p className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                              {indicator.numericValue !== undefined ? indicator.numericValue : indicator.textValue || '—'}{' '}
                              <span className="text-xs font-normal text-slate-500">{indicator.unit}</span>
                            </p>
                            {previous && diff !== null ? (
                              <p className="text-xs text-slate-500 flex items-center justify-end gap-1 mt-0.5">
                                {diff > 0 ? (
                                  <ArrowUpRight className="w-3.5 h-3.5 text-orange-600" />
                                ) : (
                                  <ArrowDownRight className="w-3.5 h-3.5 text-emerald-600" />
                                )}
                                <span>
                                  Anterior: {previous.value} ({diff > 0 ? `+${diff}` : diff})
                                </span>
                              </p>
                            ) : (
                              <p className="text-xs text-slate-400 mt-0.5">{date}</p>
                            )}
                          </div>
                        </div>

                        {history.length > 0 && (
                          <div className="h-28 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={history}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b825" />
                                <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                                <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" width={40} domain={['auto', 'auto']} />
                                <Tooltip />
                                <Line type="monotone" dataKey="value" stroke={lineStroke} strokeWidth={2.5} dot={{ r: 4 }} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        )}

                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {indicator.clinicalNote ||
                            knownMeta?.simpleExplanation ||
                            'Valor fuera o cercano al rango de referencia del laboratorio. Revísalo directamente con tu médico para definir el seguimiento adecuado.'}
                        </p>

                        {knownMeta?.disclaimerNote && (
                          <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/70 p-3 flex items-start gap-2 text-xs text-red-800 dark:text-red-200">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{knownMeta.disclaimerNote}</span>
                          </div>
                        )}

                        {knownMeta && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                            <div className="space-y-1.5">
                              <p className="font-semibold text-slate-800 dark:text-slate-200">
                                Posibles factores (no es diagnóstico)
                              </p>
                              <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                                {knownMeta.possibleCauses.map((c) => (
                                  <li key={c}>{c}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="space-y-1.5">
                              <p className="font-semibold text-slate-800 dark:text-slate-200">Recomendaciones prácticas</p>
                              <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc pl-4">
                                {knownMeta.recommendations.map((rec) => (
                                  <li key={rec}>{rec}</li>
                                ))}
                              </ul>
                            </div>
                          </div>
                        )}

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>Próxima revisión sugerida: {knownMeta?.nextReviewWindow || 'Según indicación médica'}</span>
                          {reportNotes && <span className="truncate max-w-xs">Nota: {reportNotes}</span>}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 2: Expediente Completo */}
      {subTab === 'expediente' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[36px] px-3.5 rounded-xl border text-xs font-medium transition-colors ${
                  selectedCategory === cat
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="space-y-5">
            {sortedReports.length === 0 ? (
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Todavía no tienes estudios guardados
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Usa «Subir PDF o foto» o «Capturar manualmente» para agregar tu primer análisis clínico.
                </p>
              </div>
            ) : (
              sortedReports
                .filter((r) => selectedCategory === 'Todas' || r.category === selectedCategory)
                .map((report) => (
                  <section
                    key={report.id}
                    className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="p-5 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                          {report.category}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {report.date} · {report.labName} · {report.fasting ? 'En ayunas' : 'Sin ayuno'}
                          {report.attachmentName ? ` · Adjunto: ${report.attachmentName}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(report)}
                          className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Editar / Notas
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetId(report.id)}
                          aria-label="Eliminar estudio"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-500 dark:text-slate-400 text-left">
                            <th className="py-2.5 px-4 font-semibold">Indicador</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Resultado</th>
                            <th className="py-2.5 px-4 font-semibold">Referencia Lab</th>
                            <th className="py-2.5 px-4 font-semibold">Clasificación orientativa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {report.indicators.map((ind, idx) => {
                            const disp = getLabStatusDisplay(ind.status);
                            return (
                              <tr key={`${report.id}-${ind.key}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                <td className="py-2.5 px-4">
                                  <p className="font-medium text-slate-900 dark:text-slate-100">{ind.name}</p>
                                  {ind.clinicalNote && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-md">
                                      {ind.clinicalNote}
                                    </p>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                                  {ind.numericValue !== undefined ? ind.numericValue : ind.textValue}{' '}
                                  <span className="text-xs font-sans font-normal text-slate-500">{ind.unit}</span>
                                </td>
                                <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                                  <div>{ind.labRefText}</div>
                                  {ind.clinicalRefText && (
                                    <div className="text-amber-700 dark:text-amber-400 mt-0.5">{ind.clinicalRefText}</div>
                                  )}
                                </td>
                                <td className="py-2.5 px-4">
                                  <span className={`text-xs font-semibold ${disp.textClass}`}>{disp.label}</span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {report.medicalNotes && (
                      <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                        <strong>Observaciones médicas:</strong> {report.medicalNotes}
                      </div>
                    )}
                  </section>
                ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Gráficas históricas y comparación */}
      {subTab === 'comparar' && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          {comparableKeys.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Aún no hay indicadores numéricos para graficar
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sube o captura tus estudios clínicos para visualizar aquí su evolución en el tiempo.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                    Evolución histórica por indicador
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Selecciona cualquier parámetro para ver su tendencia en el tiempo conforme registres nuevos estudios.
                  </p>
                </div>
                <select
                  value={comparableKeys.some((k) => k.key === selectedTrendKey) ? selectedTrendKey : comparableKeys[0].key}
                  onChange={(e) => setSelectedTrendKey(e.target.value)}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm font-medium"
                >
                  {comparableKeys.map((k) => (
                    <option key={k.key} value={k.key}>
                      {k.name} ({k.unit || 'valor'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={getIndicatorHistory(
                      comparableKeys.some((k) => k.key === selectedTrendKey) ? selectedTrendKey : comparableKeys[0].key
                    )}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b830" />
                    <XAxis dataKey="date" stroke="#64748b" tick={{ fontSize: 12 }} />
                    <YAxis stroke="#64748b" tick={{ fontSize: 12 }} domain={['auto', 'auto']} />
                    <Tooltip />
                    <Line type="monotone" dataKey="value" name="Resultado" stroke="#059669" strokeWidth={3} dot={{ r: 5 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </div>
      )}

      {/* Modal: Register / Edit / AI Extract Lab Report */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 my-8 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900 dark:text-white">
                  {editingReport ? 'Editar análisis clínico' : 'Registrar nuevo estudio clínico'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Puedes subir una fotografía o PDF para extraer valores con IA y confirmarlos manualmente antes de guardar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* OCR / AI Upload box */}
            <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  <p className="font-semibold text-slate-900 dark:text-white">Extraer resultados desde foto o PDF con IA</p>
                  <p className="mt-0.5">La IA leerá los datos del documento y te pedirá confirmación manual en la tabla de abajo.</p>
                </div>
              </div>
              <label className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0">
                <FileUp className="w-4 h-4" />
                <span>{ocrLoading ? 'Analizando...' : 'Subir foto o PDF'}</span>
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

            <form onSubmit={handleSaveReport} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Fecha del estudio</label>
                  <input type="date" required value={formDate} onChange={(e) => setFormDate(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Tipo de estudio</label>
                  <select value={formCategory} onChange={(e) => setFormCategory(e.target.value)} className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm">
                    <option>Química sanguínea</option>
                    <option>Hemoglobina glucosilada</option>
                    <option>Antígeno prostático</option>
                    <option>Biometría hemática</option>
                    <option>Examen general de orina</option>
                    <option>Perfil de lípidos</option>
                    <option>Perfil hepático</option>
                    <option>Función renal</option>
                    <option>Otro estudio</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Laboratorio</label>
                  <input type="text" value={formLabName} onChange={(e) => setFormLabName(e.target.value)} placeholder="Ej. Salud Digna / Chopo" className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm" />
                </div>
              </div>

              {formCategory === 'Otro estudio' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Nombre del nuevo tipo de estudio</label>
                  <input type="text" required value={formCustomCategory} onChange={(e) => setFormCustomCategory(e.target.value)} placeholder="Ej. Perfil tiroideo, Vitamina D" className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-sm" />
                </div>
              )}

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={formFasting} onChange={(e) => setFormFasting(e.target.checked)} className="rounded" />
                <span>Estudio realizado en ayunas</span>
              </label>

              {/* Editable indicators list */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Indicadores (confirma valores antes de guardar)</p>
                  <button
                    type="button"
                    onClick={() =>
                      setFormIndicators((prev) => [
                        ...prev,
                        { key: `ind_${prev.length + 1}`, name: '', numericValue: undefined, unit: '', labRefText: '', status: 'dentro_rango' },
                      ])
                    }
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    + Agregar indicador
                  </button>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {formIndicators.map((ind, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        placeholder="Indicador"
                        value={ind.name}
                        onChange={(e) =>
                          setFormIndicators((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                          )
                        }
                        className="col-span-4 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Valor"
                        value={ind.numericValue !== undefined ? String(ind.numericValue) : ind.textValue || ''}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const num = Number(raw);
                          setFormIndicators((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    numericValue: raw.trim() !== '' && !Number.isNaN(num) ? num : undefined,
                                    textValue: raw.trim() !== '' && Number.isNaN(num) ? raw : undefined,
                                  }
                                : item
                            )
                          );
                        }}
                        className="col-span-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs tabular-nums"
                      />
                      <input
                        type="text"
                        placeholder="Unidad"
                        value={ind.unit}
                        onChange={(e) =>
                          setFormIndicators((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, unit: e.target.value } : item))
                          )
                        }
                        className="col-span-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Ref. Lab"
                        value={ind.labRefText}
                        onChange={(e) =>
                          setFormIndicators((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, labRefText: e.target.value } : item))
                          )
                        }
                        className="col-span-3 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setFormIndicators((prev) => prev.filter((_, i) => i !== idx))}
                        className="col-span-1 min-h-[38px] flex items-center justify-center text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Observaciones médicas</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Anota indicaciones o comentarios de tu médico..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-sm"
                />
              </div>

              {saveError && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {saveError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
                >
                  {saving ? 'Guardando...' : 'Confirmar y guardar estudio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTargetId)}
        title="Eliminar estudio clínico"
        description="Esta acción eliminará permanentemente este estudio de tu expediente en la nube. ¿Deseas continuar?"
        confirmLabel="Eliminar estudio"
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={async () => {
          if (deleteTargetId) {
            await deleteLabReport(deleteTargetId);
            setDeleteTargetId(null);
          }
        }}
      />
    </div>
  );
};
