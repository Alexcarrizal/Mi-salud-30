import { HydrationSlot, NightProtectionConfig, UserProfile } from '../types/health';
import { authedFetch, urlBase64ToUint8Array } from './apiClient';
import { playSoftAlertTone } from './healthUtils';

export interface HydrationReminderEventDetail {
  title: string;
  message: string;
  amountMl: number;
  slotId?: string;
}

export interface PendingHydrationSnooze {
  fireAt: number;
  amountMl: number;
}

const SNOOZE_KEY_PREFIX = 'misalud360_hydration_snooze_';
const NOTIFIED_KEY_PREFIX = 'misalud360_hydration_notified_';

export function parseHHMMToMinutes(hhmm: string): number {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  const h = Number(m[1]) % 24;
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || min < 0 || min > 59) return -1;
  return h * 60 + min;
}

export function isWithinQuietHours(
  currentHHMM: string,
  quietStart?: string,
  quietEnd?: string
): boolean {
  const cur = parseHHMMToMinutes(currentHHMM);
  const start = parseHHMMToMinutes(quietStart || '20:30');
  const end = parseHHMMToMinutes(quietEnd || '07:00');
  if (cur < 0 || start < 0 || end < 0) return false;
  if (start === end) return false;
  if (start > end) {
    // Overnight window, e.g. 20:30 to 07:00
    return cur >= start || cur < end;
  }
  return cur >= start && cur < end;
}

export function getNextScheduledHydrationSlot(
  schedule: HydrationSlot[] | undefined,
  currentHHMM: string,
  nightProtection?: NightProtectionConfig
): { slot: HydrationSlot; isTomorrow: boolean } | null {
  const enabled = (schedule || [])
    .filter((s) => s.enabled && parseHHMMToMinutes(s.time) >= 0)
    .filter((s) =>
      nightProtection?.enabled
        ? !isWithinQuietHours(s.time, nightProtection.quietStart, nightProtection.quietEnd)
        : true
    )
    .sort((a, b) => parseHHMMToMinutes(a.time) - parseHHMMToMinutes(b.time));

  if (enabled.length === 0) return null;

  const curMin = parseHHMMToMinutes(currentHHMM);
  const upcomingToday = enabled.find((s) => parseHHMMToMinutes(s.time) > curMin);
  if (upcomingToday) {
    return { slot: upcomingToday, isTomorrow: false };
  }
  return { slot: enabled[0], isTomorrow: true };
}

export function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function getActiveServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    let existing = await navigator.serviceWorker.getRegistration();
    if (!existing) {
      try {
        existing = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
      } catch {
        // Ignore if custom SW registration is not allowed in this origin/mode
      }
    }

    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 4000));
    const readyReg = await Promise.race([
      navigator.serviceWorker.ready.catch(() => null),
      timeout,
    ]);
    return readyReg || existing || null;
  } catch {
    return null;
  }
}

