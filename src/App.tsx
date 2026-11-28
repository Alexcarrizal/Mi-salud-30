import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Apple,
  BarChart3,
  Bot,
  CalendarDays,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Droplets,
  FileHeart,
  Grid,
  HeartPulse,
  Home,
  Loader2,
  Moon,
  Scale,
  Settings,
  ShoppingCart,
  Stethoscope,
  Sun,
  Target,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HealthProvider, useHealth } from './context/HealthContext';
import { AuthGate } from './components/AuthGate';
import { OnboardingModal } from './components/OnboardingModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { HydrationReminderManager } from './components/HydrationReminderManager';
import { ModuleId } from './types/health';
import { getCurrentHHMM, getTodayKey } from './lib/healthUtils';
import { savePendingSnooze } from './lib/hydrationNotifications';
import { authedFetch } from './lib/apiClient';

import { DashboardModule } from './modules/DashboardModule';
import { ClinicalLabsModule } from './modules/ClinicalLabsModule';
import { FoodGuideModule } from './modules/FoodGuideModule';
import { WeeklyMenuModule } from './modules/WeeklyMenuModule';
import { RecipesModule } from './modules/RecipesModule';
import { ShoppingModule } from './modules/ShoppingModule';
import { HydrationModule } from './modules/HydrationModule';
import { WeightModule } from './modules/WeightModule';
import { ActivityModule } from './modules/ActivityModule';
import { GoalsHabitsModule } from './modules/GoalsHabitsModule';
import { MedicalFollowUpModule } from './modules/MedicalFollowUpModule';
import { AssistantModule } from './modules/AssistantModule';
import { ReportsModule } from './modules/ReportsModule';
import { SettingsModule } from './modules/SettingsModule';

interface NavItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Inicio', shortLabel: 'Inicio', icon: Home },
  { id: 'analisis', label: 'Mis análisis clínicos', shortLabel: 'Análisis', icon: FileHeart },
  { id: 'alimentos', label: 'Guía de alimentos', shortLabel: 'Alimentos', icon: Apple },
  { id: 'menu', label: 'Menú semanal', shortLabel: 'Menú', icon: CalendarDays },
  { id: 'recetario', label: 'Recetario y preparación', shortLabel: 'Recetario', icon: ChefHat },
  { id: 'compras', label: 'Compras y despensa', shortLabel: 'Compras', icon: ShoppingCart },
  { id: 'hidratacion', label: 'Control de hidratación', shortLabel: 'Agua', icon: Droplets },
  { id: 'peso', label: 'Peso y medidas', shortLabel: 'Peso', icon: Scale },
  { id: 'actividad', label: 'Actividad física', shortLabel: 'Actividad', icon: Activity },
  { id: 'metas', label: 'Metas y hábitos', shortLabel: 'Metas', icon: Target },
  { id: 'medico', label: 'Seguimiento médico', shortLabel: 'Médico', icon: Stethoscope },
  { id: 'asistente', label: 'Asistente inteligente', shortLabel: 'Asistente', icon: Bot },
  { id: 'reportes', label: 'Historial y reportes', shortLabel: 'Reportes', icon: BarChart3 },
  { id: 'configuracion', label: 'Configuración', shortLabel: 'Ajustes', icon: Settings },
];

const VALID_MODULES = new Set<ModuleId>(NAV_ITEMS.map((n) => n.id));

