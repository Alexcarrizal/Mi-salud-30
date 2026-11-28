import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as fbUpdateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ActivityLog,
  DailyTaskState,
  HabitItem,
  HealthGoal,
  HydrationLog,
  LabReport,
  MedicalAppointment,
  PantryItem,
  ShoppingItem,
  SleepLog,
  UserProfile,
  WeeklyMenu,
  WeightLog,
} from '../types/health';
import {
  buildHydrationScheduleForSleep,
  createBlankUserProfile,
  createStarterHabits,
  INITIAL_WEEKLY_MENU_DAYS,
} from '../data/initialClinicalData';
import {
  calculateBMI,
  formatWeekLabel,
  getISOWeekKey,
  getTodayKey,
  makeSafeId,
  normalizeLabIndicator,
  normalizeLabReport,
} from '../lib/healthUtils';

interface HealthContextValue {
  user: User | null;
  authLoading: boolean;
  dataLoading: boolean;
  syncError: string | null;
  retrySync: () => void;
  needsEmailVerification: boolean;
  profile: UserProfile | null;
  labReports: LabReport[];
  hydrationLogs: HydrationLog[];
  sleepLogs: SleepLog[];
  weightLogs: WeightLog[];
  activityLogs: ActivityLog[];
  habits: HabitItem[];
  goals: HealthGoal[];
  appointments: MedicalAppointment[];
  weeklyMenus: WeeklyMenu[];
  pantry: PantryItem[];
  shoppingItems: ShoppingItem[];
  dailyTasks: DailyTaskState[];
  selectedWeekKey: string;
  setSelectedWeekKey: React.Dispatch<React.SetStateAction<string>>;
  // Auth
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  checkVerificationStatus: () => Promise<boolean>;
  logout: () => Promise<void>;
  resetAllDataToFresh: () => Promise<void>;
  deleteAccountAndAllData: () => Promise<void>;
  // Mutations
  saveProfile: (patch: Partial<UserProfile>) => Promise<void>;
  addLabReport: (report: Omit<LabReport, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateLabReport: (id: string, patch: Partial<LabReport>) => Promise<void>;
  deleteLabReport: (id: string) => Promise<void>;
  addHydrationLog: (entry: Omit<HydrationLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteHydrationLog: (id: string) => Promise<void>;
  addSleepLog: (entry: Omit<SleepLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteSleepLog: (id: string) => Promise<void>;
  addWeightLog: (entry: Omit<WeightLog, 'id' | 'userId' | 'bmi' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteWeightLog: (id: string) => Promise<void>;
  addActivityLog: (entry: Omit<ActivityLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  deleteActivityLog: (id: string) => Promise<void>;
  toggleHabitDate: (habitId: string, dateKey: string) => Promise<void>;
  saveHabit: (habit: Partial<HabitItem> & { title: string; category: string }, id?: string) => Promise<void>;
  deleteHabit: (id: string) => Promise<void>;
  toggleGoal: (goalId: string) => Promise<void>;
  saveGoal: (goal: Omit<HealthGoal, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, id?: string) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  saveAppointment: (appt: Omit<MedicalAppointment, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, id?: string) => Promise<void>;
  deleteAppointment: (id: string) => Promise<void>;
  saveWeeklyMenu: (menu: Omit<WeeklyMenu, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  savePantryItem: (item: Omit<PantryItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, id?: string) => Promise<void>;
  deletePantryItem: (id: string) => Promise<void>;
  saveShoppingItem: (item: Omit<ShoppingItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, id?: string) => Promise<void>;
  deleteShoppingItem: (id: string) => Promise<void>;
  toggleDailyTask: (dateKey: string, taskId: string) => Promise<void>;
  exportBackupJson: () => string;
  restoreBackupJson: (jsonStr: string) => Promise<void>;
}

const HealthContext = createContext<HealthContextValue | null>(null);

const CACHE_PREFIX = 'misalud360_cache_v1_';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function deepCleanValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => deepCleanValue(item));
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = deepCleanValue(v);
      }
    }
    return out;
  }
  return value;
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  return deepCleanValue(obj) as Record<string, unknown>;
}

const MAX_BATCH_OPS = 5;

async function commitChunkedSets(
  entries: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }>
): Promise<void> {
  for (let i = 0; i < entries.length; i += MAX_BATCH_OPS) {
    const chunk = entries.slice(i, i + MAX_BATCH_OPS);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      batch.set(entry.ref, entry.data);
    }
    await batch.commit();
  }
}

