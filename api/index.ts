import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { Request, Response, NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import * as webpushModule from 'web-push';
import { z } from 'zod';

const webpush =
  ('default' in webpushModule && webpushModule.default
    ? webpushModule.default
    : webpushModule) as typeof webpushModule;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Load Firebase projectId for ID token verification (works on both local server and Vercel)
let firebaseProjectId = process.env.FIREBASE_PROJECT_ID || '';
try {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '..', 'firebase-applet-config.json'),
  ];
  for (const fbConfigPath of candidates) {
    if (fs.existsSync(fbConfigPath)) {
      const raw = JSON.parse(fs.readFileSync(fbConfigPath, 'utf-8'));
      if (raw.projectId) {
        firebaseProjectId = raw.projectId;
        break;
      }
    }
  }
} catch {
  // fallback to env var
}

// Server-side Gemini client (API key stays strictly on the server)
function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Falta configurar GEMINI_API_KEY en las variables de entorno del servidor (Vercel → Settings → Environment Variables).'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Verify Firebase ID token using Google's public x509 certificates (no IAM needed)
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('No se pudieron obtener los certificados públicos de Firebase.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeSec * 1000;
  return cachedCerts;
}

interface AuthedRequest extends Request {
  uid?: string;
}

async function verifyFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Se requiere iniciar sesión para usar esta función.' });
    }
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      return res.status(401).json({ error: 'Token de autenticación inválido.' });
    }

    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
    };

    if (header.alg !== 'RS256' || !header.kid) {
      return res.status(401).json({ error: 'Formato de token no compatible.' });
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec) {
      return res.status(401).json({ error: 'Tu sesión expiró. Vuelve a iniciar sesión.' });
    }

    if (firebaseProjectId) {
      if (payload.aud !== firebaseProjectId) {
        return res.status(401).json({ error: 'Token emitido para otro proyecto.' });
      }
      if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
        return res.status(401).json({ error: 'Emisor de token inválido.' });
      }
    }

    if (!payload.sub || typeof payload.sub !== 'string') {
      return res.status(401).json({ error: 'Usuario no identificado en el token.' });
    }

    const certs = await getFirebasePublicCerts();
    const cert = certs[header.kid];
    if (!cert) {
      return res.status(401).json({ error: 'Certificado de verificación no encontrado.' });
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signatureValid = verifier.verify(cert, Buffer.from(parts[2], 'base64url'));
    if (!signatureValid) {
      return res.status(401).json({ error: 'Firma de autenticación inválida.' });
    }

    req.uid = payload.sub;
    return next();
  } catch {
    return res.status(401).json({ error: 'Error al verificar la sesión del usuario.' });
  }
}

// Configure Web Push VAPID keys safely (never crash cold start if VAPID config is missing)
let vapidKeys: { publicKey: string; privateKey: string } | null = null;
try {
  vapidKeys =
    process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY
      ? {
          publicKey: process.env.VAPID_PUBLIC_KEY,
          privateKey: process.env.VAPID_PRIVATE_KEY,
        }
      : webpush.generateVAPIDKeys();

  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:soporte@misalud360.local',
    vapidKeys.publicKey,
    vapidKeys.privateKey
  );
} catch (err) {
  console.error('Web Push VAPID initialization skipped:', err);
}

interface HydrationReminderSlot {
  id: string;
  time: string;
  amountMl: number;
  enabled: boolean;
}

interface StoredPushSub {
  subscription: webpushModule.PushSubscription;
  timezone: string;
  schedule: HydrationReminderSlot[];
  nightStartTime: string;
  nightEndTime: string;
  nightProtectionEnabled: boolean;
  goalReachedToday: boolean;
  hideSensitiveNotifications: boolean;
  lastSentMinuteKey?: string;
}

const pushSubscribers = new Map<string, StoredPushSub>();
const snoozeTimers = new Map<string, NodeJS.Timeout>();

function parseHHMMToMinutesServer(hhmm: string): number {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  return (Number(m[1]) % 24) * 60 + Number(m[2]);
}

