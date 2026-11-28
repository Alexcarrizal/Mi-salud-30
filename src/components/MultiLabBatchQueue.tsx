import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  ExtractedLabDraft,
  FileQueueItem,
  groupExtractedDrafts,
} from '../lib/labUploadUtils';

interface MultiLabBatchQueueProps {
  queue: FileQueueItem[];
  processing: boolean;
  savingAll: boolean;
  onRetryItem: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onClearAll: () => void;
  onSaveAllDrafts: (drafts: ExtractedLabDraft[]) => Promise<void>;
}

export const MultiLabBatchQueue: React.FC<MultiLabBatchQueueProps> = ({
  queue,
  processing,
  savingAll,
  onRetryItem,
  onRemoveItem,
  onClearAll,
  onSaveAllDrafts,
}) => {
  const [expandedStudyId, setExpandedStudyId] = useState<string | null>(null);

  const doneCount = queue.filter((q) => q.status === 'done').length;
  const errorCount = queue.filter((q) => q.status === 'error').length;
  const activeIdx = queue.findIndex((q) => q.status === 'processing');

  const groupedDrafts = useMemo(() => {
    const ready = queue
      .filter((q) => q.status === 'done' && q.extracted)
      .map((q) => q.extracted!);
    return groupExtractedDrafts(ready);
  }, [queue]);

  if (queue.length === 0) return null;

  const progressPct = Math.round(((doneCount + errorCount) / queue.length) * 100);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
      {/* Header & progress */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            {processing
              ? `Analizando imagen ${activeIdx >= 0 ? activeIdx + 1 : doneCount + 1} de ${queue.length}...`
              : `${doneCount} de ${queue.length} archivo${queue.length === 1 ? '' : 's'} listo${doneCount === 1 ? '' : 's'}`}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Se procesan uno a uno para evitar saturación y agrupar automáticamente páginas del mismo estudio.
          </p>
        </div>
        {!processing && !savingAll && (
          <button
            type="button"
            onClick={onClearAll}
            className="text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 underline"
          >
            Limpiar lista
          </button>
        )}
      </div>

      {/* Progress bar */}
      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div
          className="h-full bg-emerald-600 transition-all duration-300"
          style={{ width: `${Math.max(processing ? 8 : 0, progressPct)}%` }}
        />
      </div>

      {/* Per-file status list */}
      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
        {queue.map((item) => (
          <div
            key={item.id}
            className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 flex items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.status === 'processing' && (
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
              )}
              {item.status === 'pending' && (
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0 ml-0.5" />
              )}
              {item.status === 'done' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              {item.status === 'error' && (
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                  {item.file.name}
                </p>
                {item.status === 'processing' && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    Comprimiendo y extrayendo valores...
                  </p>
                )}
                {item.status === 'pending' && (
                  <p className="text-[11px] text-slate-400">En espera...</p>
                )}
                {item.status === 'done' && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    {item.category} · {item.indicatorCount} indicadores detectados
                  </p>
                )}
                {item.status === 'error' && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    {item.error || 'No se pudo leer este archivo.'}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {item.status === 'error' && !processing && (
                <button
                  type="button"
                  onClick={() => onRetryItem(item.id)}
                  className="px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-amber-200/70"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reintentar</span>
                </button>
              )}
              {!processing && !savingAll && (
                <button
                  type="button"
                  onClick={() => onRemoveItem(item.id)}
                  aria-label="Quitar archivo"
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Grouped studies ready to save */}
      {groupedDrafts.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Estudios listos para guardar ({groupedDrafts.length})
            </p>
            <button
              type="button"
              disabled={processing || savingAll}
              onClick={() => onSaveAllDrafts(groupedDrafts)}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {savingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>
                {savingAll
                  ? 'Guardando estudios...'
                  : `Guardar ${groupedDrafts.length === 1 ? 'estudio' : `los ${groupedDrafts.length} estudios`} en mi expediente`}
              </span>
            </button>
          </div>

          <div className="space-y-2">
            {groupedDrafts.map((draft) => {
              const isOpen = expandedStudyId === draft.id;
              return (
                <div
                  key={draft.id}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 p-3 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedStudyId(isOpen ? null : draft.id)}
                    className="w-full flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {draft.category}{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          · {draft.date}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {draft.labName} · {draft.indicators.length} indicadores ({draft.attachmentNames.join(', ')})
                      </p>
                    </div>
                    <span className="text-slate-400 shrink-0">
                      {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isOpen && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
                      {draft.indicators.map((ind, idx) => (
                        <div
                          key={`${ind.key}_${idx}`}
                          className="text-[11px] rounded-lg bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 flex items-center justify-between gap-2"
                        >
                          <span className="text-slate-700 dark:text-slate-200 truncate">{ind.name}</span>
                          <span className="font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                            {ind.numericValue !== undefined ? ind.numericValue : ind.textValue || '—'}{' '}
                            {ind.unit}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
