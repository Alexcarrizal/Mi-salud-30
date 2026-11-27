import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Edit3,
  Plus,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { MedicalAppointment } from '../types/health';
import { calculateBMI, exportMedicalSummaryPDF, getLabStatusDisplay } from '../lib/healthUtils';
import { ConfirmDialog } from '../components/ConfirmDialog';

export const MedicalFollowUpModule: React.FC = () => {
  const {
    profile,
    appointments,
    labReports,
    hydrationLogs,
    activityLogs,
    saveAppointment,
    deleteAppointment,
  } = useHealth();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showPrepModal, setShowPrepModal] = useState(false);
  const [copiedPrep, setCopiedPrep] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'consulta' | 'estudio'>('consulta');
  const [status, setStatus] = useState<MedicalAppointment['status']>('programado');
  const [windowLabel, setWindowLabel] = useState('');
  const [doctor, setDoctor] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [dateTime, setDateTime] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [reason, setReason] = useState('');
  const [questionsText, setQuestionsText] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [medications, setMedications] = useState('');
  const [instructions, setInstructions] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState('1440');

  const openEditor = (appt?: MedicalAppointment) => {
    if (appt) {
      setEditingId(appt.id);
      setTitle(appt.title);
      setKind(appt.kind);
      setStatus(appt.status);
      setWindowLabel(appt.windowLabel || '');
      setDoctor(appt.doctor || '');
      setSpecialty(appt.specialty || '');
      setDateTime(appt.dateTime || '');
      setAddress(appt.address || '');
      setPhone(appt.phone || '');
      setReason(appt.reason || '');
      setQuestionsText((appt.questions || []).join('\n'));
      setDiagnosis(appt.diagnosis || '');
      setMedications(appt.medications || '');
      setInstructions(appt.instructions || '');
      setAttachmentName(appt.attachmentName || '');
      setReminderMinutes(String(appt.reminderMinutes ?? 1440));
    } else {
      setEditingId(null);
      setTitle('');
      setKind('consulta');
      setStatus('programado');
      setWindowLabel('');
      setDoctor('');
      setSpecialty('');
      setDateTime('');
      setAddress('');
      setPhone('');
      setReason('');
      setQuestionsText('');
      setDiagnosis('');
      setMedications('');
      setInstructions('');
      setAttachmentName('');
      setReminderMinutes('1440');
    }
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const questions = questionsText
      .split('\n')
      .map((q) => q.trim())
      .filter(Boolean);
    await saveAppointment(
      {
        title: title.trim(),
        kind,
        status,
        windowLabel: windowLabel.trim() || undefined,
        doctor: doctor.trim() || undefined,
        specialty: specialty.trim() || undefined,
        dateTime: dateTime || undefined,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        reason: reason.trim() || undefined,
        questions: questions.length > 0 ? questions : undefined,
        diagnosis: diagnosis.trim() || undefined,
        medications: medications.trim() || undefined,
        instructions: instructions.trim() || undefined,
        attachmentName: attachmentName.trim() || undefined,
        reminderMinutes: parseInt(reminderMinutes, 10) || 1440,
      },
      editingId || undefined
    );
    setShowForm(false);
    setEditingId(null);
  };

  // Summary data for "Preparar mi consulta médica"
  const prepSummary = useMemo(() => {
    const bmi = profile ? calculateBMI(profile.currentWeightKg, profile.heightCm) : 30.85;
    const avgHydration = (() => {
      if (hydrationLogs.length === 0) return 0;
      const byDay = new Map<string, number>();
      hydrationLogs.forEach((h) => byDay.set(h.dateKey, (byDay.get(h.dateKey) || 0) + h.effectiveMl));
      const vals = Array.from(byDay.values()).slice(-7);
      return Math.round(vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length));
    })();
    const recentActMins = activityLogs.slice(-7).reduce((a, b) => a + b.minutes, 0);

    const lines = [
      `Peso actual: ${profile?.currentWeightKg ?? 84} kg (inicial: ${profile?.initialWeightKg ?? 84} kg) · IMC: ${bmi} · Meta inicial: ${profile?.firstGoalWeightKg ?? 80} kg.`,
      `Hidratación promedio reciente: ${avgHydration > 0 ? `${avgHydration} ml/día` : 'en transición desde <1 L/día'} (objetivo actual: ${profile?.hydrationGoalMl ?? 1850} ml/día).`,
      `Actividad física reciente registrada: ${recentActMins} minutos acumulados (plan de caminata progresiva Semana ${profile?.activityPlanWeek ?? 1}).`,
      `Nocturia referida: ${profile?.nocturiaCount ?? 1} vez por noche · Alcohol: ${profile?.alcoholConsumption || 'Ocasional (evitando durante estudio de GGT)'}.`,
      `Medicamentos sistémicos actuales: ${profile?.systemicMedications || 'Ninguno'} · Hipertensión conocida: ${profile?.knownHypertension ? 'Sí' : 'No'}.`,
    ];

    const flaggedLabs = labReports.flatMap((r) =>
      r.indicators
        .filter((i) => i.status !== 'dentro_rango')
        .map((i) => ({
          date: r.date,
          name: i.name,
          val: `${i.numericValue ?? i.textValue} ${i.unit}`.trim(),
          ref: i.labRefText,
          status: getLabStatusDisplay(i.status).label,
        }))
    );

    const allQuestions = appointments.flatMap((a) => a.questions || []);

    return { lines, flaggedLabs, allQuestions };
  }, [profile, hydrationLogs, activityLogs, labReports, appointments]);

  const handleCopyPrep = async () => {
    const txt = [
      'MI SALUD 360 — RESUMEN PARA CONSULTA MÉDICA',
      '',
      'Datos y hábitos recientes:',
      ...prepSummary.lines.map((l) => `- ${l}`),
      '',
      'Indicadores recientes para seguimiento:',
      ...prepSummary.flaggedLabs.map((f) => `- ${f.date} | ${f.name}: ${f.val} (Ref: ${f.ref}) — ${f.status}`),
      '',
      'Preguntas para el médico:',
      ...prepSummary.allQuestions.map((q) => `- ${q}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedPrep(true);
      setTimeout(() => setCopiedPrep(false), 2500);
    } catch {
      // ignore
    }
  };

  const statusMeta = (st: MedicalAppointment['status']) => {
    if (st === 'completado') return { label: 'Completado', cls: 'text-emerald-700 dark:text-emerald-400' };
    if (st === 'programado') return { label: 'Programado', cls: 'text-sky-700 dark:text-sky-400' };
    return { label: 'Sugerido (confirmar fecha con médico)', cls: 'text-orange-700 dark:text-orange-400' };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Seguimiento médico
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Calendario de consultas, estudios pendientes y resumen estructurado para llevar a tu cita
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPrepModal(true)}
            className="min-h-[44px] px-4 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-sm font-semibold inline-flex items-center gap-2"
          >
            <ClipboardList className="w-4 h-4" />
            Preparar mi consulta médica
          </button>
          <button
            type="button"
            onClick={() => openEditor()}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Nueva cita o estudio
          </button>
        </div>
      </div>

      {/* Note about suggested dates */}
      <div className="rounded-2xl bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900 p-4 text-xs text-orange-950 dark:text-orange-100 leading-relaxed">
        Las ventanas sugeridas (próximas semanas, 1–2 semanas, 4–8 semanas y 3 meses) son orientativas para ayudarte a organizar tu agenda. Las fechas definitivas y los estudios exactos deben confirmarse siempre con tu médico tratante o urólogo.
      </div>

      {/* Appointments List */}
      <div className="space-y-3">
        {appointments.map((appt) => {
          const st = statusMeta(appt.status);
          return (
            <div
              key={appt.id}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {appt.kind === 'consulta' ? 'Consulta médica' : 'Estudio clínico'} ·{' '}
                    <span className={st.cls}>{st.label}</span>
                  </p>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">{appt.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {appt.dateTime
                      ? `Fecha confirmada: ${appt.dateTime.replace('T', ' ')}`
                      : appt.windowLabel || 'Sin fecha definida aún'}
                    {appt.specialty ? ` · ${appt.specialty}` : ''}
                    {appt.doctor ? ` · Dr(a). ${appt.doctor}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {appt.status !== 'completado' && (
                    <button
                      type="button"
                      onClick={() =>
                        saveAppointment({ ...appt, status: 'completado' }, appt.id)
                      }
                      className="min-h-[38px] px-3 rounded-lg border border-emerald-200 dark:border-emerald-800 text-xs font-medium text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Completar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditor(appt)}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(appt.id)}
                    aria-label="Eliminar registro médico"
                    className="min-h-[38px] min-w-[38px] rounded-lg text-slate-400 hover:text-red-600 flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {appt.reason && (
                <p className="text-sm text-slate-600 dark:text-slate-300">{appt.reason}</p>
              )}

              {(appt.address || appt.phone) && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {appt.address && `Dirección: ${appt.address}`}
                  {appt.address && appt.phone && ' · '}
                  {appt.phone && `Tel: ${appt.phone}`}
                </p>
              )}

              {appt.questions && appt.questions.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Preguntas preparadas para esta cita:
                  </p>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    {appt.questions.map((q, idx) => (
                      <li key={idx}>· {q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(appt.diagnosis || appt.medications || appt.instructions) && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
                  {appt.diagnosis && (
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Diagnóstico médico: </span>
                      {appt.diagnosis}
                    </div>
                  )}
                  {appt.medications && (
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Medicamentos indicados: </span>
                      {appt.medications}
                    </div>
                  )}
                  {appt.instructions && (
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Indicaciones: </span>
                      {appt.instructions}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-5 h-5 text-emerald-600" />
                {editingId ? 'Editar seguimiento médico' : 'Agregar consulta o estudio'}
              </h3>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="p-2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="sm:col-span-2 text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Título de la consulta o estudio *
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Tipo
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as 'consulta' | 'estudio')}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option value="consulta">Consulta médica</option>
                  <option value="estudio">Estudio clínico</option>
                </select>
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Estado
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MedicalAppointment['status'])}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option value="sugerido">Sugerido</option>
                  <option value="programado">Programado</option>
                  <option value="completado">Completado</option>
                </select>
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Nombre del médico / laboratorio
                <input
                  type="text"
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Especialidad
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  placeholder="Ej. Urología, Medicina Interna"
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Fecha y hora confirmada
                <input
                  type="datetime-local"
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Recordatorio anticipado
                <select
                  value={reminderMinutes}
                  onChange={(e) => setReminderMinutes(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                >
                  <option value="60">1 hora antes</option>
                  <option value="180">3 horas antes</option>
                  <option value="1440">1 día antes</option>
                  <option value="2880">2 días antes</option>
                </select>
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Dirección del consultorio / laboratorio
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Teléfono
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="sm:col-span-2 text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Motivo de la consulta o estudio
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="sm:col-span-2 text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Preguntas para llevar al médico (una por línea)
                <textarea
                  rows={3}
                  value={questionsText}
                  onChange={(e) => setQuestionsText(e.target.value)}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Diagnósticos confirmados por médico
                <input
                  type="text"
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Medicamentos recetados por médico
                <input
                  type="text"
                  value={medications}
                  onChange={(e) => setMedications(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>

              <label className="sm:col-span-2 text-xs text-slate-600 dark:text-slate-400 flex flex-col gap-1">
                Indicaciones médicas / nombre de receta o estudio adjunto
                <input
                  type="text"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                Guardar
              </button>
            </div>
          </form>
        </div>
      )}

      {/* "Preparar mi consulta médica" Modal */}
      {showPrepModal && profile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    Resumen preparado para tu consulta médica
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Organiza tus resultados, progreso y preguntas clave para aprovechar al máximo tu cita.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPrepModal(false)}
                className="p-2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Evolución y hábitos recientes
                </h4>
                {prepSummary.lines.map((l, i) => (
                  <p key={i} className="text-slate-700 dark:text-slate-200">
                    · {l}
                  </p>
                ))}
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Indicadores clínicos más recientes para revisión
                </h4>
                {prepSummary.flaggedLabs.map((f, i) => (
                  <p key={i} className="text-slate-700 dark:text-slate-200 tabular-nums">
                    · <strong>{f.name}:</strong> {f.val} (Ref: {f.ref}) — {f.status} ({f.date})
                  </p>
                ))}
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Preguntas sugeridas para tu médico
                </h4>
                {prepSummary.allQuestions.map((q, i) => (
                  <p key={i} className="text-slate-700 dark:text-slate-200">
                    · {q}
                  </p>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleCopyPrep}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <Copy className="w-4 h-4" />
                {copiedPrep ? 'Resumen copiado' : 'Copiar texto'}
              </button>
              <button
                type="button"
                onClick={() =>
                  exportMedicalSummaryPDF(profile, labReports, appointments, prepSummary.lines)
                }
                className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                Descargar PDF para consulta
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Eliminar registro médico"
        description="¿Deseas eliminar esta consulta o estudio de tu calendario?"
        confirmLabel="Eliminar"
        onCancel={() => setDeleteId(null)}
        onConfirm={async () => {
          if (deleteId) await deleteAppointment(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
};