function isQuietHourServer(hhmm: string, startHHMM: string, endHHMM: string): boolean {
  const cur = parseHHMMToMinutesServer(hhmm);
  const start = parseHHMMToMinutesServer(startHHMM || '20:30');
  const end = parseHHMMToMinutesServer(endHHMM || '07:00');
  if (cur < 0 || start < 0 || end < 0 || start === end) return false;
  if (start > end) return cur >= start || cur < end;
  return cur >= start && cur < end;
}

function getTimeInTimezone(tz: string): { hhmm: string; dateKey: string } {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'America/Mexico_City',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
    const rawHour = get('hour');
    const hour = rawHour === '24' ? '00' : rawHour;
    return {
      dateKey: `${get('year')}-${get('month')}-${get('day')}`,
      hhmm: `${hour}:${get('minute')}`,
    };
  } catch {
    const now = new Date();
    return {
      dateKey: now.toISOString().slice(0, 10),
      hhmm: now.toISOString().slice(11, 16),
    };
  }
}

// Background scheduler for real Web Push hydration reminders (persistent servers only)
if (!process.env.VERCEL && vapidKeys) {
  setInterval(async () => {
    for (const [uid, entry] of pushSubscribers.entries()) {
      if (entry.goalReachedToday) continue;
      const { hhmm, dateKey } = getTimeInTimezone(entry.timezone);
      const minuteKey = `${dateKey}_${hhmm}`;
      if (entry.lastSentMinuteKey === minuteKey) continue;

      if (
        entry.nightProtectionEnabled &&
        isQuietHourServer(hhmm, entry.nightStartTime, entry.nightEndTime)
      ) {
        continue;
      }

      const matchingSlot = entry.schedule.find((s) => s.enabled && s.time === hhmm);
      if (!matchingSlot) continue;

      entry.lastSentMinuteKey = minuteKey;
      const body = entry.hideSensitiveNotifications
        ? 'Es momento de tu pausa de bienestar programada.'
        : `Hora de hidratarte: toma aproximadamente ${matchingSlot.amountMl} ml de agua natural.`;

      try {
        await webpush.sendNotification(
          entry.subscription,
          JSON.stringify({
            title: 'Mi Salud 360',
            body,
            type: 'hydration',
            amountMl: matchingSlot.amountMl,
            tag: `hydration-${hhmm}`,
            url: '/?tab=hidratacion',
          })
        );
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          pushSubscribers.delete(uid);
        }
      }
    }
  }, 60_000);
}

// === PUSH NOTIFICATION ROUTES ===

app.get('/api/push/vapid-public-key', (_req, res) => {
  if (!vapidKeys) {
    return res.status(503).json({ error: 'Las notificaciones push no están disponibles en este entorno.' });
  }
  return res.json({ publicKey: vapidKeys.publicKey });
});

const pushSubscriptionObjectSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

const pushSubscribeSchema = z.object({
  subscription: pushSubscriptionObjectSchema,
  timezone: z.string().max(80).default('America/Mexico_City'),
  schedule: z
    .array(
      z.object({
        id: z.string().max(64),
        time: z.string().regex(/^\d{2}:\d{2}$/),
        amountMl: z.number().min(50).max(1000),
        enabled: z.boolean(),
      })
    )
    .max(24),
  nightStartTime: z.string().regex(/^\d{2}:\d{2}$/).default('20:30'),
  nightEndTime: z.string().regex(/^\d{2}:\d{2}$/).default('07:00'),
  nightProtectionEnabled: z.boolean().default(true),
  goalReachedToday: z.boolean().default(false),
  hideSensitiveNotifications: z.boolean().default(true),
});

app.post('/api/push/subscribe', verifyFirebaseAuth, (req: AuthedRequest, res) => {
  const parsed = pushSubscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Datos de suscripción push inválidos.' });
  }
  pushSubscribers.set(req.uid!, parsed.data);
  return res.json({
    ok: true,
    scheduledSlots: parsed.data.schedule.filter((s) => s.enabled).length,
    serverPersistent: !process.env.VERCEL,
    hasPersistentVapid: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
  });
});

const pushTestSchema = z
  .object({
    subscription: pushSubscriptionObjectSchema.optional(),
    hideSensitiveNotifications: z.boolean().optional(),
  })
  .optional();

