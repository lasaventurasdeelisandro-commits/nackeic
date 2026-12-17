import React, { useState, useEffect, useCallback } from 'react';
import {
  Download,
  CheckCircle2,
  Copy,
  ExternalLink,
  X,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Share2,
  MessageCircle,
  Info,
  HardDrive,
  UploadCloud,
  Trash2,
  RefreshCw,
  Loader2,
  FileArchive
} from 'lucide-react';
import { User } from 'firebase/auth';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import {
  connectGoogleDrive,
  deleteDriveApkFile,
  DriveUploadedFile,
  getCachedDriveAccessToken,
  getCachedDriveUser,
  initDriveAuth,
  listUploadedNakeicApks,
  uploadApkToGoogleDrive
} from '../../services/googleDrive';

export type DownloadModalTab = 'qr' | 'install' | 'direct_apk' | 'drive' | 'builder';

interface DownloadApkModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: DownloadModalTab;
}

export const DownloadApkModal: React.FC<DownloadApkModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'qr'
}) => {
  const { isInstallable, install } = usePWAInstall();
  const [activeTab, setActiveTab] = useState<DownloadModalTab>(initialTab);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedApkUrl, setCopiedApkUrl] = useState(false);
  const [copiedDriveFileId, setCopiedDriveFileId] = useState<string | null>(null);

  // Google Drive client-side OAuth state (token kept strictly in memory)
  const [driveToken, setDriveToken] = useState<string | null>(() => getCachedDriveAccessToken());
  const [driveUser, setDriveUser] = useState<User | null>(() => getCachedDriveUser());
  const [driveFiles, setDriveFiles] = useState<DriveUploadedFile[]>([]);
  const [driveLoadingFiles, setDriveLoadingFiles] = useState(false);
  const [driveStage, setDriveStage] = useState<'idle' | 'connecting' | 'fetching' | 'uploading' | 'deleting'>('idle');
  const [driveError, setDriveError] = useState<string | null>(null);
  const [lastUploadedFile, setLastUploadedFile] = useState<DriveUploadedFile | null>(null);
  const [pendingDeleteFile, setPendingDeleteFile] = useState<DriveUploadedFile | null>(null);

  // The official public HTTPS URL for mobile access
  const publicAppUrl = 'https://ais-pre-t4xogzbojhck4edijlzegi-151378173853.us-east1.run.app';
  const apkDownloadUrl = `${publicAppUrl}/NAKEIC.apk`;

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setDriveToken(getCachedDriveAccessToken());
      setDriveUser(getCachedDriveUser());
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveToken(token);
      },
      () => {
        setDriveToken(getCachedDriveAccessToken());
        setDriveUser(getCachedDriveUser());
        if (!getCachedDriveAccessToken()) {
          setDriveFiles([]);
        }
      }
    );
    return () => unsub();
  }, []);

  const refreshDriveFiles = useCallback(async (tokenToUse: string) => {
    setDriveLoadingFiles(true);
    try {
      const files = await listUploadedNakeicApks(tokenToUse);
      setDriveFiles(files);
    } catch (err: any) {
      const msg = err?.message || 'Error al consultar Google Drive.';
      setDriveError(msg);
      if (!getCachedDriveAccessToken()) {
        setDriveToken(null);
      }
    } finally {
      setDriveLoadingFiles(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen && activeTab === 'drive' && driveToken) {
      refreshDriveFiles(driveToken);
    }
  }, [isOpen, activeTab, driveToken, refreshDriveFiles]);

  if (!isOpen) return null;

  const isEmbeddedWebView = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /(NAKEIC-Android-Native|FBAN|FBAV|Instagram|WhatsApp|Line|MicroMessenger|wv\)|; wv\b)/i.test(ua);
  };

  const handleCopyUrl = () => {
    navigator.clipboard?.writeText(publicAppUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  const handleCopyApkUrl = () => {
    navigator.clipboard?.writeText(apkDownloadUrl).catch(() => {});
    setCopiedApkUrl(true);
    setTimeout(() => setCopiedApkUrl(false), 2500);
  };

  const handleCopyDriveLink = (file: DriveUploadedFile) => {
    const link = file.webViewLink || file.webContentLink;
    if (!link) return;
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedDriveFileId(file.id);
    setTimeout(() => setCopiedDriveFileId(null), 2500);
  };

  const handleConnectDrive = async (): Promise<string | null> => {
    setDriveError(null);
    if (isEmbeddedWebView()) {
      setDriveError(
        'Google bloquea el acceso a Google Drive desde visores internos. Copia el enlace de NAKEIC y ábrelo en Google Chrome o Safari.'
      );
      return null;
    }

    setDriveStage('connecting');
    try {
      const { user, accessToken } = await connectGoogleDrive();
      setDriveUser(user);
      setDriveToken(accessToken);
      await refreshDriveFiles(accessToken);
      return accessToken;
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setDriveError('Se cerró la ventana de Google antes de conceder permiso a Google Drive.');
      } else if (code === 'auth/popup-blocked') {
        setDriveError('El navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta de nuevo.');
      } else {
        setDriveError(err?.message || 'No se pudo conectar con Google Drive.');
      }
      return null;
    } finally {
      setDriveStage('idle');
    }
  };

  const handleUploadApkToDrive = async () => {
    setDriveError(null);
    setLastUploadedFile(null);

    let token = driveToken || getCachedDriveAccessToken();
    if (!token) {
      token = await handleConnectDrive();
      if (!token) return;
    }

    try {
      const uploaded = await uploadApkToGoogleDrive(token, {
        apkUrl: '/download/NAKEIC.apk',
        fileName: 'NAKEIC-v2.5.0.apk',
        onProgressStage: stage => setDriveStage(stage)
      });
      setLastUploadedFile(uploaded);
      await refreshDriveFiles(token);
    } catch (err: any) {
      setDriveError(err?.message || 'Error al subir NAKEIC.apk a Google Drive.');
      if (!getCachedDriveAccessToken()) {
        setDriveToken(null);
      }
    } finally {
      setDriveStage('idle');
    }
  };

  const handleConfirmDeleteDriveFile = async () => {
    if (!pendingDeleteFile || !driveToken) return;
    setDriveError(null);
    setDriveStage('deleting');
    try {
      await deleteDriveApkFile(driveToken, pendingDeleteFile.id);
      if (lastUploadedFile?.id === pendingDeleteFile.id) {
        setLastUploadedFile(null);
      }
      setPendingDeleteFile(null);
      await refreshDriveFiles(driveToken);
    } catch (err: any) {
      setDriveError(err?.message || 'No se pudo eliminar el archivo de Google Drive.');
      if (!getCachedDriveAccessToken()) {
        setDriveToken(null);
      }
    } finally {
      setDriveStage('idle');
    }
  };

  const formatBytes = (rawSize?: string) => {
    const n = Number(rawSize);
    if (!n || Number.isNaN(n)) return '113 KB';
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  };

  const shareText = `¡Únete a NAKEIC! Mensajería y llamadas seguras. Ábrelo o instálalo en Chrome o Safari aquí: ${publicAppUrl}`;
  const whatsappShareUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
  const telegramShareUrl = `https://t.me/share/url?url=${encodeURIComponent(publicAppUrl)}&text=${encodeURIComponent('Instala NAKEIC en tu teléfono Android o iPhone')}`;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: 'NAKEIC - Conecta Sin Límites',
        text: 'Únete a NAKEIC en tu teléfono (compatible con Gmail, llamadas y en vivo)',
        url: publicAppUrl
      });
    } catch {
      handleCopyUrl();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg rounded-3xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col text-slate-100 max-h-[94vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-gradient-to-r from-emerald-950/40 via-cyan-950/30 to-slate-900">
          <div className="flex items-center gap-3">
            <div className="relative w-11 h-11 rounded-2xl overflow-hidden ring-2 ring-emerald-400/50 shadow-xl shrink-0 bg-slate-950">
              <img
                src="/nakeic_logo.jpg"
                alt="Logo NAKEIC"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <h3 className="font-bold text-base sm:text-lg text-white flex items-center gap-2">
                Compartir e Instalar NAKEIC
                <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  Android
                </span>
              </h3>
              <p className="text-xs text-slate-400">Envía el enlace, descarga el APK o súbelo a tu Google Drive</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-4 pt-3 gap-1 overflow-x-auto">
          <button
            onClick={() => setActiveTab('qr')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'qr'
                ? 'border-emerald-400 text-emerald-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Share2 className="w-4 h-4" />
            Compartir / QR
          </button>
          <button
            onClick={() => setActiveTab('drive')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'drive'
                ? 'border-blue-400 text-blue-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            Subir a Drive
          </button>
          <button
            onClick={() => setActiveTab('install')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'install'
                ? 'border-cyan-400 text-cyan-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            Instalar WebAPK
          </button>
          <button
            onClick={() => setActiveTab('direct_apk')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'direct_apk'
                ? 'border-amber-400 text-amber-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Download className="w-4 h-4" />
            Descargar .APK
          </button>
          <button
            onClick={() => setActiveTab('builder')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
              activeTab === 'builder'
                ? 'border-cyan-400 text-cyan-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Compilar APK
          </button>
        </div>

        {/* Content body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* TAB 1: SHARE / QR CODE */}
          {activeTab === 'qr' && (
            <div className="flex flex-col items-center text-center space-y-3.5">
              {/* Static High-Contrast QR Code */}
              <div className="p-3 bg-white rounded-2xl shadow-2xl ring-4 ring-emerald-500/30 flex items-center justify-center">
                <img
                  src="/qr-nakeic.svg"
                  alt="Código QR de NAKEIC para Teléfonos Android"
                  className="w-44 h-44 sm:w-52 sm:h-52 object-contain"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = '/qr-nakeic.png';
                  }}
                />
              </div>

              <div className="space-y-1 max-w-sm">
                <h4 className="font-bold text-slate-100 text-sm sm:text-base">
                  Muestra este QR a tus compañeros
                </h4>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Pueden escanearlo con la <strong>Cámara</strong> o <strong>Google Lens</strong> de su móvil Android para entrar e instalar la app de inmediato.
                </p>
              </div>

              {/* Quick Share buttons */}
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="sm:col-span-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold flex items-center justify-center gap-2 text-xs transition-colors cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Compartir enlace directo desde este teléfono</span>
                  </button>
                )}

                {/* Send via WhatsApp */}
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 text-xs transition-colors cursor-pointer shadow-md shadow-emerald-600/20"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Compartir por WhatsApp</span>
                </a>

                {/* Send via Telegram */}
                <a
                  href={telegramShareUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] py-2.5 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold flex items-center justify-center gap-2 text-xs transition-colors cursor-pointer shadow-md shadow-sky-600/20"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartir por Telegram</span>
                </a>

                <button
                  type="button"
                  onClick={() => setActiveTab('drive')}
                  className="sm:col-span-2 min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-blue-500/35 text-blue-300 font-bold flex items-center justify-center gap-2 text-xs transition-colors cursor-pointer"
                >
                  <HardDrive className="w-4 h-4 text-blue-400" />
                  <span>Subir NAKEIC.apk a mi Google Drive</span>
                </button>
              </div>

              {/* Copy URL */}
              <div className="w-full flex items-center gap-2">
                <div className="flex-1 p-2 rounded-xl bg-slate-950 border border-slate-800 text-[11px] font-mono text-cyan-300 truncate text-left">
                  {publicAppUrl}
                </div>
                <button
                  onClick={handleCopyUrl}
                  className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-medium flex items-center gap-1.5 text-xs transition-colors cursor-pointer shrink-0"
                >
                  {copiedUrl ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300 font-semibold">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Copiar Enlace</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: GOOGLE DRIVE APK UPLOAD */}
          {activeTab === 'drive' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-slate-800/80 border border-blue-500/30 space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
                    <HardDrive className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h4 className="font-bold text-sm text-white">Guardar NAKEIC.apk en tu Google Drive</h4>
                    <p className="text-xs text-slate-300 leading-relaxed mt-0.5">
                      Sube el paquete <span className="font-mono text-cyan-300">NAKEIC-v2.5.0.apk</span> directamente a tu unidad de Google Drive para descargarlo o compartirlo desde cualquier dispositivo.
                    </p>
                  </div>
                </div>

                {driveError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span className="leading-relaxed">{driveError}</span>
                  </div>
                )}

                {!driveToken ? (
                  <div className="pt-1 space-y-2.5">
                    <button
                      type="button"
                      onClick={handleConnectDrive}
                      disabled={driveStage !== 'idle'}
                      className="gsi-material-button w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-[#1f1f1f] border border-[#747775] font-medium text-sm shadow-md transition-colors cursor-pointer flex items-center justify-center gap-3 disabled:opacity-60"
                    >
                      <div className="gsi-material-button-icon w-5 h-5 shrink-0">
                        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-full h-full block">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                          <path fill="none" d="M0 0h48v48H0z" />
                        </svg>
                      </div>
                      <span className="gsi-material-button-contents font-semibold">
                        {driveStage === 'connecting' ? 'Conectando Google Drive...' : 'Sign in with Google'}
                      </span>
                    </button>
                    <p className="text-[11px] text-slate-400 text-center">
                      Conecta tu cuenta Google para autorizar la subida de <span className="text-slate-200 font-medium">NAKEIC-v2.5.0.apk</span> a tu Drive.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-950/80 border border-slate-700/70">
                      <div className="min-w-0">
                        <p className="text-[11px] text-emerald-400 font-semibold">Google Drive conectado</p>
                        <p className="text-xs text-slate-200 truncate">
                          {driveUser?.email || 'Cuenta Google autorizada'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleConnectDrive}
                        disabled={driveStage !== 'idle'}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        Cambiar cuenta
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleUploadApkToDrive}
                      disabled={driveStage !== 'idle'}
                      className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-blue-500 hover:bg-blue-400 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {driveStage === 'fetching' || driveStage === 'uploading' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>
                            {driveStage === 'fetching'
                              ? 'Preparando archivo NAKEIC.apk...'
                              : 'Subiendo NAKEIC-v2.5.0.apk a Google Drive...'}
                          </span>
                        </>
                      ) : (
                        <>
                          <UploadCloud className="w-4 h-4" />
                          <span>Subir NAKEIC-v2.5.0.apk a mi Google Drive</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {/* Latest upload success feedback */}
              {lastUploadedFile && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-emerald-300">
                        ¡APK subido exitosamente a tu Google Drive!
                      </p>
                      <p className="text-[11px] text-slate-300 truncate mt-0.5">
                        {lastUploadedFile.name} · {formatBytes(lastUploadedFile.size)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {lastUploadedFile.webViewLink && (
                      <a
                        href={lastUploadedFile.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Abrir en Google Drive</span>
                      </a>
                    )}
                    {lastUploadedFile.webViewLink && (
                      <button
                        type="button"
                        onClick={() => handleCopyDriveLink(lastUploadedFile)}
                        className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedDriveFileId === lastUploadedFile.id ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-cyan-400" />
                        )}
                        <span>{copiedDriveFileId === lastUploadedFile.id ? 'Copiado' : 'Copiar link'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Explicit confirmation modal/banner before deleting from Drive */}
              {pendingDeleteFile && (
                <div className="p-3.5 rounded-2xl bg-rose-950/50 border border-rose-500/40 space-y-2.5">
                  <div className="flex items-start gap-2 text-rose-200 text-xs">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-white">
                        ¿Eliminar "{pendingDeleteFile.name}" de tu Google Drive?
                      </p>
                      <p className="text-[11px] text-rose-200/80 mt-0.5">
                        Esta acción eliminará el archivo de tu unidad de Google Drive.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingDeleteFile(null)}
                      disabled={driveStage === 'deleting'}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDeleteDriveFile}
                      disabled={driveStage === 'deleting'}
                      className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {driveStage === 'deleting' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                      <span>Confirmar eliminación</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Uploaded APK files in Drive */}
              {driveToken && (
                <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">Archivos NAKEIC en tu Google Drive</span>
                    <button
                      type="button"
                      onClick={() => refreshDriveFiles(driveToken)}
                      disabled={driveLoadingFiles}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${driveLoadingFiles ? 'animate-spin' : ''}`} />
                      <span>Actualizar</span>
                    </button>
                  </div>

                  {driveLoadingFiles && driveFiles.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
                      <span>Consultando tu Google Drive...</span>
                    </div>
                  ) : driveFiles.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Aún no has subido archivos de NAKEIC desde esta aplicación. Pulsa el botón azul arriba para guardar el APK en tu Drive.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {driveFiles.map(file => (
                        <div
                          key={file.id}
                          className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-lg bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                              <FileArchive className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">{file.name}</p>
                              <p className="text-[10px] text-slate-400 tabular-nums">
                                {formatBytes(file.size)}
                                {file.modifiedTime
                                  ? ` · ${new Date(file.modifiedTime).toLocaleDateString()}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                title="Abrir en Google Drive"
                                className="min-w-[36px] min-h-[36px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-semibold flex items-center gap-1"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Abrir</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setPendingDeleteFile(file)}
                              title="Eliminar de Google Drive"
                              aria-label={`Eliminar ${file.name}`}
                              className="min-w-[36px] min-h-[36px] rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 flex items-center justify-center cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: HOW NATIVE WEBAPK WORKS */}
          {activeTab === 'install' && (
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-slate-800 to-slate-900 border border-emerald-500/30 space-y-2.5">
                <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>La forma más fácil y recomendada para tus compañeros</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  No necesitan configurar permisos raros ni habilitar fuentes desconocidas. Con <strong>WebAPK oficial de Android</strong>, Google Play genera e instala la app automáticamente con icono nativo y pantalla completa.
                </p>
              </div>

              {/* 3 Step Guide */}
              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold shrink-0 text-xs">
                    1
                  </div>
                  <div>
                    <strong className="text-white block">Pásales el enlace</strong>
                    <span className="text-slate-400">
                      Diles que lo abran en <strong>Google Chrome</strong> en su teléfono Android: <code className="text-cyan-300">{publicAppUrl}</code>
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-bold shrink-0 text-xs">
                    2
                  </div>
                  <div>
                    <strong className="text-white block">Tocar "Instalar aplicación"</strong>
                    <span className="text-slate-400">
                      En el menú de Chrome (los 3 puntos ⋮ arriba a la derecha), tocar <strong>"Instalar aplicación"</strong> o en el botón que sale abajo en la pantalla.
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold shrink-0 text-xs">
                    3
                  </div>
                  <div>
                    <strong className="text-emerald-300 block">¡Listo! La app aparece en su móvil</strong>
                    <span className="text-slate-400">
                      Tienen el icono de NAKEIC en el menú de aplicaciones de Android, con videollamadas WebRTC, cámara, mensajes en tiempo real y notificaciones.
                    </span>
                  </div>
                </div>
              </div>

              {/* If on Android browser right now */}
              {isInstallable && (
                <button
                  onClick={install}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 transition-all cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>PULSA AQUÍ PARA INSTALAR AHORA EN ESTE NAVEGADOR</span>
                </button>
              )}
            </div>
          )}

          {/* TAB 4: DIRECT APK FILE DOWNLOAD */}
          {activeTab === 'direct_apk' && (
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-slate-800/90 border border-slate-700 space-y-3">
                <div className="flex items-center gap-2.5 text-white font-bold text-sm">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="block text-white">Instalador WebView (.APK)</span>
                    <span className="text-[11px] text-amber-400 font-semibold">No compatible con inicio de sesión de Gmail</span>
                  </div>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Google bloquea las cuentas de Gmail dentro del visor interno de archivos .APK externos. Si quieres entrar con Google/Gmail y recibir actualizaciones automáticas sin reinstalar, usa la pestaña <strong>Instalar WebAPK</strong> desde Google Chrome.
                </p>

                <div className="pt-1 flex flex-col sm:flex-row gap-2">
                  <a
                    href="/download/NAKEIC.apk"
                    download="NAKEIC-v2.5.0.apk"
                    className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-xl shadow-emerald-500/30 transition-all active:scale-95 cursor-pointer"
                  >
                    <Download className="w-4 h-4 stroke-[2.5]" />
                    <span className="uppercase tracking-wider">Descargar NAKEIC.apk</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setActiveTab('drive')}
                    className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Subir a Drive</span>
                  </button>

                  <button
                    onClick={handleCopyApkUrl}
                    className="py-2.5 px-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedApkUrl ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>¡Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Copiar link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Step by step install guide */}
              <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-slate-800 space-y-2.5">
                <span className="text-xs font-bold text-slate-300 block">¿Cómo se instala en tu teléfono?</span>
                <div className="space-y-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center shrink-0 text-[11px]">1</span>
                    <p className="text-slate-300">Toca el botón <strong>"Descargar NAKEIC.apk"</strong> arriba o súbelo a tu Google Drive.</p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-400 font-bold flex items-center justify-center shrink-0 text-[11px]">2</span>
                    <p className="text-slate-300">Cuando termine de bajar, toca la notificación de descarga o abre el archivo en tu carpeta <strong>Descargas</strong>.</p>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center shrink-0 text-[11px]">3</span>
                    <p className="text-slate-300">El instalador de Android te mostrará el <strong>icono oficial de NAKEIC</strong>. Toca <strong>"Instalar"</strong> y ¡listo! Ya estará en tu pantalla de inicio.</p>
                  </div>
                </div>
              </div>

              {/* Warning and instructions for installing direct APKs in Android */}
              <div className="p-3.5 rounded-2xl bg-amber-950/40 border border-amber-500/40 space-y-2">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Aviso para tus compañeros al instalar el archivo .APK:</span>
                </div>
                <ul className="text-xs text-slate-300 space-y-1 list-disc list-inside pl-1">
                  <li>
                    En Android deben tener habilitada la opción <strong>"Instalar aplicaciones desconocidas"</strong> o <strong>"Permitir orígenes desconocidos"</strong> para su navegador o gestor de archivos.
                  </li>
                  <li>
                    Si el teléfono de algún compañero muestra <em>"Error al analizar el paquete"</em>, es debido a la versión de Android o firma: en ese caso indícales usar la <strong>Pestaña "Instalar WebAPK"</strong>, la cual funciona al 100% en todos los Android sin restricciones.
                  </li>
                </ul>
              </div>
            </div>
          )}

          {/* TAB 5: COMPILATION & PWABUILDER */}
          {activeTab === 'builder' && (
            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-cyan-950/40 border border-cyan-700/50 space-y-2">
                <div className="flex items-center gap-2 text-cyan-300 font-bold text-sm">
                  <Sparkles className="w-4 h-4" />
                  <span>Compilar APK Nativo con Android Studio o PWABuilder</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Si deseas generar un APK nativo 100% firmado con Keystore para distribución o entrega académica:
                </p>
              </div>

              <div className="space-y-2 text-xs">
                {/* Method 1: Android Studio */}
                <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 space-y-1.5">
                  <span className="font-bold text-emerald-400 block">Opción A: Desde Android Studio (Código Nativo Jetpack Compose)</span>
                  <p className="text-slate-300">
                    1. Abre el proyecto en tu PC y entra a la carpeta <code className="text-cyan-300">android/</code>.<br/>
                    2. En Android Studio ve a: <strong>Build &gt; Build Bundle(s) / APK(s) &gt; Build APK(s)</strong>.<br/>
                    3. Generará <code className="text-cyan-300">app-debug.apk</code> en <code className="text-cyan-300">android/app/build/outputs/apk/debug/</code> listo para pasar a tus compañeros.
                  </p>
                </div>

                {/* Method 2: PWABuilder */}
                <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-bold text-white block">Opción B: Generador en la Nube PWABuilder</span>
                    <span className="text-[11px] text-slate-400">Genera APK firmado con certificado Android listo para instalar</span>
                  </div>
                  <a
                    href={`https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(publicAppUrl)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-md shadow-cyan-500/20 cursor-pointer shrink-0"
                  >
                    <span>Abrir Builder</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Info className="w-3.5 h-3.5 text-cyan-400" />
            <span>NAKEIC Móvil · Android 15 Ready</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
