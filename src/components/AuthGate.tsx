import React, { useState } from 'react';
import { CheckCircle2, Droplets, HeartPulse, Lock, Mail, ShieldCheck, X } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { PWAInstallButton } from './PWAInstallButton';

export const AuthGate: React.FC = () => {
  const {
    user,
    needsEmailVerification,
    loginWithGoogle,
    loginWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerification,
    checkVerificationStatus,
    logout,
  } = useHealth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showPrivacy, setShowPrivacy] = useState(false);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    const combined = `${code} ${msg}`;
    if (combined.includes('auth/unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'tu dominio';
      return `El dominio "${host}" aún no está autorizado en Firebase. Agrégalo en Firebase Console > Authentication > Settings > Authorized domains.`;
    }
    if (combined.includes('auth/popup-blocked')) {
      return 'Tu navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.';
    }
    if (combined.includes('auth/operation-not-allowed')) {
      return 'Este método de acceso aún no está habilitado en tu consola de Firebase (Authentication > Sign-in method).';
    }
    if (combined.includes('auth/invalid-credential') || combined.includes('auth/wrong-password') || combined.includes('auth/user-not-found')) {
      return 'Correo o contraseña incorrectos. Verifica tus datos o usa "Recuperar contraseña".';
    }
    if (combined.includes('auth/email-already-in-use')) {
      return 'Este correo ya tiene una cuenta registrada. Inicia sesión o recupera tu contraseña.';
    }
    if (combined.includes('auth/weak-password')) {
      return 'Usa una contraseña de al menos 6 caracteres.';
    }
    if (combined.includes('auth/popup-closed-by-user') || combined.includes('auth/cancelled-popup-request')) {
      return 'Se cerró la ventana de Google antes de completar el inicio de sesión.';
    }
    return `No se pudo completar el inicio de sesión (${code || 'verifica tu conexión e inténtalo nuevamente'}).`;
  };

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await loginWithGoogle();
    } catch (e) {
      setError(mapAuthError(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
      } else if (mode === 'register') {
        await registerWithEmail(name, email, password);
        setInfo('Cuenta creada. Te enviamos un correo de verificación para proteger tus datos clínicos.');
      } else {
        await resetPassword(email);
        setInfo('Te enviamos un enlace para restablecer tu contraseña a tu correo electrónico.');
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  if (user && needsEmailVerification) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex items-center gap-3 text-emerald-600 dark:text-emerald-400">
            <Mail className="w-7 h-7" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">Verifica tu correo</h1>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Para proteger tu expediente personal de salud, confirmamos tu correo <strong>{user.email}</strong> antes de guardar tus registros en la nube. Revisa tu bandeja de entrada o carpeta de correo no deseado.
          </p>
          {info && <p className="text-sm text-emerald-700 dark:text-emerald-300">{info}</p>}
          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                const ok = await checkVerificationStatus();
                if (!ok) setError('Tu correo aún aparece pendiente de verificación. Abre el enlace que enviamos y vuelve a intentar.');
                setBusy(false);
              }}
              className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-sm transition-colors"
            >
              Ya verifiqué mi correo
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await resendVerification();
                setInfo('Correo de verificación reenviado.');
                setBusy(false);
              }}
              className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium text-sm transition-colors"
            >
              Reenviar correo de verificación
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full min-h-[40px] text-xs font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              Cerrar sesión y usar otra cuenta
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4 md:p-8">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left editorial welcome panel */}
        <div className="lg:col-span-6 rounded-3xl bg-emerald-950 text-white p-8 md:p-10 flex flex-col justify-between space-y-8">
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500 flex items-center justify-center text-white">
                <HeartPulse className="w-6 h-6" />
              </div>
              <span className="text-xl font-display font-bold tracking-tight">Mi Salud 360</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-display font-bold leading-tight">
              Tu asistente personal de alimentación, hidratación y seguimiento clínico.
            </h1>
            <p className="text-emerald-100/90 text-base leading-relaxed">
              Organiza tus análisis clínicos, genera menús sencillos para cocinar en casa, recibe recordatorios de hidratación con protección nocturna y prepara tus consultas médicas en un solo lugar.
            </p>
          </div>

          <div className="space-y-3 text-sm text-emerald-100/90">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <span>Expediente clínico privado sincronizado entre celular y computadora.</span>
            </div>
            <div className="flex items-start gap-3">
              <Droplets className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
              <span>Control de hidratación con alarmas reales y descanso nocturno.</span>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <span>Tus datos de salud son privados y solo se comparten con IA cuando tú lo autorizas.</span>
            </div>
          </div>

          <div className="pt-4 border-t border-emerald-800/70 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-200/80">
            <span>Herramienta de organización y bienestar; no sustituye valoración médica.</span>
            <button
              type="button"
              onClick={() => setShowPrivacy(true)}
              className="underline hover:text-white transition-colors"
            >
              Política de privacidad
            </button>
          </div>
        </div>

        {/* Right authentication card */}
        <div className="lg:col-span-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-7 md:p-10 flex flex-col justify-between space-y-6">
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
                  {mode === 'login' ? 'Iniciar sesión' : mode === 'register' ? 'Crear cuenta personal' : 'Recuperar acceso'}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                  Accede a tu expediente sincronizado en la nube
                </p>
              </div>
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleGoogle}
              className="w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="currentColor" d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.71 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.78 4.14 14.68 3.2 12.17 3.2 7.21 3.2 3.2 7.22 3.2 12.18s4.01 8.98 8.97 8.98c5.18 0 8.61-3.64 8.61-8.77 0-.59-.07-1.04-.15-1.29z"/>
              </svg>
              <span>{busy ? 'Abriendo Google...' : 'Continuar con Google'}</span>
            </button>

            {error && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">
                {error}
              </div>
            )}

            <div className="relative flex items-center">
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              <span className="px-3 text-xs text-slate-400">o con correo electrónico</span>
              <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Tu nombre
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Alejandro"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="correo@ejemplo.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Contraseña
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  {info}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100 font-semibold text-sm transition-colors disabled:opacity-60"
              >
                {busy
                  ? 'Procesando...'
                  : mode === 'login'
                  ? 'Entrar con correo'
                  : mode === 'register'
                  ? 'Crear cuenta'
                  : 'Enviar enlace de recuperación'}
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
            {mode === 'login' ? (
              <>
                <button type="button" onClick={() => { setMode('register'); setError(''); setInfo(''); }} className="hover:text-emerald-600 font-medium">
                  ¿No tienes cuenta? Regístrate
                </button>
                <button type="button" onClick={() => { setMode('reset'); setError(''); setInfo(''); }} className="hover:text-emerald-600 font-medium">
                  Olvidé mi contraseña
                </button>
              </>
            ) : (
              <button type="button" onClick={() => { setMode('login'); setError(''); setInfo(''); }} className="hover:text-emerald-600 font-medium">
                Volver a iniciar sesión
              </button>
            )}
          </div>
        </div>
      </div>

      {showPrivacy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                <Lock className="w-5 h-5" />
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">Privacidad y seguridad de tus datos</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacy(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              <p>• Tu expediente personal se guarda en tu cuenta privada de Cloud Firestore protegida por reglas de seguridad por usuario: nadie más puede leer ni modificar tus registros.</p>
              <p>• Las consultas al asistente inteligente se procesan mediante un servidor seguro y solo incluyen tus análisis clínicos cuando activas explícitamente tu consentimiento.</p>
              <p>• Las notificaciones de pantalla bloqueada ocultan detalles médicos sensibles por defecto.</p>
              <p>• Puedes exportar un respaldo completo o eliminar tu cuenta y todos tus registros en cualquier momento desde Configuración.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowPrivacy(false)}
              className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