app.post('/api/push/test', verifyFirebaseAuth, async (req: AuthedRequest, res) => {
  if (!vapidKeys) {
    return res.status(503).json({ error: 'Las notificaciones push no están disponibles en este entorno.' });
  }
  const parsedBody = pushTestSchema.safeParse(req.body);
  const storedEntry = pushSubscribers.get(req.uid!);
  const targetSub = storedEntry?.subscription || (parsedBody.success ? parsedBody.data?.subscription : undefined);
  const hideSensitive =
    storedEntry?.hideSensitiveNotifications ??
    (parsedBody.success ? parsedBody.data?.hideSensitiveNotifications : undefined) ??
    true;

  if (!targetSub) {
    return res.status(404).json({ error: 'Primero activa las notificaciones push en este dispositivo.' });
  }
  try {
    const body = hideSensitive
      ? 'Notificación de prueba de Mi Salud 360: toma 250 ml de agua natural.'
      : 'Prueba exitosa: aquí recibirás tus recordatorios de hidratación (250 ml).';
    await webpush.sendNotification(
      targetSub,
      JSON.stringify({
        title: 'Mi Salud 360 — Recordatorio de agua',
        body,
        type: 'hydration',
        amountMl: 250,
        tag: 'test-push',
        url: '/?tab=hidratacion',
      })
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'No se pudo entregar la notificación push al navegador.' });
  }
});

const snoozeSchema = z.object({
  minutes: z.number().int().min(1).max(60),
  amountMl: z.number().int().min(50).max(1000).default(250),
});

app.post('/api/push/snooze', verifyFirebaseAuth, (req: AuthedRequest, res) => {
  const parsed = snoozeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Parámetros de posposición inválidos.' });
  }
  const uid = req.uid!;
  const existingTimer = snoozeTimers.get(uid);
  if (existingTimer) clearTimeout(existingTimer);

  const timer = setTimeout(async () => {
    const entry = pushSubscribers.get(uid);
    if (!entry || entry.goalReachedToday) return;
    try {
      await webpush.sendNotification(
        entry.subscription,
        JSON.stringify({
          title: 'Mi Salud 360 — Recordatorio',
          body: entry.hideSensitiveNotifications
            ? 'Recordatorio pospuesto de tu pausa de bienestar.'
            : `Recordatorio de hidratación: toma ${parsed.data.amountMl} ml de agua natural.`,
          type: 'hydration',
          amountMl: parsed.data.amountMl,
          tag: 'hydration-snooze',
          url: '/?tab=hidratacion',
        })
      );
    } catch {
      // ignore delivery failure on expired sub
    }
    snoozeTimers.delete(uid);
  }, parsed.data.minutes * 60_000);

  snoozeTimers.set(uid, timer);
  return res.json({ ok: true, scheduledInMinutes: parsed.data.minutes });
});

// Downloadable .ics calendar fallback for devices without background push support
app.post('/api/calendar/hydration.ics', verifyFirebaseAuth, (req: AuthedRequest, res) => {
  const schema = z.object({
    schedule: z
      .array(
        z.object({
          time: z.string().regex(/^\d{2}:\d{2}$/),
          amountMl: z.number().min(50).max(1000),
          enabled: z.boolean(),
        })
      )
      .max(24),
    hideSensitive: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Horario inválido para generar calendario.' });
  }

  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  const dateStr = `${y}${m}${d}`;

  const events = parsed.data.schedule
    .filter((s) => s.enabled)
    .map((slot, idx) => {
      const [hh, mm] = slot.time.split(':');
      const summary = parsed.data.hideSensitive
        ? 'Pausa de hidratación — Mi Salud 360'
        : `Tomar ${slot.amountMl} ml de agua natural — Mi Salud 360`;
      return [
        'BEGIN:VEVENT',
        `UID:misalud360-agua-${idx}-${dateStr}@local`,
        `DTSTART;TZID=America/Mexico_City:${dateStr}T${hh}${mm}00`,
        `DTEND;TZID=America/Mexico_City:${dateStr}T${hh}${String(Math.min(59, Number(mm) + 10)).padStart(2, '0')}00`,
        'RRULE:FREQ=DAILY',
        `SUMMARY:${summary}`,
        'DESCRIPTION:Recordatorio diario generado por Mi Salud 360.',
        'BEGIN:VALARM',
        'TRIGGER:PT0M',
        'ACTION:DISPLAY',
        `DESCRIPTION:${summary}`,
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n');
    });

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mi Salud 360//Recordatorios de Hidratacion//ES',
    'CALSCALE:GREGORIAN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="recordatorios-hidratacion-misalud360.ics"');
  return res.send(ics);
});

// === GEMINI AI ENDPOINTS (SERVER-SIDE ONLY) ===

const aiChatSchema = z.object({
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(4000),
      })
    )
    .max(20)
    .default([]),
  includeClinicalData: z.boolean().default(false),
  context: z.object({
    profileSummary: z.string().max(2500).optional(),
    clinicalSummary: z.string().max(3000).optional(),
    todaySummary: z.string().max(2000).optional(),
    pantryItems: z.array(z.string().max(100)).max(60).optional(),
    weeklyMenuSummary: z.string().max(2500).optional(),
  }),
});

