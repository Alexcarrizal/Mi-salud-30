import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, Droplets, X } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { getCurrentHHMM, getTodayKey, playSoftAlertTone } from '../lib/healthUtils';
import { authedFetch } from '../lib/apiClient';
import {
  clearPendingSnooze,
  hasSlotNotifiedToday,
  HydrationReminderEventDetail,
  isWithinQuietHours,
  markSlotNotifiedToday,
  parseHHMMToMinutes,
  readPendingSnooze,
  savePendingSnooze,
  showLocalHydrationNotification,
  syncWebPushSubscription,
} from '../lib/hydrationNotifications';

export const HydrationReminderManager: React.FC = () => {
  const { user, profile, hydrationLogs, addHydrationLog } = useHealth();
  const [activeReminder, setActiveReminder] = useState<HydrationReminderEventDetail | null>(null);
  const lastSyncedSignatureRef = useRef<string>('');

  const tz = profile?.timezone || 'America/Mexico_City';
  const todayKey = getTodayKey(tz);
  const goalMl = profile?.hydrationGoalMl || 1850;

  const todayEffectiveMl = useMemo(
    () =>
      hydrationLogs
        .filter((l) => l.dateKey === todayKey)
        .reduce((sum, l) => sum + (Number(l.effectiveMl) || 0), 0),
    [hydrationLogs, todayKey]
  );

  const goalReachedToday = todayEffectiveMl >= goalMl;

  // Listen to explicit in-app reminder events (e.g. from "Probar notificación")
  useEffect(() => {
    const onReminder = (ev: Event) => {
      const detail = (ev as CustomEvent<HydrationReminderEventDetail>).detail;
      if (detail?.message) {
        setActiveReminder(detail);
      }
    };
    window.addEventListener('misalud360:hydration-reminder', onReminder);
    return () => window.removeEventListener('misalud360:hydration-reminder', onReminder);
  }, []);

  // Quietly keep Web Push subscription synchronized whenever schedule, quiet hours, or goal status changes
  useEffect(() => {
    if (!user || !profile) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const sig = JSON.stringify({
      uid: user.uid,
      schedule: profile.hydrationSchedule,
      nightProtection: profile.nightProtection,
      hideSensitive: profile.hideSensitiveNotifications,
      timezone: profile.timezone,
      goalReachedToday,
    });
    if (lastSyncedSignatureRef.current === sig) return;

    const timer = window.setTimeout(() => {
      lastSyncedSignatureRef.current = sig;
      void syncWebPushSubscription(profile, goalReachedToday, {
        requestPermission: false,
        showConfirmationNotification: false,
      });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [user, profile, goalReachedToday]);

  const checkDueReminders = useCallback(async () => {
    if (!user || !profile) return;

    // 1. Check pending snoozed reminder first
    const pendingSnooze = readPendingSnooze(user.uid);
    if (pendingSnooze && Date.now() >= pendingSnooze.fireAt) {
      clearPendingSnooze(user.uid);
      if (!goalReachedToday) {
        const body = profile.hideSensitiveNotifications
          ? `Recordatorio pospuesto: toma ${pendingSnooze.amountMl} ml de agua natural.`
          : `Recordatorio de hidratación: toma ${pendingSnooze.amountMl} ml de agua natural.`;
        playSoftAlertTone();
        setActiveReminder({
          title: 'Recordatorio de hidratación',
          message: body,
          amountMl: pendingSnooze.amountMl,
        });
        await showLocalHydrationNotification({
          title: 'Mi Salud 360 — Hora de tomar agua',
          body,
          amountMl: pendingSnooze.amountMl,
          tag: 'hydration-snooze',
        });
      }
      return;
    }

    // 2. Check scheduled daytime hydration slots
    if (goalReachedToday) return;

    const currentDateKey = getTodayKey(profile.timezone || 'America/Mexico_City');
    const currentHHMM = getCurrentHHMM(profile.timezone || 'America/Mexico_City');
    const currentMinutes = parseHHMMToMinutes(currentHHMM);
    if (currentMinutes < 0) return;

    if (
      profile.nightProtection?.enabled &&
      isWithinQuietHours(
        currentHHMM,
        profile.nightProtection.quietStart,
        profile.nightProtection.quietEnd
      )
    ) {
      return;
    }

    for (const slot of profile.hydrationSchedule || []) {
      if (!slot.enabled) continue;
      const slotMinutes = parseHHMMToMinutes(slot.time);
      if (slotMinutes < 0) continue;

      // 2-minute grace window handles background tab timer throttling reliably
      const diff = currentMinutes - slotMinutes;
      if (diff >= 0 && diff <= 2) {
        const slotKey = `${slot.id}_${slot.time}`;
        if (hasSlotNotifiedToday(user.uid, currentDateKey, slotKey)) continue;

        markSlotNotifiedToday(user.uid, currentDateKey, slotKey);
        const amountMl = slot.amountMl || 250;
        const body = profile.hideSensitiveNotifications
          ? `Es momento de tu pausa de hidratación (${amountMl} ml de agua natural).`
          : `Hora de hidratarte (${slot.time}): toma ${amountMl} ml de agua natural.`;

        playSoftAlertTone();
        setActiveReminder({
          title: `Hora de tomar agua (${slot.time})`,
          message: body,
          amountMl,
          slotId: slot.id,
        });
        await showLocalHydrationNotification({
          title: 'Mi Salud 360 — Hora de tomar agua',
          body,
          amountMl,
          tag: `hydration-${slot.time}`,
        });
        break;
      }
    }
  }, [user, profile, goalReachedToday]);

  useEffect(() => {
    if (!user || !profile) return;
    void checkDueReminders();
    const interval = window.setInterval(() => {
      void checkDueReminders();
    }, 15_000);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void checkDueReminders();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, profile, checkDueReminders]);

  const handleLogWater = async () => {
    if (!activeReminder || !profile) return;
    const ml = activeReminder.amountMl || 250;
    await addHydrationLog({
      dateKey: getTodayKey(profile.timezone),
      time: getCurrentHHMM(profile.timezone),
      amountMl: ml,
      drinkType: 'Agua natural',
      hydrationFactor: 1.0,
      effectiveMl: ml,
    });
    setActiveReminder(null);
  };

  const handleSnooze = async (minutes: 10 | 30) => {
    if (!user) return;
    const ml = activeReminder?.amountMl || 250;
    savePendingSnooze(user.uid, minutes, ml);
    setActiveReminder(null);
    try {
      await authedFetch('/api/push/snooze', {
        method: 'POST',
        body: JSON.stringify({ minutes, amountMl: ml }),
      });
    } catch {
      // Local snooze timer already persisted in localStorage
    }
  };

  if (!activeReminder) return null;

  return (
    <div className="bg-sky-50 dark:bg-sky-950/70 border-b border-sky-200 dark:border-sky-800 px-4 sm:px-6 py-3 no-print">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <BellRing className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-sky-900 dark:text-sky-100">{activeReminder.title}</p>
            <p className="text-xs text-sky-800 dark:text-sky-200 leading-snug">{activeReminder.message}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleLogWater()}
            className="min-h-[36px] px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Droplets className="w-3.5 h-3.5" />
            Ya tomé agua (+{activeReminder.amountMl} ml)
          </button>
          <button
            type="button"
            onClick={() => void handleSnooze(10)}
            className="min-h-[36px] px-2.5 rounded-lg border border-sky-300 dark:border-sky-700 bg-white/80 dark:bg-slate-900/60 text-xs font-medium text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50"
          >
            10 min
          </button>
          <button
            type="button"
            onClick={() => void handleSnooze(30)}
            className="min-h-[36px] px-2.5 rounded-lg border border-sky-300 dark:border-sky-700 bg-white/80 dark:bg-slate-900/60 text-xs font-medium text-sky-900 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50"
          >
            30 min
          </button>
          <button
            type="button"
            onClick={() => setActiveReminder(null)}
            aria-label="Cerrar recordatorio"
            className="min-h-[36px] min-w-[36px] rounded-lg text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
