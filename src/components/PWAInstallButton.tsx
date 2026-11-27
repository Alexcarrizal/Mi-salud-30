import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2.5 text-sm min-h-[44px] w-full'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar app</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2.5 text-sm min-h-[44px] w-full'
        }`}
      >
        <Smartphone className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
        <span>{isIOS ? 'Instalar en iPhone' : 'Instalar en tu dispositivo'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Instalar Mi Salud 360
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">iPhone / iPad (Safari)</p>
                <p>1. Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.</p>
                <p>2. Selecciona <strong>Agregar a inicio</strong> y confirma.</p>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100">Android (Chrome / Edge)</p>
                <p>1. Abre el menú de tres puntos arriba a la derecha.</p>
                <p>2. Elige <strong>Instalar aplicación</strong> o <strong>Agregar a pantalla principal</strong>.</p>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="font-semibold text-slate-900 dark:text-slate-100">Windows / Computadora</p>
                <p>Haz clic en el icono de instalación al final de la barra de direcciones en Chrome o Edge.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 text-white px-4 py-2.5 text-xs font-medium shadow-lg">
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Sin conexión — Mostrando tus datos guardados. Se sincronizará al volver el internet.</span>
    </div>
  );
};