app.post('/api/ai/chat', verifyFirebaseAuth, async (req: AuthedRequest, res) => {
  const parsed = aiChatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Solicitud al asistente inválida.' });
  }

  try {
    const ai = getGeminiClient();
    const { message, history, includeClinicalData, context } = parsed.data;

    const contextBlocks: string[] = [];
    if (context.profileSummary) contextBlocks.push(`PERFIL Y PREFERENCIAS:\n${context.profileSummary}`);
    if (context.todaySummary) contextBlocks.push(`ESTADO DE HOY:\n${context.todaySummary}`);
    if (context.weeklyMenuSummary) contextBlocks.push(`MENÚ SEMANAL ACTUAL:\n${context.weeklyMenuSummary}`);
    if (context.pantryItems && context.pantryItems.length > 0) {
      contextBlocks.push(`DESPENSA DISPONIBLE EN CASA:\n${context.pantryItems.join(', ')}`);
    }
    if (includeClinicalData && context.clinicalSummary) {
      contextBlocks.push(`ANÁLISIS CLÍNICOS AUTORIZADOS POR EL USUARIO:\n${context.clinicalSummary}`);
    } else {
      contextBlocks.push('ANÁLISIS CLÍNICOS: El usuario no autorizó compartir datos clínicos en esta consulta.');
    }

    const systemInstruction = `Eres el asistente personal de bienestar y alimentación de "Mi Salud 360" en español de México.
Responde de forma clara, cálida, práctica, empática y sin mensajes culpabilizantes.
Prioriza recetas sencillas, rápidas, económicas y con ingredientes fáciles de encontrar en México según el perfil del usuario.

REGLAS CLÍNICAS Y DE SEGURIDAD ESTRICTAS (OBLIGATORIAS):
1. NUNCA diagnostiques enfermedades.
2. NUNCA prescribas medicamentos ni dosis, ni recomiendes suspender tratamientos médicos.
3. NUNCA prometas ni garantices que una dieta, alimento o suplemento normalizará un indicador clínico.
4. NUNCA inventes valores de laboratorio, rangos de referencia ni información nutricional exacta que no esté verificada; marca siempre como "aproximado" cualquier cálculo nutricional.
5. Indica claramente qué recomendaciones requieren confirmación o seguimiento con un profesional de la salud.
6. Evita dietas extremas, hiperproteicas o restricciones renales no indicadas por un profesional.
7. Usa formato limpio con listas breves y pasos concretos.

CONTEXTO DEL USUARIO (SOLO LO AUTORIZADO):
${contextBlocks.join('\n\n')}`;

    const conversationText = history
      .map((h) => `${h.role === 'user' ? 'Usuario' : 'Asistente'}: ${h.text}`)
      .join('\n');
    const prompt = conversationText ? `${conversationText}\nUsuario: ${message}` : message;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    return res.json({ reply: response.text || 'No pude generar una respuesta en este momento.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error al consultar el asistente inteligente.';
    return res.status(502).json({ error: msg });
  }
});

// "¿Puedo comer esto?" — Food / Dish / Nutrition Label analyzer
const foodCheckSchema = z.object({
  query: z.string().max(400).default(''),
  imageBase64: z.string().max(8_000_000).optional(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
  includeClinicalData: z.boolean().default(false),
  profileSummary: z.string().max(2000).optional(),
  clinicalSummary: z.string().max(2500).optional(),
});

app.post('/api/ai/food-check', verifyFirebaseAuth, async (req: AuthedRequest, res) => {
  const parsed = foodCheckSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Envía el nombre del alimento o una fotografía válida.' });
  }
  const { query, imageBase64, mimeType, includeClinicalData, profileSummary, clinicalSummary } = parsed.data;
  if (!query.trim() && !imageBase64) {
    return res.status(400).json({ error: 'Escribe el nombre del alimento o sube una foto de su etiqueta nutricional.' });
  }

  try {
    const ai = getGeminiClient();
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (imageBase64 && mimeType) {
      parts.push({ inlineData: { mimeType, data: imageBase64 } });
    }
    parts.push({
      text: `Analiza este alimento, platillo o etiqueta nutricional en español de México: "${query || 'Producto en la fotografía adjunta'}".
Contexto del usuario: ${profileSummary || 'Adulto en México buscando hábitos saludables y alimentación equilibrada.'}
${includeClinicalData && clinicalSummary ? `Contexto clínico autorizado: ${clinicalSummary}` : 'Sin datos clínicos adjuntos.'}
IMPORTANTE: No inventes cifras nutricionales exactas si no son visibles o verificables; indícalo con honestidad. No digas "prohibido" salvo alergia/restricción confirmada. No diagnostiques ni garantices cambios en análisis clínicos.`,
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            foodName: { type: Type.STRING },
            verdict: { type: Type.STRING, enum: ['recomendado', 'moderacion', 'limitar'] },
            suitableRegularly: { type: Type.STRING },
            reasonablePortion: { type: Type.STRING },
            aspectsToModerate: { type: Type.STRING },
            relationToGoals: { type: Type.STRING },
            healthyAlternatives: { type: Type.ARRAY, items: { type: Type.STRING } },
            nutritionNote: { type: Type.STRING },
          },
          required: [
            'foodName',
            'verdict',
            'suitableRegularly',
            'reasonablePortion',
            'aspectsToModerate',
            'relationToGoals',
            'healthyAlternatives',
            'nutritionNote',
          ],
        },
      },
    });

    const jsonText = (response.text || '{}').trim();
    const result = JSON.parse(jsonText);
    return res.json({ result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'No se pudo analizar el alimento.';
    return res.status(502).json({ error: msg });
  }
});