const AppShell: React.FC = () => {
  const {
    user,
    authLoading,
    dataLoading,
    syncError,
    retrySync,
    needsEmailVerification,
    profile,
    saveProfile,
    addHydrationLog,
  } = useHealth();

  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const autoOpenedForUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user || needsEmailVerification || dataLoading || !profile) return;
    if (!profile.onboardingCompleted && autoOpenedForUidRef.current !== user.uid) {
      autoOpenedForUidRef.current = user.uid;
      setOnboardingOpen(true);
    }
  }, [user, needsEmailVerification, dataLoading, profile]);

  // Cross-module recipe deep link
  const [pendingRecipeId, setPendingRecipeId] = useState<string | null>(null);
  const [pendingAutoCook, setPendingAutoCook] = useState(false);
  const [pendingDetailTab, setPendingDetailTab] = useState<'receta' | 'video'>('receta');

  const handleOpenRecipe = useCallback(
    (recipeId: string, startCooking = false, initialTab: 'receta' | 'video' = 'receta') => {
      setPendingRecipeId(recipeId);
      setPendingAutoCook(startCooking);
      setPendingDetailTab(initialTab);
      setActiveModule('recetario');
    },
    [],
  );

  const handleClearInitialRecipe = useCallback(() => {
    setPendingRecipeId(null);
    setPendingAutoCook(false);
    setPendingDetailTab('receta');
  }, []);

  // Handle URL query params & Service Worker push notification actions
  useEffect(() => {
    if (!user || needsEmailVerification || !profile) return;

    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab') as ModuleId | null;
    if (tab && VALID_MODULES.has(tab)) {
      setActiveModule(tab);
    }

    const quickAdd = parseInt(params.get('quickAdd') || '', 10);
    if (Number.isFinite(quickAdd) && quickAdd > 0 && quickAdd <= 1000) {
      void addHydrationLog({
        dateKey: getTodayKey(profile.timezone),
        time: getCurrentHHMM(profile.timezone),
        amountMl: quickAdd,
        drinkType: 'Agua natural',
        hydrationFactor: 1.0,
        effectiveMl: quickAdd,
      });
      window.history.replaceState({}, '', window.location.pathname);
    }

    const snooze = parseInt(params.get('snooze') || '', 10);
    if (Number.isFinite(snooze) && snooze > 0 && snooze <= 60) {
      savePendingSnooze(user.uid, snooze, 250);
      void authedFetch('/api/push/snooze', {
        method: 'POST',
        body: JSON.stringify({ minutes: snooze, amountMl: 250 }),
      });
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [user, needsEmailVerification, profile, addHydrationLog]);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !profile || !user) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== 'NOTIFICATION_ACTION') return;
      if (data.action === 'drank') {
        const ml = Number(data.amountMl) || 250;
        void addHydrationLog({
          dateKey: getTodayKey(profile.timezone),
          time: getCurrentHHMM(profile.timezone),
          amountMl: ml,
          drinkType: 'Agua natural',
          hydrationFactor: 1.0,
          effectiveMl: ml,
        });
        setActiveModule('hidratacion');
      } else if (data.action === 'snooze10' || data.action === 'snooze30') {
        const mins = data.action === 'snooze30' ? 30 : 10;
        savePendingSnooze(user.uid, mins, Number(data.amountMl) || 250);
        void authedFetch('/api/push/snooze', {
          method: 'POST',
          body: JSON.stringify({ minutes: mins, amountMl: Number(data.amountMl) || 250 }),
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [user, profile, addHydrationLog]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
          <p className="text-sm text-slate-600 dark:text-slate-400">Cargando Mi Salud 360...</p>
        </div>
      </div>
    );
  }

  if (!user || needsEmailVerification) {
    return <AuthGate />;
  }

  if (dataLoading && !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3 text-center px-4">
          <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Preparando tu perfil personal y análisis clínicos...
          </p>
        </div>
      </div>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) || NAV_ITEMS[0];
  const isDark = profile?.theme === 'dark';

  const navigateTo = (id: ModuleId) => {
    setActiveModule(id);
    setMobileDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return (
          <DashboardModule
            onNavigate={navigateTo}
            onOpenRecipe={handleOpenRecipe}
            onOpenOnboarding={() => setOnboardingOpen(true)}
          />
        );
      case 'analisis':
        return <ClinicalLabsModule />;
      case 'alimentos':
        return <FoodGuideModule />;
      case 'menu':
        return <WeeklyMenuModule onOpenRecipe={handleOpenRecipe} />;
      case 'recetario':
        return (
          <RecipesModule
            initialRecipeId={pendingRecipeId}
            autoStartCooking={pendingAutoCook}
            initialDetailTab={pendingDetailTab}
            onClearInitialRecipe={handleClearInitialRecipe}
          />
        );
      case 'compras':
        return <ShoppingModule />;
      case 'hidratacion':
        return <HydrationModule />;
      case 'peso':
        return <WeightModule />;
      case 'actividad':
        return <ActivityModule />;
      case 'metas':
        return <GoalsHabitsModule />;
      case 'medico':
        return <MedicalFollowUpModule />;
      case 'asistente':
        return <AssistantModule />;
      case 'reportes':
        return <ReportsModule onNavigate={navigateTo} />;
      case 'configuracion':
        return <SettingsModule onOpenOnboarding={() => setOnboardingOpen(true)} />;
      default:
        return (
          <DashboardModule
            onNavigate={navigateTo}
            onOpenRecipe={handleOpenRecipe}
            onOpenOnboarding={() => setOnboardingOpen(true)}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen transition-all duration-200 no-print ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        {/* Brand */}
        <div className="h-16 px-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <HeartPulse className="w-5 h-5" />
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight truncate">
                  Mi Salud 360
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Asistente personal
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expandir menú lateral' : 'Contraer menú lateral'}
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0"
          >
            {sidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full min-h-[40px] px-3 rounded-xl flex items-center gap-3 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-600 dark:text-emerald-400' : ''}`} />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        {!sidebarCollapsed && (
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Herramienta personal de bienestar. No sustituye valoración médica profesional.
            </p>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <HeartPulse className="w-4 h-4" />
            </div>
            <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
              {activeNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => saveProfile({ theme: isDark ? 'light' : 'dark' })}
              aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
            >
              {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
            <button
              type="button"
              onClick={() => navigateTo('asistente')}
              className="hidden md:inline-flex min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold items-center gap-1.5 whitespace-nowrap"
            >
              <Bot className="w-4 h-4" />
              Asistente
            </button>
          </div>
        </header>

        <OfflineIndicator />
        <HydrationReminderManager />

        {syncError && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-900 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200 no-print">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={retrySync}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              Reintentar
            </button>
          </div>
        )}

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 lg:pb-10">
          {renderModule()}
        </main>
      </div>

      {/* Mobile Bottom Navigation (<= 64px height, 5 tabs) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 px-1 no-print">
        {(
          [
            { id: 'dashboard', label: 'Inicio', icon: Home },
            { id: 'menu', label: 'Menú', icon: CalendarDays },
            { id: 'hidratacion', label: 'Agua', icon: Droplets },
            { id: 'analisis', label: 'Análisis', icon: FileHeart },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeModule === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTo(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            mobileDrawerOpen
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Grid className="w-5 h-5" />
          <span>Más</span>
        </button>
      </nav>

      {/* Mobile "Más" Drawer with all 14 modules */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end">
          <div className="w-full max-h-[84vh] rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Todos los módulos</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">Mi Salud 360</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border flex items-center gap-2.5 text-left text-xs font-medium ${
                      active
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <PWAInstallButton />
            </div>
          </div>
        </div>
      )}

      {/* Optional Guided Onboarding Modal */}
      <OnboardingModal open={onboardingOpen} onClose={() => setOnboardingOpen(false)} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <HealthProvider>
        <AppShell />
      </HealthProvider>
    </ErrorBoundary>
  );
}
