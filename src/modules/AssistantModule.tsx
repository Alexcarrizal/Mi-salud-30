import React, { useMemo, useRef, useState } from 'react';
import { Bot, Loader2, Send, ShieldCheck, ShieldOff, Sparkles, User as UserIcon } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { authedFetch } from '../lib/apiClient';
import { calculateBMI, DAY_KEYS, DAY_LABELS, getISOWeekKey, getTodayKey } from '../lib/healthUtils';
import { getRecipeById } from '../data/recipesCatalog';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

const QUICK_PROMPTS = [
  '¿Qué puedo desayunar hoy?',
  '¿Qué puedo comer con lo que tengo en casa?',
  '¿Puedo consumir este alimento?',
  '¿Cómo preparo esta receta?',
  'Quiero cambiar mi comida',
  'Genera un menú económico',
  'Genera un menú sin cocinar',
  '¿Qué tengo pendiente hoy?',
  '¿Cómo voy con mis metas?',
  '¿Qué valores clínicos requieren seguimiento?',
  '¿Qué preguntas debo hacerle a mi médico?',
];

export const AssistantModule: React.FC = () => {
  const {
    profile,
    labReports,
    hydrationLogs,
    weeklyMenus,
    pantry,
    goals,
    habits,
    appointments,
    saveProfile,
  } = useHealth();

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hola. Soy tu asistente personal de Mi Salud 360. Puedo ayudarte con ideas de comida sencilla para principiantes, menús económicos, dudas sobre tu despensa, metas diarias y preparación de preguntas para tus consultas médicas. ¿En qué te ayudo hoy?',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const aiConsent = Boolean(profile?.aiClinicalConsent);

  const contextPayload = useMemo(() => {
    const tz = profile?.timezone || 'America/Mexico_City';
    const todayKey = getTodayKey(tz);
    const bmi = profile ? calculateBMI(profile.currentWeightKg, profile.heightCm) : 30.85;

    const todayWater = hydrationLogs
      .filter((l) => l.dateKey === todayKey)
      .reduce((a, b) => a + b.effectiveMl, 0);

    const activeHabits = habits.filter((h) => !h.paused);
    const doneHabits = activeHabits.filter((h) => h.completedDates.includes(todayKey)).length;
    const pendingGoals = goals.filter((g) => !g.completed).slice(0, 6).map((g) => g.title);
    const nextAppts = appointments.filter((a) => a.status !== 'completado').slice(0, 4).map((a) => a.title);

    const weekKey = getISOWeekKey();
    const menu = weeklyMenus.find((m) => m.weekKey === weekKey) || weeklyMenus[0];
    const menuLines = menu
      ? DAY_KEYS.map((dk) => {
          const d = menu.days[dk];
          if (!d) return '';
          return `${DAY_LABELS[dk]}: Desayuno=${getRecipeById(d.desayuno.recipeId).name}, Comida=${getRecipeById(d.comida.recipeId).name}, Cena=${getRecipeById(d.cena.recipeId).name}`;
        }).filter(Boolean)
      : [];

    const clinicalLines = labReports.flatMap((r) =>
      r.indicators
        .filter((i) => i.status !== 'dentro_rango')
        .map(
          (i) =>
            `${r.date} | ${i.name}: ${i.numericValue ?? i.textValue} ${i.unit} (Ref: ${i.labRefText}, Estado: ${i.status})`
        )
    );

    return {
      profileSummary: profile
        ? `Hombre/Usuario: ${profile.sex}, ${profile.age} años, peso actual ${profile.currentWeightKg} kg (meta 1: ${profile.firstGoalWeightKg} kg, meta 2: ${profile.secondGoalWeightKg} kg), estatura ${profile.heightCm} cm, IMC ${bmi}. Vive solo, cocina nivel ${profile.cookingExperience}, presupuesto semanal $${profile.weeklyFoodBudgetMxn} MXN, tiempo máximo cocina ${profile.maxCookingMinutes} min, país México.`
        : '',
      todaySummary: `Fecha ${todayKey}. Hidratación hoy: ${todayWater}/${profile?.hydrationGoalMl || 1850} ml. Hábitos completados hoy: ${doneHabits}/${activeHabits.length}. Metas pendientes: ${pendingGoals.join('; ')}. Seguimiento médico pendiente: ${nextAppts.join('; ')}.`,
      pantryItems: pantry
        .filter((p) => !p.wasted)
        .map((p) => `${p.name} (${p.quantity} ${p.unit}, ${p.location})`),
      weeklyMenuSummary: menuLines.join('\n'),
      clinicalSummary: aiConsent ? clinicalLines.join('\n') : undefined,
    };
  }, [profile, hydrationLogs, habits, goals, appointments, weeklyMenus, pantry, labReports, aiConsent]);

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || sending) return;

    setErrorMsg('');
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const resp = await authedFetch('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: clean,
          history: messages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          includeClinicalData: aiConsent,
          context: contextPayload,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'No se pudo obtener respuesta del asistente.');
      }
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', text: data.reply },
      ]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error de conexión con el asistente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Asistente inteligente
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Orientación práctica de alimentación, hábitos y seguimiento · No sustituye valoración médica
          </p>
        </div>
      </div>

      {/* Explicit Clinical Data Consent Gate */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              aiConsent
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
            }`}
          >
            {aiConsent ? <ShieldCheck className="w-5 h-5" /> : <ShieldOff className="w-5 h-5" />}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              {aiConsent
                ? 'Contexto clínico autorizado para el asistente'
                : 'Datos clínicos protegidos (no se envían al asistente)'}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              Activa esta opción solo si deseas que el asistente considere tus resultados de laboratorio (como PSA, creatinina, GGT y glucosa) al responder. Puedes revocarlo en cualquier momento.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => saveProfile({ aiClinicalConsent: !aiConsent })}
          className={`min-h-[42px] px-4 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
            aiConsent
              ? 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              : 'bg-emerald-600 hover:bg-emerald-700 text-white'
          }`}
        >
          {aiConsent ? 'Desactivar envío clínico' : 'Autorizar datos clínicos'}
        </button>
      </div>

      {/* Quick Prompts */}
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
          Preguntas rápidas sugeridas
        </p>
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(qp)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors disabled:opacity-50"
            >
              {qp}
            </button>
          ))}
        </div>
      </div>

      {/* Chat Conversation Container */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col h-[52vh] min-h-[380px]">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}
            >
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  m.role === 'assistant'
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
              >
                {m.role === 'assistant' ? <Bot className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'assistant'
                    ? 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700/80'
                    : 'bg-emerald-600 text-white'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pl-11">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
              Pensando una recomendación práctica para ti...
            </div>
          )}
          <div ref={endRef} />
        </div>

        {errorMsg && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Escribe tu pregunta sobre comidas, recetas, hidratación o metas..."
            className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </form>
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Herramienta personal de bienestar y organización. No emite diagnósticos médicos, no prescribe medicamentos ni sustituye la consulta profesional.
      </p>
    </div>
  );
};