// OCR / AI extraction of Clinical Lab photos or PDFs (requires manual confirmation on client)
const extractLabSchema = z.object({
  fileBase64: z.string().min(20).max(9_000_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
});

function extractCleanJson(raw: string): Record<string, unknown> {
  const trimmed = (raw || '{}').trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped) as Record<string, unknown>;
}

function isTransientGeminiError(err: unknown): boolean {
  const rec = err as { status?: number; code?: number | string; message?: string } | null;
  const status = Number(rec?.status || rec?.code || 0);
  const msg = String(rec?.message || '').toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('timeout')
  );
}

app.post('/api/ai/extract-lab', verifyFirebaseAuth, async (req: AuthedRequest, res) => {
  const parsed = extractLabSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Adjunta una imagen (JPG/PNG/WebP) o documento PDF válido.' });
  }

  try {
    const ai = getGeminiClient();
    let lastErr: unknown = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: parsed.data.mimeType,
                  data: parsed.data.fileBase64,
                },
              },
              {
                text: `Extrae con precisión los indicadores clínicos visibles en este estudio de laboratorio en español de México.
NO inventes valores, rangos ni unidades que no aparezcan en el documento. Si un dato numérico no está claro, omítelo o colócalo como texto en textValue.
Clasifica la categoría en una de: "Química sanguínea", "Hemoglobina glucosilada", "Antígeno prostático", "Biometría hemática", "Examen general de orina", "Perfil de lípidos", "Perfil hepático", "Función renal", "Perfil tiroideo", u "Otro estudio".`,
              },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                date: { type: Type.STRING, description: 'Fecha en formato YYYY-MM-DD si aparece visible.' },
                labName: { type: Type.STRING },
                category: { type: Type.STRING },
                fasting: { type: Type.BOOLEAN },
                indicators: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      numericValue: { type: Type.NUMBER },
                      textValue: { type: Type.STRING },
                      unit: { type: Type.STRING },
                      labRefText: { type: Type.STRING },
                      labMin: { type: Type.NUMBER },
                      labMax: { type: Type.NUMBER },
                    },
                    required: ['name', 'unit', 'labRefText'],
                  },
                },
                extractionWarning: { type: Type.STRING },
              },
              required: ['category', 'indicators'],
            },
          },
        });

        const extracted = extractCleanJson(response.text || '{}');
        return res.json({ extracted });
      } catch (err: unknown) {
        lastErr = err;
        if (attempt < 2 && isTransientGeminiError(err)) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }

    throw lastErr || new Error('No se pudieron extraer los valores del archivo.');
  } catch (err: unknown) {
    const rec = err as { status?: number; code?: number | string; message?: string } | null;
    const status = Number(rec?.status || rec?.code || 0);
    const rawMsg = err instanceof Error ? err.message : 'No se pudieron extraer los valores del archivo.';
    if (status === 429 || rawMsg.toLowerCase().includes('resource_exhausted')) {
      return res.status(429).json({
        error: 'El servicio de lectura recibió muchas solicitudes seguidas. Espera unos segundos y reintenta.',
      });
    }
    return res.status(502).json({ error: rawMsg });
  }
});