function formatFirestoreInitError(err: unknown): string {
  const rec = err as { step?: string; code?: string; message?: string } | null;
  const step = rec?.step ? ` [${rec.step}]` : '';
  const code = rec?.code || '';
  const msg = rec?.message || String(err || '');
  if (code === 'resource-exhausted' || msg.toLowerCase().includes('quota')) {
    return 'Se alcanzó el límite diario gratuito de Firebase Firestore. El cupo se restablece mañana.';
  }
  const detail = code || (msg ? msg.slice(0, 90) : 'error-desconocido');
  return `No se pudieron sincronizar tus datos iniciales en la nube${step} (${detail}). Puedes seguir usando la app o reintentar.`;
}

export const HealthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNonce, setSyncNonce] = useState(0);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [labReports, setLabReports] = useState<LabReport[]>([]);
  const [hydrationLogs, setHydrationLogs] = useState<HydrationLog[]>([]);
  const [sleepLogs, setSleepLogs] = useState<SleepLog[]>([]);
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [habits, setHabits] = useState<HabitItem[]>([]);
  const [goals, setGoals] = useState<HealthGoal[]>([]);
  const [appointments, setAppointments] = useState<MedicalAppointment[]>([]);
  const [weeklyMenus, setWeeklyMenus] = useState<WeeklyMenu[]>([]);
  const [pantry, setPantry] = useState<PantryItem[]>([]);
  const [shoppingItems, setShoppingItems] = useState<ShoppingItem[]>([]);
  const [dailyTasks, setDailyTasks] = useState<DailyTaskState[]>([]);
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(() => getISOWeekKey());
  const suppressCacheWriteRef = useRef(false);

  const needsEmailVerification = Boolean(user && !user.emailVerified);

  // Sync theme class on <html>
  useEffect(() => {
    const theme = profile?.theme || localStorage.getItem('misalud360_theme') || 'light';
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('misalud360_theme', theme);
  }, [profile?.theme]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      setAuthLoading(false);
      if (!fbUser) {
        setProfile(null);
        setLabReports([]);
        setHydrationLogs([]);
        setSleepLogs([]);
        setWeightLogs([]);
        setActivityLogs([]);
        setHabits([]);
        setGoals([]);
        setAppointments([]);
        setWeeklyMenus([]);
        setPantry([]);
        setShoppingItems([]);
        setDailyTasks([]);
      }
    });
    return () => unsub();
  }, []);

  const retrySync = useCallback(() => {
    setSyncError(null);
    if (auth.currentUser) {
      auth.currentUser
        .getIdToken(true)
        .catch(() => undefined)
        .finally(() => setSyncNonce((n) => n + 1));
    } else {
      setSyncNonce((n) => n + 1);
    }
  }, []);

  // Seed initial user profile & clinical dataset on first verified login (per-collection idempotent chunks <= 5 writes)
  const ensureUserInitialized = useCallback(async (fbUser: User) => {
    const userRef = doc(db, 'users', fbUser.uid);
    const uid = fbUser.uid;

    // Ensure the active JWT carries email_verified=true (reload() alone does not refresh the ID token)
    try {
      const activeUser = auth.currentUser || fbUser;
      if (typeof activeUser.getIdTokenResult === 'function') {
        const tokenResult = await activeUser.getIdTokenResult();
        if (activeUser.emailVerified && tokenResult.claims.email_verified !== true) {
          await activeUser.getIdToken(true);
        }
      }
    } catch {
      // continue even if token inspection fails
    }

    const runStep = async <T,>(step: string, fn: () => Promise<T>): Promise<T> => {
      try {
        return await fn();
      } catch (err: unknown) {
        const enriched = err && typeof err === 'object' ? (err as Record<string, unknown>) : { message: String(err) };
        throw Object.assign(new Error(String(enriched.message || err)), {
          code: enriched.code,
          step,
        });
      }
    };

    const snap = await runStep('leer-perfil', () => getDoc(userRef));
    const isNewUser = !snap.exists();

    if (isNewUser) {
      const blankProfile = createBlankUserProfile(
        uid,
        (fbUser.displayName || fbUser.email?.split('@')[0] || 'Usuario').slice(0, 120),
        (fbUser.email || '').slice(0, 200)
      );

      await runStep('crear-perfil', () =>
        setDoc(userRef, {
          ...stripUndefined(blankProfile as unknown as Record<string, unknown>),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Seed only a starter weekly menu and 5 general healthy habits (no fake clinical records)
      const weekKey = getISOWeekKey();
      await runStep('sembrar-menu', () =>
        commitChunkedSets([
          {
            ref: doc(db, 'users', uid, 'weeklyMenus', weekKey),
            data: {
              userId: uid,
              weekKey,
              label: formatWeekLabel(weekKey),
              isFavorite: true,
              days: stripUndefined(INITIAL_WEEKLY_MENU_DAYS as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          },
        ])
      );

      await runStep('sembrar-habitos', () =>
        commitChunkedSets(
          createStarterHabits(uid).map(({ id, ...rest }) => ({
            ref: doc(db, 'users', uid, 'habits', id),
            data: {
              ...stripUndefined(rest as unknown as Record<string, unknown>),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          }))
        )
      );
    }
  }, []);

  // Load offline cache & attach Firestore real-time listeners once authenticated & verified
  useEffect(() => {
    if (!user || !user.emailVerified) return;

    const uid = user.uid;
    let hydratedFromCache = false;

    // Hydrate from local offline cache immediately while Firestore syncs
    try {
      const cached = localStorage.getItem(`${CACHE_PREFIX}${uid}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.profile) {
          setProfile(parsed.profile);
          hydratedFromCache = true;
        }
        if (Array.isArray(parsed.labReports)) {
          setLabReports(parsed.labReports.map(normalizeLabReport));
        }
        if (parsed.hydrationLogs) setHydrationLogs(parsed.hydrationLogs);
        if (parsed.sleepLogs) setSleepLogs(parsed.sleepLogs);
        if (parsed.weightLogs) setWeightLogs(parsed.weightLogs);
        if (parsed.activityLogs) setActivityLogs(parsed.activityLogs);
        if (parsed.habits) setHabits(parsed.habits);
        if (parsed.goals) setGoals(parsed.goals);
        if (parsed.appointments) setAppointments(parsed.appointments);
        if (parsed.weeklyMenus) setWeeklyMenus(parsed.weeklyMenus);
        if (parsed.pantry) setPantry(parsed.pantry);
        if (parsed.shoppingItems) setShoppingItems(parsed.shoppingItems);
        if (parsed.dailyTasks) setDailyTasks(parsed.dailyTasks);
      }
    } catch {
      // ignore corrupt cache
    }

    // Ensure profile is hydrated with safe defaults so modules never render a blank white screen
    if (!hydratedFromCache) {
      setProfile(
        createBlankUserProfile(
          uid,
          (user.displayName || user.email?.split('@')[0] || 'Usuario').slice(0, 120),
          (user.email || '').slice(0, 200)
        )
      );
    }

    let cancelled = false;
    const unsubs: Array<() => void> = [];
    setDataLoading(true);
    setSyncError(null);

    const attachListeners = () => {
      if (cancelled) return;

      unsubs.push(
        onSnapshot(
          doc(db, 'users', uid),
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
              setSyncError(null);
            }
            setDataLoading(false);
          },
          (err) => {
            console.error('Firestore profile listener error:', err);
            setSyncError('No se pudo sincronizar tu perfil con la nube. Revisa tu conexión o vuelve a intentarlo.');
            setDataLoading(false);
          }
        )
      );

      const listenSub = <T extends { id: string }>(
        sub: string,
        setter: React.Dispatch<React.SetStateAction<T[]>>,
        transform?: (item: T) => T
      ) => {
        const q = query(collection(db, 'users', uid, sub), where('userId', '==', uid));
        unsubs.push(
          onSnapshot(
            q,
            (snap) => {
              const items = snap.docs.map((d) => {
                const raw = { id: d.id, ...d.data() } as T;
                return transform ? transform(raw) : raw;
              });
              setter(items);
            },
            (err) => {
              console.error(`Firestore ${sub} listener error:`, err);
            }
          )
        );
      };

      listenSub<LabReport>('labReports', setLabReports, normalizeLabReport);
      listenSub<HydrationLog>('hydrationLogs', setHydrationLogs);
      listenSub<SleepLog>('sleepLogs', setSleepLogs);
      listenSub<WeightLog>('weightLogs', setWeightLogs);
      listenSub<ActivityLog>('activityLogs', setActivityLogs);
      listenSub<HabitItem>('habits', setHabits);
      listenSub<HealthGoal>('goals', setGoals);
      listenSub<MedicalAppointment>('appointments', setAppointments);
      listenSub<WeeklyMenu>('weeklyMenus', setWeeklyMenus);
      listenSub<PantryItem>('pantry', setPantry);
      listenSub<ShoppingItem>('shoppingItems', setShoppingItems);
      listenSub<DailyTaskState>('dailyTasks', setDailyTasks);
    };

    ensureUserInitialized(user)
      .then(() => {
        if (!cancelled) {
          setSyncError(null);
        }
      })
      .catch((err) => {
        console.error('Error initializing user dataset in Firestore:', err);
        if (!cancelled) {
          setSyncError(formatFirestoreInitError(err));
        }
      })
      .finally(() => {
        attachListeners();
      });

    return () => {
      cancelled = true;
      unsubs.forEach((u) => u());
    };
  }, [user, ensureUserInitialized, syncNonce]);

  // Persist offline read cache whenever synced state updates
  useEffect(() => {
    if (!user || !profile || suppressCacheWriteRef.current) return;
    try {
      const payload = {
        profile,
        labReports,
        hydrationLogs,
        sleepLogs,
        weightLogs,
        activityLogs,
        habits,
        goals,
        appointments,
        weeklyMenus,
        pantry,
        shoppingItems,
        dailyTasks,
      };
      localStorage.setItem(`${CACHE_PREFIX}${user.uid}`, JSON.stringify(payload));
    } catch {
      // quota exceeded, ignore
    }
  }, [
    user,
    profile,
    labReports,
    hydrationLogs,
    sleepLogs,
    weightLogs,
    activityLogs,
    habits,
    goals,
    appointments,
    weeklyMenus,
    pantry,
    shoppingItems,
    dailyTasks,
  ]);

  // === AUTH ACTIONS ===
  const loginWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const loginWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (name.trim()) {
      await fbUpdateProfile(cred.user, { displayName: name.trim() });
    }
    await sendEmailVerification(cred.user);
  };

  const resetPassword = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const resendVerification = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const checkVerificationStatus = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    if (auth.currentUser.emailVerified) {
      await auth.currentUser.getIdToken(true);
    }
    setUser(auth.currentUser);
    setSyncNonce((n) => n + 1);
    return Boolean(auth.currentUser?.emailVerified);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const wipeAllUserSubcollections = async (uid: string, activeUser: User) => {
    // Refresh ID token so email_verified claim is guaranteed current for Firestore delete rules
    try {
      await activeUser.getIdToken(true);
    } catch {
      // continue with existing token
    }

    // Firestore subcollection delete rules verify hasParentUser(uid). Ensure the parent doc exists first.
    const userRef = doc(db, 'users', uid);
    const parentSnap = await getDoc(userRef);
    if (!parentSnap.exists()) {
      const tempProfile = createBlankUserProfile(
        uid,
        (activeUser.displayName || activeUser.email?.split('@')[0] || 'Usuario').slice(0, 120),
        (activeUser.email || '').slice(0, 200)
      );
      await setDoc(userRef, {
        ...stripUndefined(tempProfile as unknown as Record<string, unknown>),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const subcollections = [
      'labReports',
      'hydrationLogs',
      'sleepLogs',
      'weightLogs',
      'activityLogs',
      'habits',
      'goals',
      'appointments',
      'weeklyMenus',
      'pantry',
      'shoppingItems',
      'dailyTasks',
    ];

    for (const sub of subcollections) {
      const snap = await getDocs(query(collection(db, 'users', uid, sub), where('userId', '==', uid)));
      for (let i = 0; i < snap.docs.length; i += MAX_BATCH_OPS) {
        const chunk = snap.docs.slice(i, i + MAX_BATCH_OPS);
        try {
          const batch = writeBatch(db);
          chunk.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        } catch {
          // Fallback to per-doc delete so one malformed doc cannot block wiping the rest
          for (const d of chunk) {
            await deleteDoc(d.ref).catch((e) => console.error(`Failed deleting ${sub}/${d.id}:`, e));
          }
        }
      }
    }
  };

  const resetAllDataToFresh = async () => {
    const activeUser = auth.currentUser || user;
    if (!activeUser) return;
    const uid = activeUser.uid;
    suppressCacheWriteRef.current = true;
    try {
      await wipeAllUserSubcollections(uid, activeUser);

      const freshProfile = createBlankUserProfile(
        uid,
        (activeUser.displayName || activeUser.email?.split('@')[0] || 'Usuario').slice(0, 120),
        (activeUser.email || '').slice(0, 200)
      );
      const { userId: _uid, ...mutableFresh } = freshProfile;
      const userRef = doc(db, 'users', uid);
      try {
        await updateDoc(userRef, {
          ...stripUndefined(mutableFresh as unknown as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
      } catch (err: unknown) {
        const code = (err as { code?: string } | null)?.code;
        if (code === 'not-found') {
          await setDoc(userRef, {
            ...stripUndefined(freshProfile as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          throw err;
        }
      }

      // Restore clean starter habits & weekly menu without any fake clinical data
      const weekKey = getISOWeekKey();
      const starterHabits = createStarterHabits(uid);
      await commitChunkedSets([
        {
          ref: doc(db, 'users', uid, 'weeklyMenus', weekKey),
          data: {
            userId: uid,
            weekKey,
            label: formatWeekLabel(weekKey),
            isFavorite: true,
            days: stripUndefined(INITIAL_WEEKLY_MENU_DAYS as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        },
        ...starterHabits.map(({ id, ...rest }) => ({
          ref: doc(db, 'users', uid, 'habits', id),
          data: {
            ...stripUndefined(rest as unknown as Record<string, unknown>),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        })),
      ]);

      localStorage.removeItem(`${CACHE_PREFIX}${uid}`);
      setSyncError(null);
      setProfile(freshProfile);
      setLabReports([]);
      setHydrationLogs([]);
      setSleepLogs([]);
      setWeightLogs([]);
      setActivityLogs([]);
      setGoals([]);
      setAppointments([]);
      setPantry([]);
      setShoppingItems([]);
      setDailyTasks([]);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
    } finally {
      suppressCacheWriteRef.current = false;
    }
  };

  const deleteAccountAndAllData = async () => {
    const activeUser = auth.currentUser || user;
    if (!activeUser) return;
    const uid = activeUser.uid;
    suppressCacheWriteRef.current = true;
    try {
      await wipeAllUserSubcollections(uid, activeUser);
      await deleteDoc(doc(db, 'users', uid)).catch((err: unknown) => {
        const code = (err as { code?: string } | null)?.code;
        if (code !== 'not-found') throw err;
      });
      localStorage.removeItem(`${CACHE_PREFIX}${uid}`);

      // Clear local React state immediately so wiped records can never be re-cached
      setDataLoading(true);
      setProfile(null);
      setLabReports([]);
      setHydrationLogs([]);
      setSleepLogs([]);
      setWeightLogs([]);
      setActivityLogs([]);
      setHabits([]);
      setGoals([]);
      setAppointments([]);
      setWeeklyMenus([]);
      setPantry([]);
      setShoppingItems([]);
      setDailyTasks([]);

      try {
        await deleteUser(activeUser);
      } catch (authErr: unknown) {
        const code = (authErr as { code?: string } | null)?.code;
        if (code === 'auth/requires-recent-login') {
          const usesGoogle = activeUser.providerData.some((p) => p.providerId === 'google.com');
          if (usesGoogle) {
            try {
              await reauthenticateWithPopup(activeUser, googleProvider);
              await deleteUser(activeUser);
              return;
            } catch {
              // If popup was blocked or closed, still sign out cleanly since all Firestore data is wiped
            }
          }
          await signOut(auth);
        } else {
          await signOut(auth);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${uid}`);
    } finally {
      suppressCacheWriteRef.current = false;
      setDataLoading(false);
    }
  };

  // === MUTATIONS ===
  const saveProfile = async (patch: Partial<UserProfile>) => {
    if (!user || !profile) return;
    const nextPatch = { ...patch };
    // Auto-recalculate hydration reminders if sleepTime, wakeTime, or nightProtection changes
    if (
      patch.sleepTime !== undefined ||
      patch.wakeTime !== undefined ||
      patch.nightProtection !== undefined ||
      patch.hydrationGoalMl !== undefined
    ) {
      const wake = patch.wakeTime ?? profile.wakeTime;
      const sleep = patch.sleepTime ?? patch.nightProtection?.sleepTime ?? profile.sleepTime;
      const reduceH = patch.nightProtection?.reduceBeforeHours ?? profile.nightProtection.reduceBeforeHours;
      const goal = patch.hydrationGoalMl ?? profile.hydrationGoalMl;

      if (!patch.hydrationSchedule) {
        nextPatch.hydrationSchedule = buildHydrationScheduleForSleep(wake, sleep, reduceH, goal);
      }
      if (!patch.nightProtection) {
        const [sh, sm] = sleep.split(':').map(Number);
        const quietStartHour = (((sh || 23) - reduceH + 24) % 24);
        const sched = nextPatch.hydrationSchedule ?? profile.hydrationSchedule;
        nextPatch.nightProtection = {
          ...profile.nightProtection,
          sleepTime: sleep,
          quietStart: `${String(quietStartHour).padStart(2, '0')}:${String(sm || 0).padStart(2, '0')}`,
          quietEnd: wake,
          lastIntakeTime: sched[sched.length - 1]?.time || '19:00',
        };
      }
    }

    const path = `users/${user.uid}`;
    const userRef = doc(db, 'users', user.uid);
    try {
      await updateDoc(userRef, {
        ...stripUndefined(nextPatch as unknown as Record<string, unknown>),
        updatedAt: serverTimestamp(),
      });
    } catch (error: unknown) {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'not-found') {
        try {
          const merged = {
            ...profile,
            ...nextPatch,
            userId: user.uid,
          };
          const { createdAt: _c, updatedAt: _u, ...rest } = merged as unknown as Record<string, unknown>;
          await setDoc(userRef, {
            ...stripUndefined(rest),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        } catch (createErr) {
          handleFirestoreError(createErr, OperationType.CREATE, path);
        }
      }
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const addLabReport = async (report: Omit<LabReport, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const id = makeSafeId('lab');
    const path = `users/${user.uid}/labReports/${id}`;
    const normalizedReport = {
      ...report,
      indicators: Array.isArray(report.indicators) ? report.indicators.map(normalizeLabIndicator) : [],
    };
    try {
      await setDoc(doc(db, 'users', user.uid, 'labReports', id), {
        ...stripUndefined(normalizedReport as unknown as Record<string, unknown>),
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const updateLabReport = async (id: string, patch: Partial<LabReport>) => {
    if (!user) return;
    const path = `users/${user.uid}/labReports/${id}`;
    const { id: _i, userId: _u, createdAt: _c, ...rest } = patch;
    const normalizedRest = Array.isArray(rest.indicators)
      ? { ...rest, indicators: rest.indicators.map(normalizeLabIndicator) }
      : rest;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'labReports', id), {
        ...stripUndefined(normalizedRest as unknown as Record<string, unknown>),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const deleteLabReport = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/labReports/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'labReports', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const addHydrationLog = async (entry: Omit<HydrationLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const id = makeSafeId('hyd');
    const path = `users/${user.uid}/hydrationLogs/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'hydrationLogs', id), {
        ...stripUndefined(entry as unknown as Record<string, unknown>),
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const deleteHydrationLog = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/hydrationLogs/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'hydrationLogs', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const addSleepLog = async (entry: Omit<SleepLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const id = makeSafeId('slp');
    const path = `users/${user.uid}/sleepLogs/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'sleepLogs', id), {
        ...stripUndefined(entry as unknown as Record<string, unknown>),
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const deleteSleepLog = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/sleepLogs/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'sleepLogs', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const addWeightLog = async (entry: Omit<WeightLog, 'id' | 'userId' | 'bmi' | 'createdAt' | 'updatedAt'>) => {
    if (!user || !profile) return;
    const id = makeSafeId('wgt');
    const bmi = calculateBMI(entry.weightKg, entry.heightCm || profile.heightCm);
    const path = `users/${user.uid}/weightLogs/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'weightLogs', id), {
        ...stripUndefined(entry as unknown as Record<string, unknown>),
        heightCm: entry.heightCm || profile.heightCm,
        bmi,
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'users', user.uid), {
        currentWeightKg: entry.weightKg,
        heightCm: entry.heightCm || profile.heightCm,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const deleteWeightLog = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/weightLogs/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'weightLogs', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const addActivityLog = async (entry: Omit<ActivityLog, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const id = makeSafeId('act');
    const path = `users/${user.uid}/activityLogs/${id}`;
    try {
      await setDoc(doc(db, 'users', user.uid, 'activityLogs', id), {
        ...stripUndefined(entry as unknown as Record<string, unknown>),
        userId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  };

  const deleteActivityLog = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/activityLogs/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'activityLogs', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const toggleHabitDate = async (habitId: string, dateKey: string) => {
    if (!user) return;
    const habit = habits.find((h) => h.id === habitId);
    if (!habit) return;
    const exists = habit.completedDates.includes(dateKey);
    const nextDates = exists
      ? habit.completedDates.filter((d) => d !== dateKey)
      : [...habit.completedDates, dateKey].slice(-365);
    const path = `users/${user.uid}/habits/${habitId}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'habits', habitId), {
        completedDates: nextDates,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const saveHabit = async (habit: Partial<HabitItem> & { title: string; category: string }, id?: string) => {
    if (!user) return;
    const docId = id || makeSafeId('hab');
    const path = `users/${user.uid}/habits/${docId}`;
    try {
      if (id) {
        const { id: _i, userId: _u, createdAt: _c, ...rest } = habit;
        await updateDoc(doc(db, 'users', user.uid, 'habits', docId), {
          ...stripUndefined(rest as unknown as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'habits', docId), {
          userId: user.uid,
          title: habit.title,
          category: habit.category,
          paused: habit.paused ?? false,
          completedDates: habit.completedDates ?? [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteHabit = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/habits/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'habits', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const toggleGoal = async (goalId: string) => {
    if (!user) return;
    const g = goals.find((item) => item.id === goalId);
    if (!g) return;
    const path = `users/${user.uid}/goals/${goalId}`;
    try {
      await updateDoc(doc(db, 'users', user.uid, 'goals', goalId), {
        completed: !g.completed,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const saveGoal = async (goal: Omit<HealthGoal, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, id?: string) => {
    if (!user) return;
    const docId = id || makeSafeId('goal');
    const path = `users/${user.uid}/goals/${docId}`;
    try {
      if (id) {
        await updateDoc(doc(db, 'users', user.uid, 'goals', docId), {
          ...stripUndefined(goal as unknown as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'goals', docId), {
          ...stripUndefined(goal as unknown as Record<string, unknown>),
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteGoal = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/goals/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'goals', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const saveAppointment = async (
    appt: Omit<MedicalAppointment, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    id?: string
  ) => {
    if (!user) return;
    const docId = id || makeSafeId('appt');
    const path = `users/${user.uid}/appointments/${docId}`;
    try {
      if (id) {
        await updateDoc(doc(db, 'users', user.uid, 'appointments', docId), {
          ...stripUndefined(appt as unknown as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'appointments', docId), {
          ...stripUndefined(appt as unknown as Record<string, unknown>),
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteAppointment = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/appointments/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'appointments', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const saveWeeklyMenu = async (menu: Omit<WeeklyMenu, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    if (!user) return;
    const docId = menu.weekKey.replace(/[^a-zA-Z0-9_-]/g, '');
    const path = `users/${user.uid}/weeklyMenus/${docId}`;
    const existing = weeklyMenus.find((m) => m.id === docId || m.weekKey === menu.weekKey);
    try {
      if (existing) {
        await updateDoc(doc(db, 'users', user.uid, 'weeklyMenus', docId), {
          days: menu.days,
          label: menu.label,
          isFavorite: menu.isFavorite,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'weeklyMenus', docId), {
          ...stripUndefined(menu as unknown as Record<string, unknown>),
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const savePantryItem = async (
    item: Omit<PantryItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    id?: string
  ) => {
    if (!user) return;
    const docId = id || makeSafeId('pan');
    const path = `users/${user.uid}/pantry/${docId}`;
    try {
      if (id) {
        await updateDoc(doc(db, 'users', user.uid, 'pantry', docId), {
          ...stripUndefined(item as unknown as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'pantry', docId), {
          ...stripUndefined(item as unknown as Record<string, unknown>),
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deletePantryItem = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/pantry/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'pantry', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const saveShoppingItem = async (
    item: Omit<ShoppingItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    id?: string
  ) => {
    if (!user) return;
    const docId = id || makeSafeId('shop');
    const path = `users/${user.uid}/shoppingItems/${docId}`;
    try {
      if (id) {
        await updateDoc(doc(db, 'users', user.uid, 'shoppingItems', docId), {
          ...stripUndefined(item as unknown as Record<string, unknown>),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'shoppingItems', docId), {
          ...stripUndefined(item as unknown as Record<string, unknown>),
          userId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, id ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteShoppingItem = async (id: string) => {
    if (!user) return;
    const path = `users/${user.uid}/shoppingItems/${id}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'shoppingItems', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const toggleDailyTask = async (dateKey: string, taskId: string) => {
    if (!user) return;
    const safeKey = dateKey || getTodayKey();
    const existing = dailyTasks.find((t) => t.id === safeKey || t.dateKey === safeKey);
    const currentIds = existing?.completedIds || [];
    const nextIds = currentIds.includes(taskId)
      ? currentIds.filter((i) => i !== taskId)
      : [...currentIds, taskId];
    const path = `users/${user.uid}/dailyTasks/${safeKey}`;
    try {
      if (existing) {
        await updateDoc(doc(db, 'users', user.uid, 'dailyTasks', safeKey), {
          completedIds: nextIds,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', user.uid, 'dailyTasks', safeKey), {
          userId: user.uid,
          dateKey: safeKey,
          completedIds: nextIds,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const exportBackupJson = () => {
    return JSON.stringify(
      {
        app: 'Mi Salud 360',
        exportedAt: new Date().toISOString(),
        profile,
        labReports,
        hydrationLogs,
        sleepLogs,
        weightLogs,
        activityLogs,
        habits,
        goals,
        appointments,
        weeklyMenus,
        pantry,
        shoppingItems,
        dailyTasks,
      },
      null,
      2
    );
  };

  const restoreBackupJson = async (jsonStr: string) => {
    if (!user) return;
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object') throw new Error('Archivo de respaldo inválido.');
    const uid = user.uid;

    if (parsed.profile) {
      const { userId: _u, createdAt: _c, updatedAt: _up, ...rest } = parsed.profile;
      await saveProfile(rest);
    }

    const restoreList = async (sub: string, items: Array<Record<string, unknown>> | undefined) => {
      if (!Array.isArray(items)) return;
      for (const item of items.slice(0, 200)) {
        const docId = typeof item.id === 'string' && /^[a-zA-Z0-9_-]+$/.test(item.id) ? item.id : makeSafeId(sub.slice(0, 3));
        const { id: _i, userId: _u, createdAt: _c, updatedAt: _up, ...rest } = item;
        await setDoc(doc(db, 'users', uid, sub, docId), {
          ...stripUndefined(rest),
          userId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    };

    await restoreList('labReports', parsed.labReports);
    await restoreList('hydrationLogs', parsed.hydrationLogs);
    await restoreList('sleepLogs', parsed.sleepLogs);
    await restoreList('weightLogs', parsed.weightLogs);
    await restoreList('activityLogs', parsed.activityLogs);
    await restoreList('habits', parsed.habits);
    await restoreList('goals', parsed.goals);
    await restoreList('appointments', parsed.appointments);
    await restoreList('weeklyMenus', parsed.weeklyMenus);
    await restoreList('pantry', parsed.pantry);
    await restoreList('shoppingItems', parsed.shoppingItems);
  };

  const value = useMemo<HealthContextValue>(
    () => ({
      user,
      authLoading,
      dataLoading,
      syncError,
      retrySync,
      needsEmailVerification,
      profile,
      labReports,
      hydrationLogs,
      sleepLogs,
      weightLogs,
      activityLogs,
      habits,
      goals,
      appointments,
      weeklyMenus,
      pantry,
      shoppingItems,
      dailyTasks,
      selectedWeekKey,
      setSelectedWeekKey,
      loginWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resetPassword,
      resendVerification,
      checkVerificationStatus,
      logout,
      resetAllDataToFresh,
      deleteAccountAndAllData,
      saveProfile,
      addLabReport,
      updateLabReport,
      deleteLabReport,
      addHydrationLog,
      deleteHydrationLog,
      addSleepLog,
      deleteSleepLog,
      addWeightLog,
      deleteWeightLog,
      addActivityLog,
      deleteActivityLog,
      toggleHabitDate,
      saveHabit,
      deleteHabit,
      toggleGoal,
      saveGoal,
      deleteGoal,
      saveAppointment,
      deleteAppointment,
      saveWeeklyMenu,
      savePantryItem,
      deletePantryItem,
      saveShoppingItem,
      deleteShoppingItem,
      toggleDailyTask,
      exportBackupJson,
      restoreBackupJson,
    }),
    [
      user,
      authLoading,
      dataLoading,
      syncError,
      retrySync,
      needsEmailVerification,
      profile,
      labReports,
      hydrationLogs,
      sleepLogs,
      weightLogs,
      activityLogs,
      habits,
      goals,
      appointments,
      weeklyMenus,
      pantry,
      shoppingItems,
      dailyTasks,
      selectedWeekKey,
    ]
  );

  return <HealthContext.Provider value={value}>{children}</HealthContext.Provider>;
};

export function useHealth(): HealthContextValue {
  const ctx = useContext(HealthContext);
  if (!ctx) throw new Error('useHealth debe utilizarse dentro de HealthProvider');
  return ctx;
}