export async function showLocalHydrationNotification(params: {
  title: string;
  body: string;
  amountMl?: number;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const amountMl = params.amountMl || 250;
  const tag = params.tag || `hydration-${Date.now()}`;

  try {
    const reg = await getActiveServiceWorkerRegistration();
    if (reg && 'showNotification' in reg) {
      const options: NotificationOptions & {
        renotify?: boolean;
        vibrate?: number[];
        actions?: Array<{ action: string; title: string }>;
      } = {
        body: params.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag,
        renotify: true,
        vibrate: [120, 60, 120],
        data: {
          url: '/?tab=hidratacion',
          type: 'hydration',
          amountMl,
        },
        actions: [
          { action: 'drank', title: 'Ya tomé agua' },
          { action: 'snooze10', title: 'Recordar en 10 min' },
        ],
      };
      await reg.showNotification(params.title, options);
      return true;
    }
  } catch {
    // Fallback to Window Notification API below
  }

  try {
    const notif = new Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      tag,
    });
    notif.onclick = () => {
      window.focus();
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export function emitInAppHydrationReminder(detail: HydrationReminderEventDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<HydrationReminderEventDetail>('misalud360:hydration-reminder', { detail }));
}

export function savePendingSnooze(uid: string, minutes: number, amountMl = 250): void {
  try {
    const payload: PendingHydrationSnooze = {
      fireAt: Date.now() + minutes * 60_000,
      amountMl,
    };
    localStorage.setItem(`${SNOOZE_KEY_PREFIX}${uid}`, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

export function readPendingSnooze(uid: string): PendingHydrationSnooze | null {
  try {
    const raw = localStorage.getItem(`${SNOOZE_KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingHydrationSnooze;
    if (!parsed || typeof parsed.fireAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPendingSnooze(uid: string): void {
  try {
    localStorage.removeItem(`${SNOOZE_KEY_PREFIX}${uid}`);
  } catch {
    // ignore
  }
}

export function hasSlotNotifiedToday(uid: string, dateKey: string, slotKey: string): boolean {
  try {
    return localStorage.getItem(`${NOTIFIED_KEY_PREFIX}${uid}_${dateKey}_${slotKey}`) === '1';
  } catch {
    return false;
  }
}

export function markSlotNotifiedToday(uid: string, dateKey: string, slotKey: string): void {
  try {
    localStorage.setItem(`${NOTIFIED_KEY_PREFIX}${uid}_${dateKey}_${slotKey}`, '1');
  } catch {
    // ignore
  }
}

export interface PushSyncResult {
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  pushSubscribed: boolean;
  serverPersistent?: boolean;
  hasPersistentVapid?: boolean;
  message: string;
}

export async function syncWebPushSubscription(
  profile: UserProfile,
  goalReachedToday: boolean,
  options: { requestPermission?: boolean; showConfirmationNotification?: boolean } = {}
): Promise<PushSyncResult> {
  const { requestPermission = true, showConfirmationNotification = false } = options;

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      ok: false,
      permission: 'unsupported',
      pushSubscribed: false,
      message:
        'Tu navegador actual no soporta notificaciones del sistema. Puedes usar los avisos dentro de la app o descargar el archivo de calendario (.ics).',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default' && requestPermission) {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== 'granted') {
    const iframeHint = isInsideIframe()
      ? ' Si estás viendo la app en la vista previa integrada, ábrela en su propia pestaña (mi-salud-360mx.vercel.app) para conceder permisos.'
      : ' Haz clic en el candado junto a la dirección del sitio para permitir notificaciones.';
    return {
      ok: false,
      permission,
      pushSubscribed: false,
      message: `Permiso de notificaciones no concedido.${iframeHint}`,
    };
  }

  if (showConfirmationNotification) {
    playSoftAlertTone();
    await showLocalHydrationNotification({
      title: 'Mi Salud 360 — Recordatorios activados',
      body: 'Te avisaremos a las horas de tu horario diurno para tomar agua.',
      amountMl: 250,
      tag: 'hydration-enabled',
    });
  }

  // Try full Web Push subscription when PushManager & SW are available
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    return {
      ok: true,
      permission,
      pushSubscribed: false,
      message:
        'Notificaciones activadas mientras la app esté abierta. Para recibirlas con la app cerrada, instala la PWA o importa el calendario (.ics).',
    };
  }

  try {
    const keyResp = await fetch('/api/push/vapid-public-key');
    const keyJson = (await keyResp.json().catch(() => ({}))) as { publicKey?: string };
    const publicKey = keyJson.publicKey;
    if (!publicKey) {
      return {
        ok: true,
        permission,
        pushSubscribed: false,
        message:
          'Notificaciones del navegador activadas. El servidor no tiene clave Push configurada; los avisos funcionarán con la app abierta y con el calendario (.ics).',
      };
    }

    const reg = await getActiveServiceWorkerRegistration();
    if (!reg || !reg.pushManager) {
      return {
        ok: true,
        permission,
        pushSubscribed: false,
        message:
          'Notificaciones del navegador activadas con tu horario diurno. Si quieres avisos con la app cerrada, instala Mi Salud 360 en tu dispositivo o usa el calendario (.ics).',
      };
    }

    const expectedKeyBytes = urlBase64ToUint8Array(publicKey);
    let sub = await reg.pushManager.getSubscription();

    // If an older subscription used a different VAPID key (e.g. serverless key rotation), replace it cleanly
    if (sub && sub.options?.applicationServerKey) {
      const currentBytes = new Uint8Array(sub.options.applicationServerKey);
      const keysMatch =
        currentBytes.length === expectedKeyBytes.length &&
        currentBytes.every((b, idx) => b === expectedKeyBytes[idx]);
      if (!keysMatch) {
        try {
          await sub.unsubscribe();
        } catch {
          // ignore
        }
        sub = null;
      }
    }

    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: expectedKeyBytes as unknown as BufferSource,
      });
    }

    const resp = await authedFetch('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        subscription: sub.toJSON(),
        schedule: profile.hydrationSchedule,
        timezone: profile.timezone,
        nightStartTime: profile.nightProtection.quietStart,
        nightEndTime: profile.nightProtection.quietEnd,
        nightProtectionEnabled: profile.nightProtection.enabled,
        goalReachedToday,
        hideSensitiveNotifications: profile.hideSensitiveNotifications,
      }),
    });

    if (!resp.ok) {
      return {
        ok: true,
        permission,
        pushSubscribed: false,
        message:
          'Notificaciones del navegador activadas con tu horario. No se pudo sincronizar el servidor Push en segundo plano; usa también el respaldo .ics si cierras el navegador.',
      };
    }

    const data = (await resp.json().catch(() => ({}))) as {
      scheduledSlots?: number;
      serverPersistent?: boolean;
      hasPersistentVapid?: boolean;
    };

    const slotsCount = data.scheduledSlots ?? profile.hydrationSchedule.filter((s) => s.enabled).length;
    if (data.serverPersistent === false) {
      return {
        ok: true,
        permission,
        pushSubscribed: true,
        serverPersistent: false,
        hasPersistentVapid: data.hasPersistentVapid,
        message: `Notificaciones activadas (${slotsCount} horarios). Recibirás avisos automáticos con sonido mientras la app esté abierta en una pestaña o instalada; para alarmas nativas con el teléfono bloqueado, descarga también el archivo .ics en tu calendario.`,
      };
    }

    return {
      ok: true,
      permission,
      pushSubscribed: true,
      serverPersistent: true,
      hasPersistentVapid: data.hasPersistentVapid,
      message: `Notificaciones y Web Push sincronizados correctamente (${slotsCount} recordatorios diurnos activos).`,
    };
  } catch {
    return {
      ok: true,
      permission,
      pushSubscribed: false,
      message:
        'Notificaciones del navegador activadas con tu horario diurno. Si cierras la pestaña por completo, te recomendamos importar también el respaldo de calendario (.ics).',
    };
  }
}

export async function sendTestHydrationNotification(
  profile: UserProfile | null
): Promise<{ ok: boolean; message: string }> {
  playSoftAlertTone();

  const bodyText = profile?.hideSensitiveNotifications
    ? 'Hora de tu pausa de hidratación: toma 250 ml de agua natural.'
    : 'Hora de hidratarte: toma 250 ml de agua natural para cuidar tu bienestar.';

  emitInAppHydrationReminder({
    title: 'Recordatorio de hidratación',
    message: bodyText,
    amountMl: 250,
  });

  // Ensure permission if user hasn't decided yet
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
    try {
      await Notification.requestPermission();
    } catch {
      // ignore
    }
  }

  let deliveredNative = false;
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    deliveredNative = await showLocalHydrationNotification({
      title: 'Mi Salud 360 — Recordatorio de agua',
      body: bodyText,
      amountMl: 250,
      tag: 'hydration-test',
    });
  }

  // Also test Web Push endpoint if a subscription exists (sending subscription so Vercel cold starts still succeed)
  let deliveredPush = false;
  try {
    const reg = await getActiveServiceWorkerRegistration();
    const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
    const resp = await authedFetch('/api/push/test', {
      method: 'POST',
      body: JSON.stringify({
        subscription: sub ? sub.toJSON() : undefined,
        hideSensitiveNotifications: profile?.hideSensitiveNotifications ?? true,
      }),
    });
    if (resp.ok) {
      deliveredPush = true;
    }
  } catch {
    // ignore push fallback failure
  }

  if (deliveredNative || deliveredPush) {
    return {
      ok: true,
      message:
        'Notificación de prueba enviada al sistema y en pantalla. Si no viste el aviso fuera de la app, revisa que el modo "No molestar" de tu dispositivo esté desactivado.',
    };
  }

  const perm = getNotificationPermissionState();
  if (perm === 'denied') {
    return {
      ok: false,
      message:
        'Mostramos el aviso dentro de la app, pero las notificaciones del sistema están bloqueadas en tu navegador. Desbloquéalas en el candado junto a la dirección web.',
    };
  }

  return {
    ok: true,
    message:
      'Mostramos el aviso de prueba arriba en pantalla. Pulsa "Activar notificaciones" para permitir también avisos del sistema.',
  };
}