// === RECIPE PREPARATION VIDEOS (YouTube + oEmbed verification + Gemini Search fallback) ===
interface RecipeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  thumbnail: string;
  embedUrl: string;
  watchUrl: string;
}

const recipeVideoCache = new Map<string, { videos: RecipeVideoItem[]; expiresAt: number }>();
const VIDEO_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

function parseDurationMinutes(duration: string): number | null {
  if (!duration) return null;
  const parts = duration.split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] + parts[1] / 60;
  if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60;
  return null;
}

function buildRecipeVideoItem(videoId: string, title: string, channel: string, duration = ''): RecipeVideoItem {
  return {
    videoId,
    title: title.trim() || 'Video de preparación',
    channel: channel.trim() || 'YouTube',
    duration: duration.trim(),
    thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0&hl=es`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

async function verifyEmbeddableYouTube(
  candidates: Array<{ videoId: string; title: string; channel: string; duration: string }>
): Promise<RecipeVideoItem[]> {
  const unique = new Map<string, { videoId: string; title: string; channel: string; duration: string }>();
  for (const c of candidates) {
    if (YOUTUBE_ID_RE.test(c.videoId) && !unique.has(c.videoId)) {
      unique.set(c.videoId, c);
    }
  }
  const list = Array.from(unique.values()).slice(0, 8);
  const checks = await Promise.all(
    list.map(async (c) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const oeRes = await fetch(
          `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${c.videoId}`)}`,
          { signal: controller.signal }
        );
        clearTimeout(timer);
        if (!oeRes.ok) return null;
        const oe = (await oeRes.json()) as { title?: string; author_name?: string };
        return buildRecipeVideoItem(
          c.videoId,
          c.title || oe.title || 'Video de preparación',
          c.channel || oe.author_name || 'YouTube',
          c.duration
        );
      } catch {
        return null;
      }
    })
  );
  return checks.filter((item): item is RecipeVideoItem => item !== null).slice(0, 4);
}

