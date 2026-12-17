import React, { useState, useEffect, useRef } from 'react';
import {
  Shield,
  ArrowRight,
  KeyRound,
  Lock,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  Smartphone,
  Mail,
  Copy,
  Check
} from 'lucide-react';
import { signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { auth, googleProvider, syncUserProfileToFirestore } from '../../firebase';
import { useApp } from '../../context/AppContext';
import { NakeicLogo } from '../common/NakeicLogo';
import { getPublicAppOrigin } from '../../data/appConfig';

interface AuthScreenProps {
  onComplete: () => void;
  onBack?: () => void;
}

type AuthMode = 'otp' | 'password' | 'recover';

interface OtpProviderStatus {
  loaded: boolean;
  smsConfigured: boolean;
  emailConfigured: boolean;
  activeSmsProvider: string | null;
  activeEmailProvider: string | null;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onComplete, onBack }) => {
  const { theme, applyAuthenticatedSession } = useApp();
  const [step, setStep] = useState<'welcome' | 'phone' | 'otp' | 'profile'>('welcome');
  const [authMode, setAuthMode] = useState<AuthMode>('otp');
  const [countryCode, setCountryCode] = useState('+52');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [channel, setChannel] = useState<'sms' | 'email'>('sms');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpCode, setOtpCode] = useState(['', '', '', '', '', '']);
  const [verifiedOtpCode, setVerifiedOtpCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('Conectado con NAKEIC');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [copiedAppLink, setCopiedAppLink] = useState(false);
  const [resendCooldown, setResendCooldown] = useState<number>(0);
  const [providerStatus, setProviderStatus] = useState<OtpProviderStatus>({
    loaded: false,
    smsConfigured: false,
    emailConfigured: false,
    activeSmsProvider: null,
    activeEmailProvider: null
  });

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/otp/providers')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!active || !data) return;
        setProviderStatus({
          loaded: true,
          smsConfigured: Boolean(data.smsConfigured),
          emailConfigured: Boolean(data.emailConfigured),
          activeSmsProvider: data.activeSmsProvider || null,
          activeEmailProvider: data.activeEmailProvider || null
        });
        if (!data.smsConfigured && data.emailConfigured) {
          setChannel('email');
        }
      })
      .catch(() => {
        if (active) {
          setProviderStatus(prev => ({ ...prev, loaded: true }));
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => {
      setResendCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  const countries = [
    { name: 'México', code: '+52', flag: '🇲🇽' },
    { name: 'España', code: '+34', flag: '🇪🇸' },
    { name: 'Estados Unidos', code: '+1', flag: '🇺🇸' },
    { name: 'Argentina', code: '+54', flag: '🇦🇷' },
    { name: 'Colombia', code: '+57', flag: '🇨🇴' },
    { name: 'Chile', code: '+56', flag: '🇨🇱' },
    { name: 'Perú', code: '+51', flag: '🇵🇪' },
    { name: 'República Dominicana', code: '+1', flag: '🇩🇴' },
    { name: 'Ecuador', code: '+593', flag: '🇪🇨' },
    { name: 'Guatemala', code: '+502', flag: '🇬🇹' }
  ];

  const fullPhone = `${countryCode} ${phoneNumber.trim()}`.trim();

  const exchangeFirebaseUserForNakeicSession = async (fbUser: FirebaseUser) => {
    const idToken = await fbUser.getIdToken(true);
    const res = await fetch('/api/auth/firebase', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user || !data.token) {
      setErrorMsg(data.error || 'No se pudo validar tu cuenta Google en NAKEIC.');
      return false;
    }

    syncUserProfileToFirestore({
      uid: fbUser.uid,
      displayName: data.user.displayName,
      username: data.user.username,
      bio: data.user.bio,
      avatarUrl: data.user.avatarUrl,
      email: data.user.email || fbUser.email || '',
      phoneNumber: data.user.phoneNumber || undefined
    }).catch(err => {
      console.warn('Firestore profile sync warning:', err);
    });

    applyAuthenticatedSession(data.user, data.token);
    onComplete();
    return true;
  };

  const isEmbeddedWebView = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /(NAKEIC-Android-Native|FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|wv\)|; wv\b)/i.test(ua);
  };

  const formatFirebaseGoogleError = (err: any): string => {
    const code = String(err?.code || '');

    if (isEmbeddedWebView()) {
      return 'Esta vista integrada (APK/app) bloquea el acceso directo con Google. Abre NAKEIC en Google Chrome o Safari, o entra abajo con Teléfono/Contraseña.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Tu navegador móvil bloqueó la ventana de Google. Permite ventanas emergentes o intenta de nuevo.';
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return 'Se cerró la ventana de Google antes de completar el acceso. Intenta de nuevo.';
    }
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return `Este dominio (${host}) no está autorizado para Google Sign-In. Ábrelo desde el enlace oficial de NAKEIC.`;
    }
    if (code === 'auth/network-request-failed') {
      return 'Sin conexión estable con Google. Verifica tus datos o Wi-Fi e intenta de nuevo.';
    }
    if (code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported') {
      return 'Este modo de navegador restringe cookies/almacenamiento. Abre NAKEIC en Chrome o Safari normal.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'El inicio de sesión con Google no está activado en Firebase para este proyecto.';
    }
    if (code === 'auth/internal-error') {
      return 'El navegador móvil interrumpió la ventana de Google. Intenta de nuevo o abre NAKEIC en Chrome/Safari.';
    }
    return err?.message || 'Error al autenticar con Google.';
  };

  useEffect(() => {
    let active = true;
    let completing = false;

    const completeIfReady = async (fbUser: FirebaseUser | null) => {
      if (!active || completing || !fbUser || !fbUser.emailVerified) return;
      completing = true;
      setIsLoading(true);
      setInfoMsg('Completando acceso con Google...');
      try {
        await exchangeFirebaseUserForNakeicSession(fbUser);
      } catch (err: any) {
        if (active) setErrorMsg(formatFirebaseGoogleError(err));
      } finally {
        if (active) setIsLoading(false);
        completing = false;
      }
    };

    getRedirectResult(auth)
      .then(async result => {
        if (!active || !result?.user) return;
        await completeIfReady(result.user);
      })
      .catch(err => {
        if (!active) return;
        if (err?.code && err.code !== 'auth/no-auth-event') {
          setErrorMsg(formatFirebaseGoogleError(err));
        }
      });

    const unsubAuth = onAuthStateChanged(auth, fbUser => {
      if (fbUser && fbUser.emailVerified && !completing) {
        const hasPendingRedirect = (() => {
          try {
            return sessionStorage.getItem('nakeic_google_pending') === '1';
          } catch {
            return false;
          }
        })();
        if (hasPendingRedirect) {
          try { sessionStorage.removeItem('nakeic_google_pending'); } catch {}
          completeIfReady(fbUser);
        }
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && auth.currentUser?.emailVerified) {
        const hasPending = (() => {
          try {
            return sessionStorage.getItem('nakeic_google_pending') === '1';
          } catch {
            return false;
          }
        })();
        if (hasPending) {
          try { sessionStorage.removeItem('nakeic_google_pending'); } catch {}
          completeIfReady(auth.currentUser);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      unsubAuth();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (isEmbeddedWebView()) {
      setErrorMsg(
        'Google bloquea el inicio de sesión dentro del visor interno de apps/APK. Copia este enlace y ábrelo en Google Chrome o Safari para entrar con Gmail.'
      );
      return;
    }

    try { sessionStorage.setItem('nakeic_google_pending', '1'); } catch {}
    setIsLoading(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      try { sessionStorage.removeItem('nakeic_google_pending'); } catch {}
      await exchangeFirebaseUserForNakeicSession(credential.user);
    } catch (e: any) {
      // Recover if Firebase actually finished authenticating auth.currentUser before popup connection closed
      if (auth.currentUser && auth.currentUser.emailVerified) {
        try {
          const recovered = await exchangeFirebaseUserForNakeicSession(auth.currentUser);
          if (recovered) return;
        } catch {
          // continue to fallback handling below
        }
      }

      const code = String(e?.code || '');
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      const shouldRedirectFallback =
        !inIframe &&
        !isEmbeddedWebView() &&
        (code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          code === 'auth/web-storage-unsupported');

      if (shouldRedirectFallback) {
        try {
          setInfoMsg('Redirigiendo a Google para completar tu acceso...');
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr: any) {
          try { sessionStorage.removeItem('nakeic_google_pending'); } catch {}
          setInfoMsg(null);
          setErrorMsg(formatFirebaseGoogleError(redirErr));
          return;
        }
      }

      try { sessionStorage.removeItem('nakeic_google_pending'); } catch {}
      setErrorMsg(formatFirebaseGoogleError(e));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!phoneNumber.trim() || phoneNumber.replace(/\D/g, '').length < 6) {
      setErrorMsg('Introduce un número telefónico válido.');
      return;
    }
    if (channel === 'email' && (!email.trim() || !email.includes('@'))) {
      setErrorMsg('Introduce un correo electrónico válido para recibir el código.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: fullPhone,
          email: email.trim() || undefined,
          channel,
          purpose: authMode === 'recover' ? 'recover' : 'auth'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.deliveredExternally !== true) {
        setErrorMsg(
          data.error ||
            'No hay pasarela SMS/Correo configurada. Usa "Continuar con Google" para entrar gratis desde cualquier país.'
        );
        return;
      }

      setResendCooldown(data.resendAfterSeconds || 60);
      setOtpCode(['', '', '', '', '', '']);
      const destLabel =
        data.deliveryChannel && String(data.deliveryChannel).includes('email')
          ? email.trim()
          : data.destinationMasked || fullPhone;
      setInfoMsg(
        `Código real enviado vía ${data.deliveryChannel} a ${destLabel}. Expira en ${Math.round(
          (data.expiresInSeconds || 300) / 60
        )} min.`
      );
      setStep('otp');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Error de conexión con el servidor NAKEIC.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasswordLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!phoneNumber.trim() || !password) {
      setErrorMsg('Ingresa tu número y contraseña.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/login/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: fullPhone, password })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Credenciales inválidas.');
        return;
      }
      applyAuthenticatedSession(data.user, data.token);
      onComplete();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Error al iniciar sesión.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtpStep = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const code = otpCode.join('').trim();
    if (code.length !== 6) {
      setErrorMsg('Ingresa los 6 dígitos del código recibido.');
      return;
    }

    setIsLoading(true);
    try {
      if (authMode === 'recover') {
        if (!newPassword || newPassword.length < 8) {
          setErrorMsg('La nueva contraseña debe tener al menos 8 caracteres.');
          setIsLoading(false);
          return;
        }
        const res = await fetch('/api/auth/password/recover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneNumber: fullPhone, otpCode: code, newPassword })
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || 'No se pudo recuperar la cuenta.');
          return;
        }
        applyAuthenticatedSession(data.user, data.token);
        onComplete();
        return;
      }

      const loginRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: fullPhone, otpCode: code })
      });
      const loginData = await loginRes.json();

      if (loginRes.ok && loginData.token && loginData.user) {
        applyAuthenticatedSession(loginData.user, loginData.token);
        onComplete();
        return;
      }

      if (loginRes.status === 404 && loginData.otpVerified) {
        setVerifiedOtpCode(code);
        setStep('profile');
        return;
      }

      setErrorMsg(loginData.error || 'Código OTP incorrecto o expirado.');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Error al verificar código.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCompleteRegistration = async () => {
    setErrorMsg(null);
    if (!displayName.trim()) {
      setErrorMsg('Ingresa tu nombre visible para continuar.');
      return;
    }
    if (password && password.length < 8) {
      setErrorMsg('Si configuras contraseña, debe tener mínimo 8 caracteres.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: fullPhone,
          email: email.trim() || undefined,
          otpCode: verifiedOtpCode || otpCode.join(''),
          displayName: displayName.trim(),
          username: username.trim() || undefined,
          bio: bio.trim() || undefined,
          password: password || undefined
        })
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'No se pudo completar el registro.');
        return;
      }
      applyAuthenticatedSession(data.user, data.token);
      onComplete();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Error en el registro.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length === 6) {
      e.preventDefault();
      setOtpCode(pasted.split(''));
      otpInputRefs.current[5]?.focus();
    }
  };

  const handleCopyBrowserUrl = () => {
    if (typeof window === 'undefined') return;
    navigator.clipboard?.writeText?.(getPublicAppOrigin()).catch(() => {});
    setCopiedAppLink(true);
    setTimeout(() => setCopiedAppLink(false), 2500);
  };

  const renderFeedback = () => (
    <>
      {errorMsg && (
        <div className="w-full p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs space-y-2 text-left">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span className="leading-relaxed">{errorMsg}</span>
          </div>
          {isEmbeddedWebView() && (
            <button
              type="button"
              onClick={handleCopyBrowserUrl}
              className="w-full min-h-[40px] px-3 py-2 rounded-lg bg-white text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copiedAppLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
              <span>{copiedAppLink ? 'Enlace copiado: pégalo en Chrome o Safari' : 'Copiar enlace para abrir en Chrome'}</span>
            </button>
          )}
        </div>
      )}
      {infoMsg && (
        <div className="w-full p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-start gap-2 text-left">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{infoMsg}</span>
        </div>
      )}
    </>
  );

  const GoogleButton = () => (
    <button
      type="button"
      onClick={handleGoogleSignIn}
      disabled={isLoading}
      className="w-full py-3.5 px-4 rounded-2xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs shadow-xl transition-transform hover:scale-[1.01] active:scale-95 cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50"
    >
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{isLoading ? 'Verificando con Google...' : 'Continuar con Google'}</span>
    </button>
  );

  return (
    <div className="flex-1 h-full flex flex-col justify-between p-6 text-slate-100 overflow-y-auto">
      {/* 1. Welcome Screen */}
      {step === 'welcome' && (
        <div className="flex-1 min-h-full flex flex-col justify-between items-center text-center py-2">
          {onBack && (
            <div className="w-full flex justify-start">
              <button
                type="button"
                onClick={onBack}
                className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Inicio</span>
              </button>
            </div>
          )}
          <div className="my-auto flex flex-col items-center gap-4">
            <NakeicLogo size="xl" variant="full" />

            <div className="space-y-1.5 mt-2">
              <h1 className="text-xl font-extrabold tracking-tight text-white" style={{ textWrap: 'balance' }}>
                NAKEIC
              </h1>
              <p className="text-xs font-semibold text-cyan-400 tracking-wide">
                Conecta sin límites
              </p>
            </div>

            <p className="text-sm text-slate-300 max-w-xs leading-relaxed font-normal">
              Mensajería cifrada E2EE, llamadas WebRTC y transmisiones en vivo abiertas para todo el mundo.
            </p>

            <div className="flex items-center gap-2 text-xs text-slate-400 font-medium">
              <span>Acceso global con Google</span>
              <span aria-hidden="true">·</span>
              <span>Sincronización Cloud</span>
            </div>

            {renderFeedback()}
          </div>

          <div className="w-full space-y-2.5 pt-4 shrink-0">
            <GoogleButton />
            <button
              onClick={() => {
                setErrorMsg(null);
                setStep('phone');
              }}
              className="w-full min-h-[48px] py-3.5 rounded-2xl font-bold text-xs text-white border border-white/15 bg-white/5 hover:bg-white/10 transition-transform active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
            >
              <span>Entrar con Teléfono / Contraseña</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* 2. Phone / Password / Recover Selector */}
      {step === 'phone' && (
        <div className="flex-1 min-h-full flex flex-col justify-between">
          <div className="space-y-3.5">
            <button
              onClick={() => {
                setErrorMsg(null);
                setStep('welcome');
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Volver
            </button>

            <GoogleButton />

            <div className="flex items-center gap-2 py-0.5">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-bold">o accede con teléfono</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white/5 border border-white/10">
              {[
                { id: 'otp', label: 'Código OTP' },
                { id: 'password', label: 'Contraseña' },
                { id: 'recover', label: 'Recuperar' }
              ].map(m => (
                <button
                  key={m.id}
                  onClick={() => {
                    setAuthMode(m.id as AuthMode);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className={`py-2 rounded-xl text-[11px] font-bold cursor-pointer transition-all ${
                    authMode === m.id ? 'bg-cyan-500 text-white shadow' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Real Delivery Provider Status when user selects SMS/OTP */}
            {authMode !== 'password' && providerStatus.loaded && (
              providerStatus.smsConfigured ? (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 shrink-0" />
                  <span>Envío SMS real activo ({providerStatus.activeSmsProvider}).</span>
                </div>
              ) : providerStatus.emailConfigured ? (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] flex items-center gap-2">
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>Envío gratuito de códigos por correo activo ({providerStatus.activeEmailProvider}).</span>
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/25 text-cyan-200 text-[11px] leading-relaxed flex items-start gap-2">
                  <Shield className="w-4 h-4 shrink-0 mt-0.5 text-cyan-400" />
                  <span>
                    Usa <strong>Continuar con Google</strong> arriba para entrar al instante desde cualquier país sin necesidad de configurar pasarela SMS.
                  </span>
                </div>
              )
            )}

            {renderFeedback()}

            {authMode !== 'password' && providerStatus.emailConfigured && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setChannel('sms')}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    channel === 'sms' ? 'bg-white/15 text-white' : 'text-slate-400'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" /> SMS Real
                </button>
                <button
                  type="button"
                  onClick={() => setChannel('email')}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    channel === 'email' ? 'bg-white/15 text-white' : 'text-slate-400'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" /> Correo Real
                </button>
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase">País / Región</label>
              <select
                value={countryCode}
                onChange={e => setCountryCode(e.target.value)}
                className="w-full px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-white outline-none cursor-pointer"
              >
                {countries.map(c => (
                  <option key={`${c.name}_${c.code}`} value={c.code} className="bg-slate-900 text-white">
                    {c.flag} {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase">Número Telefónico</label>
              <div className="flex items-center gap-2">
                <span className="px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs font-mono font-bold text-cyan-400">
                  {countryCode}
                </span>
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={e => setPhoneNumber(e.target.value)}
                  placeholder="55 1234 5678"
                  className="flex-1 px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs font-mono text-white outline-none"
                />
              </div>
            </div>

            {authMode !== 'password' && (channel === 'email' || providerStatus.emailConfigured) && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                  <Mail className="w-3 h-3" /> Correo electrónico {channel === 'email' ? '(obligatorio)' : '(opcional respaldo)'}
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="tu@correo.com"
                  className="w-full px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-white outline-none"
                />
              </div>
            )}

            {authMode === 'password' && (
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Contraseña
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-white outline-none"
                />
              </div>
            )}
          </div>

          <button
            onClick={authMode === 'password' ? handlePasswordLogin : handleSendOtp}
            disabled={isLoading}
            className="w-full py-3.5 rounded-2xl font-bold text-xs text-white shadow-xl transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer mt-5 disabled:opacity-50"
            style={{ backgroundColor: theme.primaryColor }}
          >
            {isLoading
              ? 'Procesando...'
              : authMode === 'password'
              ? 'Iniciar Sesión'
              : channel === 'email'
              ? 'Enviar Código por Correo'
              : 'Enviar Código SMS Real'}
          </button>
        </div>
      )}

      {/* 3. OTP Code Verification (+ New Password if recovering) */}
      {step === 'otp' && (
        <div className="flex-1 min-h-full flex flex-col justify-between">
          <div className="space-y-4">
            <button
              onClick={() => setStep('phone')}
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Cambiar número
            </button>

            <h2 className="text-lg font-bold">Verificar Número</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Ingresa el código de 6 dígitos enviado a{' '}
              <strong className="text-cyan-400">{fullPhone}</strong>.
            </p>

            {renderFeedback()}

            <div className="flex justify-between gap-1.5 pt-2">
              {otpCode.map((digit, idx) => (
                <input
                  key={idx}
                  ref={el => {
                    otpInputRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onPaste={handleOtpPaste}
                  onChange={e => {
                    const val = e.target.value.replace(/\D/g, '').slice(-1);
                    const next = [...otpCode];
                    next[idx] = val;
                    setOtpCode(next);
                    if (val && idx < 5) {
                      otpInputRefs.current[idx + 1]?.focus();
                    }
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Backspace' && !otpCode[idx] && idx > 0) {
                      otpInputRefs.current[idx - 1]?.focus();
                    }
                  }}
                  className="w-11 h-12 rounded-xl bg-white/5 border border-white/20 text-center font-mono text-lg font-bold text-cyan-400 outline-none focus:border-cyan-400"
                />
              ))}
            </div>

            {authMode === 'recover' && (
              <div className="space-y-1.5 pt-2">
                <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                  <KeyRound className="w-3 h-3" /> Nueva Contraseña (mínimo 8 caracteres)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Nueva contraseña segura"
                  className="w-full px-3 py-2.5 rounded-2xl bg-white/5 border border-white/10 text-xs text-white outline-none"
                />
              </div>
            )}

            <div className="text-center pt-2">
              <button
                onClick={handleSendOtp}
                disabled={resendCooldown > 0 || isLoading}
                className="text-[11px] font-semibold text-cyan-400 disabled:text-slate-500 cursor-pointer inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                {resendCooldown > 0 ? `Reenviar código en ${resendCooldown}s` : 'Reenviar código SMS'}
              </button>
            </div>
          </div>

          <button
            onClick={handleVerifyOtpStep}
            disabled={isLoading}
            className="w-full py-3.5 rounded-2xl font-bold text-xs text-white shadow-xl transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer mt-6 disabled:opacity-50"
            style={{ backgroundColor: theme.primaryColor }}
          >
            {isLoading
              ? 'Verificando...'
              : authMode === 'recover'
              ? 'Restablecer Contraseña'
              : 'Verificar Código'}
          </button>
        </div>
      )}

      {/* 4. Profile Creation for New Accounts */}
      {step === 'profile' && (
        <div className="flex-1 min-h-full flex flex-col justify-between">
          <div className="space-y-3.5">
            <h2 className="text-lg font-bold">Completa tu Perfil NAKEIC</h2>
            <p className="text-xs text-slate-400">
              Número verificado: <strong className="text-emerald-400">{fullPhone}</strong>
            </p>

            {renderFeedback()}

            <div className="space-y-3 pt-1">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Nombre Completo</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                  placeholder="Tu nombre visible"
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Nombre de Usuario (@)</label>
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="ej. usuario_nakeic"
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs outline-none font-mono"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">Estado / Bio</label>
                <input
                  type="text"
                  value={bio}
                  onChange={e => setBio(e.target.value)}
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs outline-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase">
                  Contraseña de respaldo (opcional, mín. 8 caracteres)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Para iniciar sesión sin esperar SMS"
                  className="w-full mt-1 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs outline-none"
                />
              </div>
            </div>
          </div>

          <button
            onClick={handleCompleteRegistration}
            disabled={isLoading}
            className="w-full py-3.5 rounded-2xl font-bold text-xs text-white shadow-xl transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer mt-6 disabled:opacity-50"
            style={{ backgroundColor: theme.primaryColor }}
          >
            {isLoading ? 'Creando cuenta...' : 'Crear Cuenta y Entrar'}
          </button>
        </div>
      )}
    </div>
  );
};
