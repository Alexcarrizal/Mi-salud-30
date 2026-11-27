import {
  DayKey,
  DayMenu,
  HabitItem,
  HealthGoal,
  HydrationSlot,
  LabReport,
  MedicalAppointment,
  PantryItem,
  PriorityMarkerMeta,
  UserProfile,
  WeightLog,
} from '../types/health';

export const DEFAULT_HYDRATION_SCHEDULE: HydrationSlot[] = [
  { id: 'slot-0700', time: '07:00', amountMl: 300, enabled: true },
  { id: 'slot-0900', time: '09:00', amountMl: 250, enabled: true },
  { id: 'slot-1100', time: '11:00', amountMl: 250, enabled: true },
  { id: 'slot-1300', time: '13:00', amountMl: 300, enabled: true },
  { id: 'slot-1500', time: '15:00', amountMl: 250, enabled: true },
  { id: 'slot-1700', time: '17:00', amountMl: 250, enabled: true },
  { id: 'slot-1900', time: '19:00', amountMl: 250, enabled: true },
];

export function buildHydrationScheduleForSleep(
  wakeTime: string,
  sleepTime: string,
  reduceBeforeHours: number,
  goalMl: number
): HydrationSlot[] {
  const parseMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (Number.isFinite(h) ? h : 7) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const fmt = (totalMin: number) => {
    const clamped = ((totalMin % 1440) + 1440) % 1440;
    const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
    const mm = String(clamped % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const startMin = parseMin(wakeTime || '07:00');
  let sleepMin = parseMin(sleepTime || '23:00');
  if (sleepMin <= startMin) sleepMin += 1440;
  const cutoffMin = Math.max(startMin + 120, sleepMin - Math.max(1, reduceBeforeHours) * 60);
  const lastIntakeMin = Math.max(startMin + 60, cutoffMin - 60);

  const slotsCount = 7;
  const step = Math.floor((lastIntakeMin - startMin) / (slotsCount - 1));
  const baseAmt = Math.round(goalMl / slotsCount / 25) * 25;
  const slots: HydrationSlot[] = [];
  let running = 0;
  for (let i = 0; i < slotsCount; i++) {
    const t = fmt(startMin + i * step);
    const amt = i === slotsCount - 1 ? Math.max(150, goalMl - running) : Math.max(150, baseAmt);
    running += amt;
    slots.push({
      id: `slot-${t.replace(':', '')}`,
      time: t,
      amountMl: amt,
      enabled: true,
    });
  }
  return slots;
}

export function createBlankUserProfile(userId: string, displayName: string, email: string): UserProfile {
  return {
    userId,
    displayName: displayName || 'Usuario',
    email: email || '',
    sex: 'Masculino',
    age: 35,
    initialWeightKg: 70,
    currentWeightKg: 70,
    heightCm: 170,
    firstGoalWeightKg: 70,
    secondGoalWeightKg: 70,
    initialWaterIntake: '1 a 1.5 litros diarios',
    alcoholConsumption: 'Ocasional',
    knownHypertension: false,
    familyHistoryProstateCancer: false,
    systemicMedications: 'Ninguno',
    fastingLabs: true,
    nocturiaCount: 0,
    livesAlone: false,
    cookingExperience: 'Principiante',
    householdSize: 1,
    country: 'México',
    currency: 'MXN',
    timezone: 'America/Mexico_City',
    allergies: [],
    dislikedFoods: [],
    favoriteFoods: [],
    medicalRestrictions: [],
    weeklyFoodBudgetMxn: 900,
    workHours: '09:00 - 18:00',
    mealTimes: {
      breakfast: '08:00',
      lunch: '14:00',
      dinner: '20:00',
      snack: '17:00',
    },
    wakeTime: '07:00',
    sleepTime: '23:00',
    kitchenTools: ['Sartén antiadherente', 'Olla mediana', 'Tabla y cuchillo', 'Comal'],
    appliances: {
      refrigerator: true,
      freezer: true,
      microwave: true,
      stove: true,
      blender: true,
      airFryer: false,
    },
    activityLevel: 'Principiante / Sedentario',
    maxCookingMinutes: 25,
    hydrationGoalMl: 2000,
    hydrationSchedule: DEFAULT_HYDRATION_SCHEDULE,
    nightProtection: {
      enabled: true,
      sleepTime: '23:00',
      reduceBeforeHours: 3,
      lastIntakeTime: '19:00',
      quietStart: '20:00',
      quietEnd: '07:00',
    },
    weighInDay: 'Lunes',
    menuGenerationDay: 'Domingo',
    shoppingDay: 'Sábado',
    mealPrepDays: ['Domingo'],
    units: 'metric',
    theme: 'light',
    aiClinicalConsent: false,
    hideSensitiveNotifications: true,
    onboardingCompleted: false,
    activityPlanWeek: 1,
    activityRestDays: ['Miércoles', 'Domingo'],
  };
}

export function createInitialUserProfile(userId: string, displayName: string, email: string): UserProfile {
  return createBlankUserProfile(userId, displayName, email);
}

export function createStarterHabits(userId: string): Omit<HabitItem, 'createdAt' | 'updatedAt'>[] {
  return [
    { id: 'habit-agua', userId, title: 'Cumplir mi meta diaria de agua natural', category: 'Hidratación', paused: false, completedDates: [] },
    { id: 'habit-verduras', userId, title: 'Incluir verduras en mis comidas', category: 'Alimentación', paused: false, completedDates: [] },
    { id: 'habit-sin-refresco', userId, title: 'Evitar refrescos y bebidas azucaradas', category: 'Alimentación', paused: false, completedDates: [] },
    { id: 'habit-actividad', userId, title: 'Realizar actividad física', category: 'Movimiento', paused: false, completedDates: [] },
    { id: 'habit-dormir', userId, title: 'Dormir entre 7 y 8 horas', category: 'Descanso', paused: false, completedDates: [] },
  ];
}

export function createInitialLabReports(userId: string): Omit<LabReport, 'createdAt' | 'updatedAt'>[] {
  return [
    {
      id: 'lab-2026-11-26-quimica',
      userId,
      date: '2026-11-26',
      labName: 'Laboratorio Clínico (Estudio inicial en ayunas)',
      category: 'Química sanguínea',
      fasting: true,
      medicalNotes: 'Estudios realizados en ayunas. Revisar creatinina y GGT en consulta médica; vigilar glucosa en ayunas, colesterol y triglicéridos.',
      indicators: [
        {
          key: 'glucosa',
          name: 'Glucosa en ayunas',
          numericValue: 102.2,
          unit: 'mg/dL',
          labRefText: '60–109',
          labMin: 60,
          labMax: 109,
          clinicalRefText: 'Objetivo clínico habitual < 100 mg/dL',
          clinicalMax: 99.9,
          status: 'cercano_limite',
          clinicalNote: 'Dentro del rango impreso del laboratorio (60–109), pero en criterio clínico habitual corresponde a glucosa alterada en ayunas (100–125 mg/dL).',
        },
        {
          key: 'urea',
          name: 'Urea',
          numericValue: 41.1,
          unit: 'mg/dL',
          labRefText: '13–43',
          labMin: 13,
          labMax: 43,
          status: 'cercano_limite',
          clinicalNote: 'Dentro del rango del laboratorio, cercano al límite superior; conviene valorar junto con hidratación y creatinina.',
        },
        {
          key: 'bun',
          name: 'Nitrógeno ureico (BUN)',
          numericValue: 19.2,
          unit: 'mg/dL',
          labRefText: '6–20',
          labMin: 6,
          labMax: 20,
          status: 'cercano_limite',
        },
        {
          key: 'creatinina',
          name: 'Creatinina',
          numericValue: 1.4,
          unit: 'mg/dL',
          labRefText: '0.70–1.33',
          labMin: 0.7,
          labMax: 1.33,
          clinicalRefText: '≤ 1.33 mg/dL',
          clinicalMax: 1.33,
          status: 'elevado',
          clinicalNote: 'Ligeramente elevada sobre el límite del laboratorio. Se recomienda hidratación adecuada, evitar AINEs sin receta y valorar función renal con médico.',
        },
        {
          key: 'acido_urico',
          name: 'Ácido úrico',
          numericValue: 6.45,
          unit: 'mg/dL',
          labRefText: '2.3–7.60',
          labMin: 2.3,
          labMax: 7.6,
          status: 'dentro_rango',
        },
        {
          key: 'colesterol',
          name: 'Colesterol total',
          numericValue: 195,
          unit: 'mg/dL',
          labRefText: 'Menor de 200',
          labMax: 199.9,
          clinicalRefText: '< 200 mg/dL (solicitar perfil completo HDL/LDL)',
          clinicalMax: 199.9,
          status: 'cercano_limite',
        },
        {
          key: 'trigliceridos',
          name: 'Triglicéridos',
          numericValue: 143,
          unit: 'mg/dL',
          labRefText: 'Menor de 150',
          labMax: 149.9,
          clinicalRefText: '< 150 mg/dL',
          clinicalMax: 149.9,
          status: 'cercano_limite',
        },
        {
          key: 'bilirrubina_total',
          name: 'Bilirrubina total',
          numericValue: 0.56,
          unit: 'mg/dL',
          labRefText: '0.2–1.3',
          labMin: 0.2,
          labMax: 1.3,
          status: 'dentro_rango',
        },
        {
          key: 'bilirrubina_directa',
          name: 'Bilirrubina directa',
          numericValue: 0.13,
          unit: 'mg/dL',
          labRefText: '0–0.3',
          labMin: 0,
          labMax: 0.3,
          status: 'dentro_rango',
        },
        {
          key: 'bilirrubina_indirecta',
          name: 'Bilirrubina indirecta',
          numericValue: 0.43,
          unit: 'mg/dL',
          labRefText: '0–1.1',
          labMin: 0,
          labMax: 1.1,
          status: 'dentro_rango',
        },
        {
          key: 'tgo',
          name: 'TGO (AST)',
          numericValue: 24.1,
          unit: 'U/L',
          labRefText: '5–38',
          labMin: 5,
          labMax: 38,
          status: 'dentro_rango',
        },
        {
          key: 'tgp',
          name: 'TGP (ALT)',
          numericValue: 29.2,
          unit: 'U/L',
          labRefText: '10–40',
          labMin: 10,
          labMax: 40,
          status: 'dentro_rango',
        },
        {
          key: 'ggt',
          name: 'GGT',
          numericValue: 59.2,
          unit: 'U/L',
          labRefText: '7–55',
          labMin: 7,
          labMax: 55,
          clinicalRefText: '≤ 55 U/L',
          clinicalMax: 55,
          status: 'elevado',
          clinicalNote: 'Ligeramente elevada. Evitar bebidas alcohólicas y consultar seguimiento de perfil hepático.',
        },
        {
          key: 'fosfatasa_alcalina',
          name: 'Fosfatasa alcalina',
          numericValue: 221,
          unit: 'U/L',
          labRefText: '65–240',
          labMin: 65,
          labMax: 240,
          status: 'cercano_limite',
        },
      ],
    },
    {
      id: 'lab-2026-11-26-hba1c',
      userId,
      date: '2026-11-26',
      labName: 'Laboratorio Clínico (Estudio inicial en ayunas)',
      category: 'Hemoglobina glucosilada',
      fasting: true,
      medicalNotes: 'Promedio glucémico de los últimos 2–3 meses dentro de rango normal.',
      indicators: [
        {
          key: 'hba1c',
          name: 'HbA1c',
          numericValue: 5.1,
          unit: '%',
          labRefText: '4.0–5.6%',
          labMin: 4.0,
          labMax: 5.6,
          clinicalRefText: 'Normal < 5.7%',
          status: 'dentro_rango',
        },
        {
          key: 'glucosa_promedio',
          name: 'Glucosa promedio estimada',
          numericValue: 99.7,
          unit: 'mg/dL',
          labRefText: 'Menor de 117',
          labMax: 117,
          status: 'dentro_rango',
        },
      ],
    },
    {
      id: 'lab-2026-11-26-psa',
      userId,
      date: '2026-11-26',
      labName: 'Laboratorio Clínico (Estudio inicial en ayunas)',
      category: 'Antígeno prostático',
      fasting: true,
      medicalNotes: 'Requiere valoración prioritaria con urólogo durante las próximas semanas para investigar la causa.',
      indicators: [
        {
          key: 'psa_total',
          name: 'PSA total',
          numericValue: 5.7,
          unit: 'ng/mL',
          labRefText: 'Menor de 4.0',
          labMax: 3.99,
          clinicalRefText: '< 4.0 ng/mL (valoración urológica)',
          clinicalMax: 3.99,
          status: 'valoracion_medica',
          clinicalNote: 'Resultado por arriba de 4.0 ng/mL. Acudir con un urólogo para evaluación directa; la dieta no sustituye valoración médica.',
        },
      ],
    },
    {
      id: 'lab-2026-11-26-biometria',
      userId,
      date: '2026-11-26',
      labName: 'Laboratorio Clínico (Estudio inicial en ayunas)',
      category: 'Biometría hemática',
      fasting: true,
      medicalNotes: 'Serie roja, blanca y plaquetaria dentro de parámetros habituales.',
      indicators: [
        { key: 'eritrocitos', name: 'Eritrocitos', numericValue: 5.27, unit: 'millones/mm³', labRefText: '4.5–5.9', labMin: 4.5, labMax: 5.9, status: 'dentro_rango' },
        { key: 'hemoglobina', name: 'Hemoglobina', numericValue: 16.9, unit: 'g/dL', labRefText: '13.5–17.5', labMin: 13.5, labMax: 17.5, status: 'dentro_rango' },
        { key: 'hematocrito', name: 'Hematocrito', numericValue: 43.8, unit: '%', labRefText: '41–53', labMin: 41, labMax: 53, status: 'dentro_rango' },
        { key: 'vcm', name: 'VCM', numericValue: 83.8, unit: 'fL', labRefText: '80–100', labMin: 80, labMax: 100, status: 'dentro_rango' },
        { key: 'hcm', name: 'HCM', numericValue: 32.0, unit: 'pg', labRefText: '27–33', labMin: 27, labMax: 33, status: 'dentro_rango' },
        { key: 'cmhc', name: 'Concentración corpuscular media de Hb', numericValue: 36.5, unit: 'g/dL', labRefText: '32–36.5', labMin: 32, labMax: 36.5, status: 'cercano_limite' },
        { key: 'rdw', name: 'Índice de distribución eritrocitaria', numericValue: 11.8, unit: '%', labRefText: '11.5–14.5', labMin: 11.5, labMax: 14.5, status: 'dentro_rango' },
        { key: 'plaquetas', name: 'Plaquetas', numericValue: 222, unit: 'mil/mm³', labRefText: '150–450', labMin: 150, labMax: 450, status: 'dentro_rango' },
        { key: 'vpm', name: 'Volumen plaquetario medio', numericValue: 7.0, unit: 'fL', labRefText: '6.5–12.0', labMin: 6.5, labMax: 12.0, status: 'dentro_rango' },
        { key: 'leucocitos', name: 'Leucocitos', numericValue: 6.51, unit: 'mil/mm³', labRefText: '4.5–11.0', labMin: 4.5, labMax: 11.0, status: 'dentro_rango' },
        { key: 'linfocitos_abs', name: 'Linfocitos absolutos', numericValue: 2.02, unit: 'mil/mm³', labRefText: '1.0–4.8', labMin: 1.0, labMax: 4.8, status: 'dentro_rango' },
        { key: 'monocitos_abs', name: 'Monocitos absolutos', numericValue: 0.33, unit: 'mil/mm³', labRefText: '0.2–0.8', labMin: 0.2, labMax: 0.8, status: 'dentro_rango' },
        { key: 'eosinofilos_abs', name: 'Eosinófilos absolutos', numericValue: 0.06, unit: 'mil/mm³', labRefText: '0.0–0.5', labMin: 0, labMax: 0.5, status: 'dentro_rango' },
        { key: 'basofilos_abs', name: 'Basófilos absolutos', numericValue: 0.06, unit: 'mil/mm³', labRefText: '0.0–0.2', labMin: 0, labMax: 0.2, status: 'dentro_rango' },
        { key: 'neutrofilos_abs', name: 'Neutrófilos absolutos', numericValue: 4.04, unit: 'mil/mm³', labRefText: '1.8–7.7', labMin: 1.8, labMax: 7.7, status: 'dentro_rango' },
        { key: 'neutrofilos_seg', name: 'Neutrófilos segmentados', numericValue: 62, unit: '%', labRefText: '40–70', labMin: 40, labMax: 70, status: 'dentro_rango' },
        { key: 'linfocitos_pct', name: 'Linfocitos', numericValue: 31, unit: '%', labRefText: '20–45', labMin: 20, labMax: 45, status: 'dentro_rango' },
        { key: 'monocitos_pct', name: 'Monocitos', numericValue: 5, unit: '%', labRefText: '2–10', labMin: 2, labMax: 10, status: 'dentro_rango' },
        { key: 'eosinofilos_pct', name: 'Eosinófilos', numericValue: 1, unit: '%', labRefText: '0–5', labMin: 0, labMax: 5, status: 'dentro_rango' },
        { key: 'basofilos_pct', name: 'Basófilos', numericValue: 1, unit: '%', labRefText: '0–2', labMin: 0, labMax: 2, status: 'dentro_rango' },
      ],
    },
    {
      id: 'lab-2026-11-26-ego',
      userId,
      date: '2026-11-26',
      labName: 'Laboratorio Clínico (Estudio inicial en ayunas)',
      category: 'Examen general de orina',
      fasting: true,
      medicalNotes: 'Sin alteraciones en el sedimento ni presencia de proteínas, glucosa, sangre o datos de infección.',
      indicators: [
        { key: 'ego_color', name: 'Color', textValue: 'Amarillo', unit: '', labRefText: 'Amarillo', status: 'dentro_rango' },
        { key: 'ego_aspecto', name: 'Aspecto', textValue: 'Transparente', unit: '', labRefText: 'Transparente', status: 'dentro_rango' },
        { key: 'ego_ph', name: 'pH', numericValue: 5.0, unit: '', labRefText: '5.0–8.0', labMin: 5.0, labMax: 8.0, status: 'dentro_rango' },
        { key: 'ego_densidad', name: 'Densidad', numericValue: 1.02, unit: '', labRefText: '1.005–1.030', labMin: 1.005, labMax: 1.03, status: 'dentro_rango' },
        { key: 'ego_proteinas', name: 'Proteínas', textValue: 'Negativo', unit: '', labRefText: 'Negativo', status: 'dentro_rango' },
        { key: 'ego_glucosa', name: 'Glucosa', textValue: 'Negativo', unit: '', labRefText: 'Negativo', status: 'dentro_rango' },
        { key: 'ego_cetonas', name: 'Cetonas', textValue: 'Negativo', unit: '', labRefText: 'Negativo', status: 'dentro_rango' },
        { key: 'ego_sangre', name: 'Sangre', textValue: 'Negativo', unit: '', labRefText: 'Negativo', status: 'dentro_rango' },
        { key: 'ego_nitritos', name: 'Nitritos', textValue: 'Negativo', unit: '', labRefText: 'Negativo', status: 'dentro_rango' },
        { key: 'ego_bacterias', name: 'Bacterias', textValue: 'Ausentes', unit: '', labRefText: 'Ausentes', status: 'dentro_rango' },
        { key: 'ego_leucocitos', name: 'Leucocitos', textValue: 'Ausentes', unit: '', labRefText: 'Ausentes', status: 'dentro_rango' },
        { key: 'ego_cristales', name: 'Cristales', textValue: 'Ausentes', unit: '', labRefText: 'Ausentes', status: 'dentro_rango' },
        { key: 'ego_cilindros', name: 'Cilindros', textValue: 'Ausentes', unit: '', labRefText: 'Ausentes', status: 'dentro_rango' },
      ],
    },
  ];
}

export const PRIORITY_MARKERS: PriorityMarkerMeta[] = [
  {
    key: 'psa_total',
    title: 'Antígeno prostático — PSA',
    shortName: 'PSA total',
    unit: 'ng/mL',
    labRef: 'Menor de 4.0 ng/mL',
    clinicalTarget: 'Valoración urológica prioritaria',
    priorityLevel: 'alta',
    statusLabel: 'Valoración médica',
    simpleExplanation: 'El PSA es una proteína producida por la próstata. Un resultado por arriba de 4.0 ng/mL indica que conviene revisarlo directamente con un especialista.',
    possibleCauses: [
      'Crecimiento prostático benigno relacionado con la edad.',
      'Inflamación o irritación prostática (prostatitis).',
      'Actividad física intensa reciente, eyaculación o procedimientos previos.',
      'Otras condiciones prostáticas que solo un médico puede descartar o confirmar.',
    ],
    recommendations: [
      'Agendar consulta con un urólogo durante las próximas semanas.',
      'Llevar este resultado impreso junto con tu historial clínico.',
      'Preguntar si conviene repetir PSA total y valorar PSA libre en 4 a 8 semanas.',
    ],
    nextReviewWindow: 'Próximas semanas (urólogo) y repetir según indicación en 4–8 semanas',
    disclaimerNote: 'Ninguna dieta ni suplemento sustituye la valoración médica ni garantiza normalizar el PSA.',
  },
  {
    key: 'creatinina',
    title: 'Creatinina',
    shortName: 'Creatinina',
    unit: 'mg/dL',
    labRef: '0.70–1.33 mg/dL',
    clinicalTarget: '≤ 1.33 mg/dL + revisar TFGe y albúmina/creatinina',
    priorityLevel: 'seguimiento',
    statusLabel: 'Ligeramente elevada',
    simpleExplanation: 'Es un producto natural del metabolismo muscular que filtran los riñones. Un nivel por arriba del rango del laboratorio merece vigilancia médica y buena hidratación.',
    possibleCauses: [
      'Ingesta baja de agua natural o deshidratación leve.',
      'Variación individual de masa muscular o ejercicio intenso previo.',
      'Cambios en la función renal que requieren confirmarse con estudios complementarios.',
    ],
    recommendations: [
      'Mantener una hidratación gradual y constante según indicación médica.',
      'Evitar automedicación con antiinflamatorios (ibuprofeno, naproxeno, diclofenaco, ketorolaco).',
      'Evitar suplementos de creatina y dietas altas en proteína sin supervisión.',
      'Consultar con médico para solicitar TFGe (filtración glomerular estimada) y relación albúmina/creatinina en orina.',
    ],
    nextReviewWindow: 'Según indicación médica',
  },
  {
    key: 'ggt',
    title: 'GGT',
    shortName: 'GGT',
    unit: 'U/L',
    labRef: '7–55 U/L',
    clinicalTarget: '≤ 55 U/L',
    priorityLevel: 'seguimiento',
    statusLabel: 'En seguimiento',
    simpleExplanation: 'Enzima sensible del hígado y vías biliares. Suele elevarse con consumo de alcohol o acumulación de grasa hepática.',
    possibleCauses: [
      'Consumo de bebidas alcohólicas, incluso ocasional.',
      'Sobrepeso u obesidad y acumulación de grasa en el hígado.',
      'Uso de ciertos medicamentos o suplementos herbolarios.',
    ],
    recommendations: [
      'Evitar bebidas alcohólicas mientras se estudia este valor.',
      'Mejorar la calidad de la alimentación reduciendo azúcares y ultraprocesados.',
      'Realizar actividad física constante y avanzar gradualmente hacia tu meta de peso.',
      'Consultar con tu médico si conviene repetir perfil hepático y realizar un ultrasonido abdominal.',
    ],
    nextReviewWindow: 'En 4 a 8 semanas según indicación médica',
  },
  {
    key: 'glucosa',
    title: 'Glucosa en ayunas',
    shortName: 'Glucosa',
    unit: 'mg/dL',
    labRef: 'Lab: 60–109 mg/dL',
    clinicalTarget: 'Objetivo orientativo < 100 mg/dL',
    priorityLevel: 'seguimiento',
    statusLabel: 'Cercana al límite (criterio clínico)',
    simpleExplanation: 'Según criterios clínicos habituales, un valor en ayunas entre 100 y 125 mg/dL amerita mejoras en estilo de vida y seguimiento con tu médico.',
    possibleCauses: [
      'Peso corporal por arriba del rango saludable.',
      'Baja actividad física o consumo de bebidas azucaradas y harinas refinadas.',
      'Estrés o pocas horas de descanso la noche previa al estudio.',
    ],
    recommendations: [
      'Sustituir refrescos y jugos por agua natural.',
      'Aumentar fibra diaria con nopales, verduras, avena y legumbres.',
      'Caminar de forma constante 5 días por semana.',
      'Dar seguimiento en aproximadamente 3 meses junto con HbA1c.',
    ],
    nextReviewWindow: 'En aproximadamente 3 meses',
  },
  {
    key: 'colesterol',
    title: 'Colesterol total',
    shortName: 'Colesterol',
    unit: 'mg/dL',
    labRef: 'Menor de 200 mg/dL',
    clinicalTarget: '< 200 mg/dL + perfil completo (HDL/LDL)',
    priorityLevel: 'preventivo',
    statusLabel: 'Preventivo',
    simpleExplanation: 'Conviene vigilar el colesterol total junto con sus fracciones HDL y LDL para cuidar la salud cardiovascular.',
    possibleCauses: [
      'Consumo frecuente de embutidos, grasas saturadas o comida rápida.',
      'Baja ingesta de fibra soluble (avena, frijoles, lentejas, verduras).',
    ],
    recommendations: [
      'Priorizar aceite de oliva, aguacate, pescado, avena y legumbres.',
      'Limitar embutidos, grasas saturadas y pan dulce.',
      'Solicitar un perfil de lípidos completo (HDL, LDL y no-HDL) en tu siguiente control.',
    ],
    nextReviewWindow: 'En aproximadamente 3 meses',
  },
  {
    key: 'trigliceridos',
    title: 'Triglicéridos',
    shortName: 'Triglicéridos',
    unit: 'mg/dL',
    labRef: 'Menor de 150 mg/dL',
    clinicalTarget: '< 150 mg/dL',
    priorityLevel: 'preventivo',
    statusLabel: 'Preventivo',
    simpleExplanation: 'Son grasas circulantes muy sensibles a los azúcares añadidos, harinas refinadas y alcohol.',
    possibleCauses: [
      'Consumo de refrescos, pan dulce, alcohol o ultraprocesados.',
      'Exceso de peso corporal y sedentarismo.',
    ],
    recommendations: [
      'Reducir azúcares añadidos y bebidas alcohólicas.',
      'Incluir pescado 2 veces por semana y caminatas regulares.',
      'Repetir dentro del perfil de lípidos completo según indicación médica.',
    ],
    nextReviewWindow: 'En aproximadamente 3 meses',
  },
];

export const INITIAL_WEEKLY_MENU_DAYS: Record<DayKey, DayMenu> = {
  lunes: {
    desayuno: { recipeId: 'avena-manzana-canela', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'pollo-verduras-arroz', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'tostadas-atun-aguacate', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-pepino-zanahoria', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural (meta 1,850 ml) · Té o café negro sin azúcar en la mañana',
  },
  martes: {
    desayuno: { recipeId: 'huevos-nopales-tortillas', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'pescado-ensalada', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'sandwich-integral-pollo', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-manzana-almendras', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural · Agua con rodajas de limón sin azúcar',
  },
  miercoles: {
    desayuno: { recipeId: 'yogur-papaya-avena', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'lentejas-verduras', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'tostadas-frijoles-panela', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-pepino-zanahoria', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural · Infusión de manzanilla tibia antes de las 8:00 p. m.',
  },
  jueves: {
    desayuno: { recipeId: 'avena-platano-canela', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'tostadas-pollo-verduras', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'huevos-mexicana', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-manzana-almendras', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural (distribuida de 7:00 a. m. a 7:00 p. m.)',
  },
  viernes: {
    desayuno: { recipeId: 'pan-integral-aguacate-huevo', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'pescado-verduras-arroz', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'ensalada-garbanzos', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-pepino-zanahoria', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural · Jamaica natural sin azúcar',
  },
  sabado: {
    desayuno: { recipeId: 'huevos-espinacas', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'tacos-pollo-nopales', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'quesadillas-panela', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-manzana-almendras', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural · Agua mineral con limón sin alcohol',
  },
  domingo: {
    desayuno: { recipeId: 'yogur-manzana-avena', portions: 1, locked: false, prepared: false, consumed: false },
    comida: { recipeId: 'pollo-rostizado-frijoles-ensalada', portions: 1, locked: false, prepared: false, consumed: false },
    cena: { recipeId: 'sandwich-integral-panela', portions: 1, locked: false, prepared: false, consumed: false },
    colacion: { recipeId: 'colacion-pepino-zanahoria', portions: 1, locked: false, prepared: false, consumed: false },
    bebidas: 'Agua natural (evitar refrescos y alcohol)',
  },
};

export function createInitialGoals(userId: string): Omit<HealthGoal, 'createdAt' | 'updatedAt'>[] {
  return [
    { id: 'goal-hidratacion', userId, title: 'Mejorar la hidratación diaria (1.5 a 2.0 L de agua natural)', timeframe: 'diaria', category: 'Hidratación', completed: false },
    { id: 'goal-refrescos', userId, title: 'Reducir bebidas azucaradas', timeframe: 'diaria', category: 'Nutrición', completed: false },
    { id: 'goal-alcohol', userId, title: 'Evitar alcohol mientras se estudia la GGT', timeframe: 'semanal', category: 'Clínico', completed: false },
    { id: 'goal-ultraprocesados', userId, title: 'Disminuir alimentos ultraprocesados', timeframe: 'semanal', category: 'Nutrición', completed: false },
    { id: 'goal-sal', userId, title: 'Reducir el consumo excesivo de sal', timeframe: 'diaria', category: 'Nutrición', completed: false },
    { id: 'goal-verduras', userId, title: 'Aumentar el consumo de verduras cada día', timeframe: 'diaria', category: 'Nutrición', completed: false },
    { id: 'goal-caminar', userId, title: 'Caminar regularmente 5 días por semana', timeframe: 'semanal', category: 'Actividad física', completed: false },
    { id: 'goal-peso-80', userId, title: 'Alcanzar gradualmente la primera meta de 80 kg', timeframe: 'trimestral', category: 'Peso', completed: false },
    { id: 'goal-urologo', userId, title: 'Acudir con un urólogo por PSA elevado', timeframe: 'mensual', category: 'Médico', completed: false },
    { id: 'goal-renal', userId, title: 'Revisar la función renal con médico (TFGe y albúmina/creatinina)', timeframe: 'mensual', category: 'Médico', completed: false },
    { id: 'goal-seguimiento', userId, title: 'Dar seguimiento programado a los análisis clínicos', timeframe: 'trimestral', category: 'Clínico', completed: false },
  ];
}

export function createInitialHabits(userId: string): Omit<HabitItem, 'createdAt' | 'updatedAt'>[] {
  return [
    { id: 'habit-agua', userId, title: 'Cumplir mi objetivo de hidratación', category: 'Hidratación', paused: false, completedDates: [] },
    { id: 'habit-verduras', userId, title: 'Consumir verduras', category: 'Alimentación', paused: false, completedDates: [] },
    { id: 'habit-sin-refresco', userId, title: 'Evitar refrescos azucarados', category: 'Alimentación', paused: false, completedDates: [] },
    { id: 'habit-sin-alcohol', userId, title: 'Evitar alcohol', category: 'Clínico', paused: false, completedDates: [] },
    { id: 'habit-actividad', userId, title: 'Realizar actividad física', category: 'Movimiento', paused: false, completedDates: [] },
    { id: 'habit-cocinar', userId, title: 'Preparar alimentos saludables', category: 'Alimentación', paused: false, completedDates: [] },
    { id: 'habit-dormir', userId, title: 'Dormir entre 7 y 9 horas', category: 'Descanso', paused: false, completedDates: [] },
    { id: 'habit-medico', userId, title: 'Cumplir las recomendaciones médicas', category: 'Médico', paused: false, completedDates: [] },
  ];
}

export function createInitialAppointments(userId: string): Omit<MedicalAppointment, 'createdAt' | 'updatedAt'>[] {
  return [
    {
      id: 'appt-urologo',
      userId,
      title: 'Consulta con urólogo por PSA elevado (5.70 ng/mL)',
      kind: 'consulta',
      windowLabel: 'Próximas semanas (confirmar fecha con profesional)',
      specialty: 'Urología',
      reason: 'Investigar la causa de la elevación del PSA total (5.70 ng/mL del 26/11/2026) y definir estudios complementarios.',
      questions: [
        '¿Qué causas benignas o clínicas explican este nivel de PSA?',
        '¿Conviene repetir PSA total y agregar PSA libre en 4 a 8 semanas?',
        '¿Qué cuidados debo seguir antes de repetir el estudio?',
      ],
      reminderMinutes: 1440,
      status: 'sugerido',
    },
    {
      id: 'appt-renal',
      userId,
      title: 'Consulta médica para valorar función renal',
      kind: 'consulta',
      windowLabel: 'Próximas semanas (confirmar fecha con profesional)',
      specialty: 'Medicina Interna / Medicina General',
      reason: 'Revisar creatinina (1.40 mg/dL), GGT (59.2 U/L) y glucosa en ayunas (102.2 mg/dL).',
      questions: [
        '¿Qué meta diaria de agua natural es la más segura para mí?',
        '¿Necesito estudios de TFGe y relación albúmina/creatinina en orina?',
        '¿Recomienda ultrasonido abdominal por la GGT en 59.2 U/L?',
      ],
      reminderMinutes: 1440,
      status: 'sugerido',
    },
    {
      id: 'study-renal-1-2w',
      userId,
      title: 'Estudios renales: Creatinina, Urea, TFGe y relación albúmina/creatinina en orina',
      kind: 'estudio',
      windowLabel: 'En 1 a 2 semanas, según indicación médica',
      specialty: 'Laboratorio clínico',
      reason: 'Confirmar función renal con hidratación adecuada previa y estimación de filtración glomerular.',
      reminderMinutes: 1440,
      status: 'sugerido',
    },
    {
      id: 'study-hepatico-psa-4-8w',
      userId,
      title: 'Perfil hepático + valorar repetición de PSA total y PSA libre',
      kind: 'estudio',
      windowLabel: 'En 4 a 8 semanas, según indicación médica',
      specialty: 'Laboratorio clínico',
      reason: 'Seguimiento de GGT tras evitar alcohol y mejorar hábitos; repetición de PSA según indicación urológica.',
      reminderMinutes: 1440,
      status: 'sugerido',
    },
    {
      id: 'study-metabolico-3m',
      userId,
      title: 'Control trimestral: Glucosa en ayunas, HbA1c, perfil de lípidos completo y seguimiento renal',
      kind: 'estudio',
      windowLabel: 'En aproximadamente 3 meses',
      specialty: 'Laboratorio clínico',
      reason: 'Evaluar evolución metabólica, lípidos (HDL/LDL/triglicéridos), glucosa y evolución del peso.',
      reminderMinutes: 1440,
      status: 'sugerido',
    },
  ];
}

export function createInitialWeightLog(userId: string): Omit<WeightLog, 'createdAt' | 'updatedAt'> {
  return {
    id: 'weight-2026-11-26',
    userId,
    date: '2026-11-26',
    weightKg: 84,
    heightCm: 165,
    bmi: 30.85,
    notes: 'Peso inicial registrado con estudios clínicos del 26 de noviembre de 2026.',
  };
}

export function createInitialPantry(userId: string): Omit<PantryItem, 'createdAt' | 'updatedAt'>[] {
  return [
    {
      id: 'pantry-aceite-oliva',
      userId,
      name: 'Aceite de oliva',
      category: 'Condimentos',
      quantity: 250,
      unit: 'ml',
      purchaseDate: '2026-11-20',
      expiryDate: '2027-06-01',
      location: 'Despensa',
    },
    {
      id: 'pantry-canela',
      userId,
      name: 'Canela molida',
      category: 'Condimentos',
      quantity: 20,
      unit: 'pizca',
      purchaseDate: '2026-11-15',
      expiryDate: '2027-08-01',
      location: 'Despensa',
    },
  ];
}

export const PROGRESSIVE_ACTIVITY_PLAN = [
  { week: 1, title: 'Semana 1', activity: 'Caminar 15 minutos a paso cómodo', minutes: 15, daysPerWeek: 5 },
  { week: 2, title: 'Semana 2', activity: 'Caminar 20 minutos a paso constante', minutes: 20, daysPerWeek: 5 },
  { week: 3, title: 'Semana 3', activity: 'Caminar 25 minutos a paso moderado', minutes: 25, daysPerWeek: 5 },
  { week: 4, title: 'Semana 4 en adelante', activity: 'Caminar 30 minutos a paso sostenido', minutes: 30, daysPerWeek: 5 },
];

export const ACTIVE_BREAK_TIPS = [
  'Cada 60 minutos de trabajo sentado, ponte de pie y camina 2–3 minutos por tu casa u oficina.',
  'Estira hombros, cuello y pantorrillas suavemente durante 90 segundos a media mañana.',
  'Aprovecha las llamadas telefónicas para caminar despacio en lugar de permanecer sentado.',
  'Sube un piso por escaleras si tus rodillas están cómodas y sin molestias.',
  'Acompaña una pausa activa con un vaso de 250 ml de agua natural.',
];