async function searchYouTubeCookingVideos(searchQuery: string): Promise<RecipeVideoItem[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const ytRes = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}&hl=es&gl=MX`,
      {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept-Language': 'es-MX,es;q=0.9',
          Cookie: 'CONSENT=YES+cb.20210328-17-p0.es+FX+667',
        },
      }
    );
    clearTimeout(timer);
    if (!ytRes.ok) return [];

    const html = await ytRes.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];

    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
    const rawCandidates: Array<{ videoId: string; title: string; channel: string; duration: string }> = [];

    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || [];
      for (const it of items) {
        const v = it?.videoRenderer;
        if (!v?.videoId || !YOUTUBE_ID_RE.test(v.videoId)) continue;
        const duration = v.lengthText?.simpleText || '';
        const mins = parseDurationMinutes(duration);
        // Skip live streams (no duration) and excessively long compilations
        if (mins === null || mins > 25) continue;
        const title = v.title?.runs?.map((r) => r.text || '').join('') || '';
        const channel = v.ownerText?.runs?.[0]?.text || '';
        rawCandidates.push({ videoId: v.videoId, title, channel, duration });
        if (rawCandidates.length >= 8) break;
      }
      if (rawCandidates.length >= 8) break;
    }

    if (rawCandidates.length === 0) return [];
    return await verifyEmbeddableYouTube(rawCandidates);
  } catch {
    return [];
  }
}

async function searchVideosViaGeminiGrounding(searchQuery: string): Promise<RecipeVideoItem[]> {
  if (!process.env.GEMINI_API_KEY) return [];
  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Busca en YouTube 4 videos tutoriales cortos y claros en español sobre: "${searchQuery}". Incluye los enlaces completos de youtube.com/watch?v=...`,
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const candidates: Array<{ videoId: string; title: string; channel: string; duration: string }> = [];
    const extractIdsFromText = (text: string, fallbackTitle = '') => {
      const re = /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        candidates.push({ videoId: m[1], title: fallbackTitle, channel: '', duration: '' });
      }
    };

    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    for (const chunk of chunks) {
      const uri = chunk?.web?.uri || '';
      const title = chunk?.web?.title || '';
      if (uri) extractIdsFromText(uri, title);
    }
    if (response.text) {
      extractIdsFromText(response.text);
    }

    if (candidates.length === 0) return [];
    return await verifyEmbeddableYouTube(candidates);
  } catch {
    return [];
  }
}

app.get('/api/recipes/videos', verifyFirebaseAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ || rawQ.length > 140) {
      return res.status(400).json({ error: 'Consulta de receta inválida.' });
    }

    const lower = rawQ.toLowerCase();
    const searchQuery =
      lower.includes('receta') || lower.includes('como ') || lower.includes('cómo ')
        ? `${rawQ} paso a paso`
        : `${rawQ} receta facil paso a paso`;
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`;

    const cacheKey = searchQuery.toLowerCase();
    const cached = recipeVideoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return res.json({ videos: cached.videos, searchUrl });
    }

    let videos = await searchYouTubeCookingVideos(searchQuery);
    if (videos.length === 0) {
      videos = await searchVideosViaGeminiGrounding(searchQuery);
    }

    if (videos.length > 0) {
      if (recipeVideoCache.size >= 200) {
        const firstKey = recipeVideoCache.keys().next().value;
        if (firstKey) recipeVideoCache.delete(firstKey);
      }
      recipeVideoCache.set(cacheKey, {
        videos,
        expiresAt: Date.now() + VIDEO_CACHE_TTL_MS,
      });
    }

    return res.json({ videos, searchUrl });
  } catch (err: unknown) {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 140) : '';
    const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${rawQ} receta facil`)}`;
    return res.status(200).json({
      videos: [],
      searchUrl,
      error: err instanceof Error ? err.message : 'No se pudieron cargar los videos.',
    });
  }
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'mi-salud-360',
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    hasFirebaseProject: Boolean(firebaseProjectId),
  });
});

// JSON error fallback for Express body parser (e.g., PayloadTooLargeError / invalid JSON)
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (!err) return next();
  const status = (err as { status?: number; statusCode?: number })?.status ||
    (err as { status?: number; statusCode?: number })?.statusCode ||
    500;
  if (status === 413) {
    return res.status(413).json({
      error: 'El archivo es demasiado pesado. Intenta con una foto más ligera o comprime el PDF.',
    });
  }
  const message = err instanceof Error ? err.message : 'Error interno en el servidor.';
  return res.status(status).json({ error: message });
});

export { app };
export default app;
