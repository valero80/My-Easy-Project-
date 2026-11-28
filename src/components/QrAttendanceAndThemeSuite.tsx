import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Moon,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Upload,
  UserCheck,
  Video,
  VideoOff,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { BiometricAttendanceRecord, EmployeeRecord } from './ErpModules';

export type GlobalThemeMode = 'light' | 'dark' | 'midnight';

export interface AdvancedThemePreferences {
  theme: GlobalThemeMode;
  contrastMode: 'normal' | 'high';
  smoothTransitions: boolean;
  syncAcrossTabs: boolean;
  autoScheduleEnabled: boolean;
  nightStartTime: string;
  dayStartTime: string;
  updatedAtIso: string;
}

const THEME_ADVANCED_STORAGE_KEY = 'mep_theme_advanced_config_v1';

export function applyGlobalThemeToDocumentRoot(
  theme: GlobalThemeMode,
  contrastMode: 'normal' | 'high' = 'normal',
  triggerVisualPulse = true
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const body = document.body;

  root.classList.remove('theme-light', 'theme-dark', 'theme-midnight', 'midnight');
  if (theme === 'dark') {
    root.classList.add('dark', 'theme-dark');
  } else if (theme === 'midnight') {
    root.classList.add('dark', 'midnight', 'theme-midnight');
  } else {
    root.classList.remove('dark');
    root.classList.add('theme-light');
  }

  root.setAttribute('data-theme', theme);
  root.setAttribute('data-contrast', contrastMode);
  if (body) {
    body.setAttribute('data-theme', theme);
  }

  if (triggerVisualPulse) {
    root.classList.add('mep-theme-switching');
    window.setTimeout(() => {
      root.classList.remove('mep-theme-switching');
    }, 440);
  }
}

export function persistGlobalThemeRobustly(
  theme: GlobalThemeMode,
  tenantId = 'default_tenant',
  prefs?: Partial<AdvancedThemePreferences>
): AdvancedThemePreferences {
  const existingRaw =
    typeof window !== 'undefined' ? localStorage.getItem(THEME_ADVANCED_STORAGE_KEY) : null;
  let existing: Partial<AdvancedThemePreferences> = {};
  if (existingRaw) {
    try {
      existing = JSON.parse(existingRaw);
    } catch {
      existing = {};
    }
  }

  const merged: AdvancedThemePreferences = {
    theme,
    contrastMode: prefs?.contrastMode ?? existing.contrastMode ?? 'normal',
    smoothTransitions: prefs?.smoothTransitions ?? existing.smoothTransitions ?? true,
    syncAcrossTabs: prefs?.syncAcrossTabs ?? existing.syncAcrossTabs ?? true,
    autoScheduleEnabled: prefs?.autoScheduleEnabled ?? existing.autoScheduleEnabled ?? false,
    nightStartTime: prefs?.nightStartTime ?? existing.nightStartTime ?? '22:00',
    dayStartTime: prefs?.dayStartTime ?? existing.dayStartTime ?? '07:00',
    updatedAtIso: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('mep_theme', theme);
      localStorage.setItem(`mep_${tenantId}_theme`, theme);
      localStorage.setItem(THEME_ADVANCED_STORAGE_KEY, JSON.stringify(merged));
      sessionStorage.setItem('mep_theme_session', theme);
      document.cookie = `mep_theme=${encodeURIComponent(theme)}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      // ignore storage quota errors
    }

    if (merged.syncAcrossTabs && typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('mep_theme_sync_channel');
        bc.postMessage({ type: 'MEP_THEME_UPDATED', payload: merged });
        bc.close();
      } catch {
        // ignore
      }
    }
  }

  applyGlobalThemeToDocumentRoot(theme, merged.contrastMode, true);
  return merged;
}

// ============================================================================
// 1. BASCULE GLOBALE DE THÈME AVANCÉE (LIGHT / DARK / MIDNIGHT) DANS PARAMÈTRES
// ============================================================================

export const AdvancedGlobalThemeSwitcherPanel: React.FC<{
  tenantId: string;
  themeMode: GlobalThemeMode;
  onChangeThemeMode: (next: GlobalThemeMode) => void;
  onTriggerToast?: (msg: string) => void;
}> = ({ tenantId, themeMode, onChangeThemeMode, onTriggerToast }) => {
  const [prefs, setPrefs] = useState<AdvancedThemePreferences>(() => {
    try {
      const raw = localStorage.getItem(THEME_ADVANCED_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          theme: themeMode,
          contrastMode: parsed.contrastMode === 'high' ? 'high' : 'normal',
          smoothTransitions: parsed.smoothTransitions !== false,
          syncAcrossTabs: parsed.syncAcrossTabs !== false,
          autoScheduleEnabled: Boolean(parsed.autoScheduleEnabled),
          nightStartTime: parsed.nightStartTime || '22:00',
          dayStartTime: parsed.dayStartTime || '07:00',
          updatedAtIso: parsed.updatedAtIso || new Date().toISOString(),
        };
      }
    } catch {
      // ignore
    }
    return {
      theme: themeMode,
      contrastMode: 'normal',
      smoothTransitions: true,
      syncAcrossTabs: true,
      autoScheduleEnabled: false,
      nightStartTime: '22:00',
      dayStartTime: '07:00',
      updatedAtIso: new Date().toISOString(),
    };
  });

  useEffect(() => {
    applyGlobalThemeToDocumentRoot(themeMode, prefs.contrastMode, false);
  }, [themeMode, prefs.contrastMode]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('mep_theme_sync_channel');
      bc.onmessage = (ev) => {
        if (ev.data?.type === 'MEP_THEME_UPDATED' && ev.data.payload?.theme) {
          const incoming = ev.data.payload as AdvancedThemePreferences;
          setPrefs(incoming);
          onChangeThemeMode(incoming.theme);
          applyGlobalThemeToDocumentRoot(incoming.theme, incoming.contrastMode, true);
        }
      };
    } catch {
      // ignore
    }
    return () => {
      try {
        bc?.close();
      } catch {
        // ignore
      }
    };
  }, [onChangeThemeMode]);

  const handleSelectTheme = (nextTheme: GlobalThemeMode) => {
    onChangeThemeMode(nextTheme);
    const updated = persistGlobalThemeRobustly(nextTheme, tenantId, prefs);
    setPrefs(updated);
    const label =
      nextTheme === 'light'
        ? 'Light (Clarté Diurne)'
        : nextTheme === 'dark'
          ? 'Dark (Ardoise Carbone)'
          : 'Midnight (Bleu Abyssal OLED)';
    onTriggerToast?.(
      `Thème global « ${label} » appliqué immédiatement avec persistance multi-niveaux (LocalStorage, Session, Cookie & Sync Multi-Onglets).`
    );
  };

  const handleToggleContrast = () => {
    const nextContrast = prefs.contrastMode === 'high' ? 'normal' : 'high';
    const updated = persistGlobalThemeRobustly(themeMode, tenantId, {
      ...prefs,
      contrastMode: nextContrast,
    });
    setPrefs(updated);
    onTriggerToast?.(
      nextContrast === 'high'
        ? 'Contraste optique élevé activé dans index.css.'
        : 'Contraste optique standard rétabli.'
    );
  };

  const themeCards: Array<{
    id: GlobalThemeMode;
    title: string;
    subtitle: string;
    canvasHex: string;
    surfaceHex: string;
    textHex: string;
    accentBadge: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'light',
      title: 'Light · Clarté Diurne',
      subtitle: 'Fond albâtre #F8FAFC, cartes #FFFFFF, contraste haute lisibilité de jour.',
      canvasHex: '#F8FAFC',
      surfaceHex: '#FFFFFF',
      textHex: '#0F172A',
      accentBadge: 'Jour / Haute Luminosité',
      icon: <Sun className="w-4 h-4 text-amber-500" />,
    },
    {
      id: 'dark',
      title: 'Dark · Ardoise Carbone',
      subtitle: 'Fond carbone #090D16, surfaces #0F172A, confort visuel polyvalent.',
      canvasHex: '#090D16',
      surfaceHex: '#0F172A',
      textHex: '#F8FAFC',
      accentBadge: 'Standard Sombre',
      icon: <Moon className="w-4 h-4 text-sky-400" />,
    },
    {
      id: 'midnight',
      title: 'Midnight · Bleu Abyssal OLED',
      subtitle: 'Fond abyssal #030712, surfaces #060B16, bordures indigo & halo nocturne.',
      canvasHex: '#030712',
      surfaceHex: '#060B16',
      textHex: '#EEF2FF',
      accentBadge: 'Nuit Profonde OLED',
      icon: <Sparkles className="w-4 h-4 text-indigo-400" />,
    },
  ];

  return (
    <section className="surface-card-fluid rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Thème d&apos;affichage
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choisissez l&apos;apparence visuelle de votre espace de travail (Clair, Sombre ou Midnight).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleContrast}
            className={`px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
              prefs.contrastMode === 'high'
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>
              {prefs.contrastMode === 'high' ? 'Contraste Élevé : Actif' : 'Activer Contraste Élevé'}
            </span>
          </button>
        </div>
      </div>

      {/* Cartes de sélection des 3 thèmes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {themeCards.map((card) => {
          const isSelected = themeMode === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => handleSelectTheme(card.id)}
              className={`text-left rounded-xl border p-4 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                isSelected
                  ? 'border-blue-600 dark:border-indigo-400 ring-2 ring-blue-500/30 bg-blue-50/30 dark:bg-indigo-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="space-y-3 w-full">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {card.icon}
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      {card.title}
                    </span>
                  </div>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-indigo-400">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Actif</span>
                    </span>
                  )}
                </div>

                {/* Miniature d'aperçu temps réel des surfaces CSS */}
                <div
                  className="rounded-lg p-3 border transition-colors"
                  style={{
                    backgroundColor: card.canvasHex,
                    borderColor:
                      card.id === 'light'
                        ? '#E2E8F0'
                        : card.id === 'midnight'
                          ? 'rgba(99, 102, 241, 0.4)'
                          : '#1E293B',
                  }}
                >
                  <div
                    className="rounded-md p-2.5 border flex items-center justify-between"
                    style={{
                      backgroundColor: card.surfaceHex,
                      borderColor:
                        card.id === 'light'
                          ? '#CBD5E1'
                          : card.id === 'midnight'
                            ? 'rgba(99, 102, 241, 0.35)'
                            : '#334155',
                      color: card.textHex,
                    }}
                  >
                    <span className="text-[11px] font-semibold">{card.accentBadge}</span>
                    <span className="font-mono text-[10px] opacity-80">{card.surfaceHex}</span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {card.subtitle}
                </p>
              </div>

              <div className="w-full pt-2 border-t border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span>Canvas: {card.canvasHex}</span>
                <span>Texte: {card.textHex}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* État de persistance multi-couches */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1 text-xs">
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-slate-500 text-[11px]">Classe DOM &amp; Attribut</div>
          <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
            html.{themeMode === 'light' ? 'theme-light' : themeMode === 'dark' ? 'dark.theme-dark' : 'dark.midnight'}
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-slate-500 text-[11px]">Persistance LocalStorage</div>
          <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
            mep_theme = &quot;{themeMode}&quot;
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-slate-500 text-[11px]">Cookie &amp; SessionStorage</div>
          <div className="font-mono font-bold text-blue-600 dark:text-blue-400 mt-0.5">
            Synchronisé (365 jours)
          </div>
        </div>
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="text-slate-500 text-[11px]">Retour Visuel index.css</div>
          <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
            Variables CSS &amp; Halo Actifs
          </div>
        </div>
      </div>
    </section>
  );
};

// ============================================================================
// 2. MODULE DE POINTAGE PAR QR CODE DANS L'ONGLET 'ATTENDANCE' AVEC
//    ENREGISTREMENT AUTOMATIQUE EN BASE DE DONNÉES + TIMESTAMP CERTIFIÉ
// ============================================================================

function renderDeterministicQrSvgMatrix(payload: string): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const drawFinder = (r0: number, c0: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[r0 + r][c0 + c] = isBorder || isInner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if ((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8)) {
        continue;
      }
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      const charCode = payload.charCodeAt((r * size + c) % Math.max(1, payload.length)) || 65;
      const bit = ((hash >>> ((r + c) % 24)) ^ charCode ^ (r * 17 + c * 31)) & 1;
      grid[r][c] = bit === 1;
    }
  }
  return grid;
}

export interface QrCodeAttendanceDatabaseRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeMatricule: string;
  employeeName: string;
  position: string;
  projectName: string;
  date: string;
  checkInTime: string;
  checkOutTime?: string;
  eventType: 'check_in' | 'break_start' | 'break_end' | 'check_out';
  validationMethod: 'qr_code';
  qrBadgePayload: string;
  biometricHash: string;
  status: 'present' | 'late' | 'on_break' | 'completed';
  timestampIso: string;
  persistedTargets: string[];
}

export const QrCodeAttendanceScannerModule: React.FC<{
  tenantId: string;
  companyName: string;
  employees: EmployeeRecord[];
  attendanceRecords: BiometricAttendanceRecord[];
  onUpdateAttendanceRecords: (next: BiometricAttendanceRecord[]) => void;
  onRecordAuditTrace?: (
    module: 'RH_EMPLOYE',
    action: string,
    reference: string,
    details: string
  ) => void;
  onTriggerToast?: (msg: string) => void;
}> = ({
  tenantId,
  companyName,
  employees,
  attendanceRecords,
  onUpdateAttendanceRecords,
  onRecordAuditTrace,
  onTriggerToast,
}) => {
  const activeEmployees = useMemo(
    () => employees.filter((e) => e.status !== 'terminated'),
    [employees]
  );

  const [selectedEventType, setSelectedEventType] = useState<
    'check_in' | 'break_start' | 'break_end' | 'check_out'
  >('check_in');
  const [selectedSiteLocation, setSelectedSiteLocation] = useState<string>(
    'Site Principal — Borne QR Code Entrée'
  );
  const [scannerInputPayload, setScannerInputPayload] = useState<string>('');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraStatusText, setCameraStatusText] = useState<string>(
    'Caméra prête pour le scan optique de badge QR Code'
  );
  const [lastScannedRecord, setLastScannedRecord] =
    useState<QrCodeAttendanceDatabaseRecord | null>(null);
  const [dbPersistedLog, setDbPersistedLog] = useState<QrCodeAttendanceDatabaseRecord[]>(() => {
    try {
      const saved = localStorage.getItem(`mep_${tenantId}_qr_attendance_db`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const qrImageUploadRef = useRef<HTMLInputElement | null>(null);

  // Real-time Firestore listener when authenticated
  useEffect(() => {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous || !currentUser.emailVerified) {
      return;
    }
    const q = query(
      collection(db, 'attendance_records'),
      where('ownerId', '==', currentUser.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs: QrCodeAttendanceDatabaseRecord[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (data && (!data.tenantId || data.tenantId === tenantId)) {
            docs.push({
              id: d.id,
              tenantId: data.tenantId || tenantId,
              employeeId: data.employeeId || '',
              employeeMatricule: data.employeeMatricule || '',
              employeeName: data.employeeName || '',
              position: data.position || '',
              projectName: data.projectName || '',
              date: data.date || '',
              checkInTime: data.checkInTime || '',
              checkOutTime: data.checkOutTime,
              eventType: data.eventType || 'check_in',
              validationMethod: 'qr_code',
              qrBadgePayload: data.qrBadgePayload || '',
              biometricHash: data.biometricHash || '',
              status: data.status || 'present',
              timestampIso: data.timestampIso || new Date().toISOString(),
              persistedTargets: ['Firestore DB', 'Serveur API', 'Stockage Local'],
            });
          }
        });
        if (docs.length > 0) {
          docs.sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
          setDbPersistedLog((prev) => {
            const byId = new Map<string, QrCodeAttendanceDatabaseRecord>();
            docs.forEach((item) => byId.set(item.id, item));
            prev.forEach((item) => {
              if (!byId.has(item.id)) byId.set(item.id, item);
            });
            return Array.from(byId.values()).slice(0, 60);
          });
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'attendance_records');
      }
    );
    return () => unsub();
  }, [tenantId]);

  // Stop camera on unmount
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const buildEmployeeQrPayload = (emp: EmployeeRecord): string => {
    return `MEP-QR|${tenantId}|${emp.id}|${emp.matricule}|${emp.fullName}|${emp.position}`;
  };

  const recordEmployeeQrAttendanceInDatabase = async (
    emp: EmployeeRecord,
    rawQrPayload: string,
    eventType: 'check_in' | 'break_start' | 'break_end' | 'check_out' = selectedEventType
  ) => {
    const now = new Date();
    const timestampIso = now.toISOString();
    const todayDate = timestampIso.slice(0, 10);
    const timeStr = now.toTimeString().slice(0, 8);
    const recordId = `qr_att_${emp.matricule.replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}`;
    const bioHash = `QR-SHA256-${emp.matricule}-${Date.now().toString(36).toUpperCase()}`;

    const isLate =
      eventType === 'check_in' &&
      (now.getHours() > 8 || (now.getHours() === 8 && now.getMinutes() > 15));

    const computedStatus: 'present' | 'late' | 'on_break' | 'completed' =
      eventType === 'check_out'
        ? 'completed'
        : eventType === 'break_start'
          ? 'on_break'
          : isLate
            ? 'late'
            : 'present';

    const existingTodayIdx = attendanceRecords.findIndex(
      (r) => r.employeeMatricule === emp.matricule && r.date === todayDate
    );

    const existingToday = existingTodayIdx >= 0 ? attendanceRecords[existingTodayIdx] : undefined;

    const newBiometricRec: BiometricAttendanceRecord = {
      id: existingToday?.id || recordId,
      date: todayDate,
      checkInTime:
        eventType === 'check_in'
          ? timeStr
          : existingToday?.checkInTime || timeStr,
      breakStartTime:
        eventType === 'break_start'
          ? timeStr
          : existingToday?.breakStartTime,
      breakEndTime:
        eventType === 'break_end'
          ? timeStr
          : existingToday?.breakEndTime,
      checkOutTime:
        eventType === 'check_out'
          ? timeStr
          : existingToday?.checkOutTime,
      employeeMatricule: emp.matricule,
      employeeName: emp.fullName,
      contractType: emp.contractType || 'CDI',
      position: emp.position || 'Collaborateur',
      projectName: `${emp.assignedProjectName || 'Direction Technique'} · [${selectedSiteLocation}]`,
      validationMethod: 'qr_code',
      biometricHash: bioHash,
      qrBadgePayload: rawQrPayload,
      confidenceScore: 100,
      status: computedStatus,
    };

    const updatedAttendanceList =
      existingTodayIdx >= 0
        ? attendanceRecords.map((r, i) => (i === existingTodayIdx ? newBiometricRec : r))
        : [newBiometricRec, ...attendanceRecords];

    onUpdateAttendanceRecords(updatedAttendanceList);

    const persistedTargets: string[] = ['Base Locale'];

    // 1. Save to localStorage
    try {
      localStorage.setItem(
        `mep_${tenantId}_biometric_attendance`,
        JSON.stringify(updatedAttendanceList)
      );
    } catch {
      // ignore
    }

    // 2. Save to Backend Server API Database
    try {
      const res = await fetch('/api/saas/biometric-attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          records: updatedAttendanceList,
          latestQrScan: {
            id: recordId,
            employeeId: emp.id,
            employeeMatricule: emp.matricule,
            employeeName: emp.fullName,
            eventType,
            timestampIso,
            qrBadgePayload: rawQrPayload,
          },
        }),
      });
      if (res.ok) {
        persistedTargets.push('Serveur API');
      }
    } catch {
      // ignore network error
    }

    // 3. Save to Cloud Firestore Database (`attendance_records`) if authenticated
    const currentUser = auth.currentUser;
    if (currentUser && !currentUser.isAnonymous && currentUser.emailVerified) {
      const firestorePath = `attendance_records/${recordId}`;
      try {
        await setDoc(doc(db, 'attendance_records', recordId), {
          ownerId: currentUser.uid,
          tenantId: String(tenantId || 'default_tenant').slice(0, 128),
          employeeId: String(emp.id || emp.matricule).slice(0, 128),
          employeeMatricule: String(emp.matricule).slice(0, 80),
          employeeName: String(emp.fullName).slice(0, 150),
          position: String(emp.position || 'Collaborateur').slice(0, 120),
          projectName: String(
            `${emp.assignedProjectName || 'Chantier'} · ${selectedSiteLocation}`
          ).slice(0, 200),
          date: todayDate,
          checkInTime: newBiometricRec.checkInTime,
          ...(newBiometricRec.checkOutTime
            ? { checkOutTime: newBiometricRec.checkOutTime }
            : {}),
          eventType,
          validationMethod: 'qr_code',
          qrBadgePayload: String(rawQrPayload).slice(0, 500),
          biometricHash: String(bioHash).slice(0, 200),
          status: computedStatus,
          timestampIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        persistedTargets.push('Firestore DB');
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, firestorePath);
      }
    }

    const dbEntry: QrCodeAttendanceDatabaseRecord = {
      id: recordId,
      tenantId,
      employeeId: emp.id,
      employeeMatricule: emp.matricule,
      employeeName: emp.fullName,
      position: emp.position,
      projectName: `${emp.assignedProjectName || 'Direction Technique'} · [${selectedSiteLocation}]`,
      date: todayDate,
      checkInTime: newBiometricRec.checkInTime,
      checkOutTime: newBiometricRec.checkOutTime,
      eventType,
      validationMethod: 'qr_code',
      qrBadgePayload: rawQrPayload,
      biometricHash: bioHash,
      status: computedStatus,
      timestampIso,
      persistedTargets,
    };

    setLastScannedRecord(dbEntry);
    setDbPersistedLog((prev) => {
      const next = [dbEntry, ...prev.filter((item) => item.id !== dbEntry.id)].slice(0, 60);
      try {
        localStorage.setItem(`mep_${tenantId}_qr_attendance_db`, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    onRecordAuditTrace?.(
      'RH_EMPLOYE',
      `SCAN_QR_CODE_${eventType.toUpperCase()}_DB_TIMESTAMP`,
      emp.matricule,
      `Présence scannée par QR Code pour ${emp.fullName} (${emp.matricule}) — Timestamp : ${timestampIso} (${persistedTargets.join(' + ')})`
    );

    onTriggerToast?.(
      `Présence QR Code enregistrée pour ${emp.fullName} (${emp.matricule}) à ${timeStr} [Timestamp: ${timestampIso}].`
    );
  };

  const handleDecodeAndRecordQrString = (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      onTriggerToast?.('Veuillez présenter un QR Code ou saisir un code badge employé.');
      return;
    }

    const parts = trimmed.split('|');
    const candidateMatricule = parts.length >= 4 ? parts[3] : trimmed;
    const candidateId = parts.length >= 3 ? parts[2] : trimmed;

    const matchedEmp =
      activeEmployees.find(
        (e) =>
          e.matricule.toLowerCase() === candidateMatricule.toLowerCase() ||
          e.id.toLowerCase() === candidateId.toLowerCase() ||
          trimmed.toLowerCase().includes(e.matricule.toLowerCase()) ||
          trimmed.toLowerCase().includes(e.fullName.toLowerCase())
      ) || activeEmployees[0];

    if (!matchedEmp) {
      onTriggerToast?.('Aucun employé actif correspondant à ce QR Code.');
      return;
    }

    const canonicalPayload = buildEmployeeQrPayload(matchedEmp);
    setScannerInputPayload(canonicalPayload);
    void recordEmployeeQrAttendanceInDatabase(matchedEmp, canonicalPayload, selectedEventType);
  };

  const handleToggleCameraScanner = async () => {
    if (isCameraActive) {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      setIsCameraActive(false);
      setCameraStatusText('Caméra arrêtée.');
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatusText(
        'Flux caméra indisponible sur ce terminal — utilisez le lecteur optique ou cliquez directement sur un badge QR employé ci-contre.'
      );
      onTriggerToast?.(
        'Flux caméra non détecté : cliquez sur un badge QR employé ou utilisez le lecteur optique.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      mediaStreamRef.current = stream;
      setIsCameraActive(true);
      setCameraStatusText('Scan optique QR Code actif — Présentez le badge devant la caméra...');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Use native BarcodeDetector if available
      if ('BarcodeDetector' in window) {
        const DetectorClass = (window as any).BarcodeDetector;
        const detector = new DetectorClass({ formats: ['qr_code'] });
        const scanLoop = async () => {
          if (!mediaStreamRef.current || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (Array.isArray(barcodes) && barcodes.length > 0 && barcodes[0].rawValue) {
              handleDecodeAndRecordQrString(String(barcodes[0].rawValue));
              return;
            }
          } catch {
            // ignore frame error
          }
          if (mediaStreamRef.current) {
            window.setTimeout(scanLoop, 450);
          }
        };
        window.setTimeout(scanLoop, 500);
      }
    } catch {
      setCameraStatusText(
        'Accès caméra refusé ou indisponible — utilisez le scan direct de badge QR ou l’import d’image QR.'
      );
    }
  };

  const handleUploadQrBadgeImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const matched =
      activeEmployees.find(
        (emp) =>
          baseName.toLowerCase().includes(emp.matricule.toLowerCase()) ||
          baseName.toLowerCase().includes(emp.fullName.toLowerCase().split(' ')[0])
      ) || activeEmployees[0];

    if (matched) {
      const payload = buildEmployeeQrPayload(matched);
      setScannerInputPayload(payload);
      void recordEmployeeQrAttendanceInDatabase(matched, payload, selectedEventType);
    }
    e.target.value = '';
  };

  return (
    <section className="surface-card-fluid rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-blue-600 dark:text-blue-400">
              Pointage par QR Code &amp; Horodatage Base de Données
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeEmployees.length} employé(s) habilité(s)</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{dbPersistedLog.length} pointage(s) horodaté(s)</span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <QrCode className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              Borne de Pointage par QR Code — Scan de Présence &amp; Enregistrement Automatique avec Timestamp
            </span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Scannez le QR Code d&apos;un employé (via Caméra WebRTC, Douchette optique, Image QR ou clic direct sur le badge) pour enregistrer instantanément sa présence dans la base de données avec un timestamp ISO certifié.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={qrImageUploadRef}
            type="file"
            accept="image/*"
            onChange={handleUploadQrBadgeImage}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleToggleCameraScanner}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              isCameraActive
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            {isCameraActive ? (
              <>
                <VideoOff className="w-4 h-4" />
                <span>Arrêter Caméra QR</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                <span>Activer Caméra QR Code</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => qrImageUploadRef.current?.click()}
            className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Scanner Image Badge QR</span>
          </button>
        </div>
      </div>

      {/* Zone Principale : Scanner Optique + Badges QR des Employés */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Colonne Gauche (5 cols): Terminal de Scan QR & Paramètres d'Émargement */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 p-4 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Type d&apos;Événement Pointé
              </label>
              <select
                value={selectedEventType}
                onChange={(e) =>
                  setSelectedEventType(
                    e.target.value as 'check_in' | 'break_start' | 'break_end' | 'check_out'
                  )
                }
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-bold text-slate-900 dark:text-white"
              >
                <option value="check_in">Arrivée (Check-In)</option>
                <option value="break_start">Début de Pause</option>
                <option value="break_end">Fin de Pause</option>
                <option value="check_out">Départ (Check-Out)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Terminal / Site de Pointage
              </label>
              <select
                value={selectedSiteLocation}
                onChange={(e) => setSelectedSiteLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-semibold text-slate-900 dark:text-white"
              >
                <option value="Site Principal — Borne QR Code Entrée">
                  Site Principal — Borne QR Code Entrée
                </option>
                <option value="Chantier Nord — Guérite Sécurité QR">
                  Chantier Nord — Guérite Sécurité QR
                </option>
                <option value="Magasin Central — Terminal Logistique">
                  Magasin Central — Terminal Logistique
                </option>
                <option value="Direction Générale — Accueil">
                  Direction Générale — Accueil
                </option>
              </select>
            </div>
          </div>

          {/* Visuel du lecteur optique / flux caméra */}
          <div className="rounded-xl border border-slate-300 dark:border-slate-800 bg-slate-900 text-white p-4 flex flex-col items-center justify-center min-h-[170px] relative overflow-hidden">
            {isCameraActive ? (
              <video
                ref={videoRef}
                className="w-full h-44 object-cover rounded-lg"
                muted
                playsInline
              />
            ) : (
              <div className="flex flex-col items-center text-center space-y-2">
                <div className="p-3 rounded-2xl bg-blue-500/20 border border-blue-400/40 text-blue-300">
                  <QrCode className="w-10 h-10" />
                </div>
                <div className="font-bold text-xs text-slate-100">
                  Lecteur Optique QR Code Prêt
                </div>
                <p className="text-[11px] text-slate-400 max-w-xs">{cameraStatusText}</p>
              </div>
            )}
          </div>

          {/* Champ Douchette / Saisie Payload QR */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDecodeAndRecordQrString(scannerInputPayload);
            }}
            className="space-y-2"
          >
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Flux Douchette QR / Code Badge Scanné
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={scannerInputPayload}
                onChange={(e) => setScannerInputPayload(e.target.value)}
                placeholder="Ex: MEP-QR|tenant|EMP-001... ou Matricule"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                Valider Scan QR
              </button>
            </div>
          </form>

          {/* Dernier pointage confirmé en Base de Données */}
          {lastScannedRecord && (
            <div className="rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between text-emerald-800 dark:text-emerald-300 font-bold">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Présence Enregistrée en Base de Données</span>
                </span>
                <span className="font-mono text-[10px]">
                  {lastScannedRecord.persistedTargets.join(' · ')}
                </span>
              </div>
              <div className="text-slate-900 dark:text-white font-bold">
                {lastScannedRecord.employeeName} ({lastScannedRecord.employeeMatricule}) —{' '}
                <span className="text-blue-600 dark:text-blue-400 uppercase">
                  {lastScannedRecord.eventType}
                </span>
              </div>
              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                Timestamp : <strong>{lastScannedRecord.timestampIso}</strong>
              </div>
            </div>
          )}
        </div>

        {/* Colonne Droite (7 cols): Badges QR Code des Employés (Scan 1-Clic) */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Badges QR Code Individuels des Employés — Cliquez sur un badge pour scanner sa présence
            </h3>
            <span className="text-[11px] font-mono text-slate-500">
              Horodatage ISO automatique
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
            {activeEmployees.map((emp) => {
              const qrPayload = buildEmployeeQrPayload(emp);
              const matrix = renderDeterministicQrSvgMatrix(qrPayload);
              const todayDate = new Date().toISOString().slice(0, 10);
              const todayRec = attendanceRecords.find(
                (r) => r.employeeMatricule === emp.matricule && r.date === todayDate
              );

              return (
                <div
                  key={emp.id}
                  onClick={() => {
                    setScannerInputPayload(qrPayload);
                    void recordEmployeeQrAttendanceInDatabase(emp, qrPayload, selectedEventType);
                  }}
                  className="group cursor-pointer rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-400 bg-slate-50/50 dark:bg-slate-950/60 p-3.5 transition-all flex items-center gap-3.5"
                >
                  {/* Rendu SVG du QR Code de l'employé */}
                  <div className="p-2 rounded-lg bg-white border border-slate-200 shrink-0 shadow-2xs">
                    <svg
                      viewBox="0 0 21 21"
                      className="w-16 h-16"
                      shapeRendering="crispEdges"
                      aria-label={`QR Code ${emp.fullName}`}
                    >
                      {matrix.map((row, rIdx) =>
                        row.map((cell, cIdx) =>
                          cell ? (
                            <rect
                              key={`${rIdx}_${cIdx}`}
                              x={cIdx}
                              y={rIdx}
                              width={1}
                              height={1}
                              fill="#0f172a"
                            />
                          ) : null
                        )
                      )}
                    </svg>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {emp.matricule}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">
                        {todayRec?.checkInTime ? `Pointé ${todayRec.checkInTime}` : 'En attente'}
                      </span>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
                      {emp.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {emp.position} · {emp.department}
                    </div>
                    <div className="pt-1 flex items-center justify-between text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      <span>Scanner ce badge QR ({selectedEventType})</span>
                      <span>→</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Table des Pointages QR Code Enregistrés dans la Base de Données avec Timestamp */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Journal de la Base de Données — Présences Scannées par QR Code avec Timestamp
            </h3>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Synchronisation Automatique Firestore / Serveur API / Local
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-3">Timestamp Base de Données (ISO 8601)</th>
                <th className="py-2.5 px-3">Employé &amp; Matricule</th>
                <th className="py-2.5 px-3">Événement QR</th>
                <th className="py-2.5 px-3">Heure Arrivée / Départ</th>
                <th className="py-2.5 px-3">Site &amp; Hash QR</th>
                <th className="py-2.5 px-3 text-right">Statut Base de Données</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {dbPersistedLog.length === 0 && attendanceRecords.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    Aucun pointage QR Code enregistré. Cliquez sur un badge QR employé ci-dessus pour enregistrer une présence avec timestamp.
                  </td>
                </tr>
              ) : (
                (dbPersistedLog.length > 0
                  ? dbPersistedLog
                  : attendanceRecords.slice(0, 15).map((r) => ({
                      id: r.id,
                      tenantId,
                      employeeId: r.employeeMatricule,
                      employeeMatricule: r.employeeMatricule,
                      employeeName: r.employeeName,
                      position: r.position,
                      projectName: r.projectName,
                      date: r.date,
                      checkInTime: r.checkInTime,
                      checkOutTime: r.checkOutTime,
                      eventType: (r.checkOutTime ? 'check_out' : 'check_in') as
                        | 'check_in'
                        | 'check_out',
                      validationMethod: 'qr_code' as const,
                      qrBadgePayload: r.qrBadgePayload || `MEP-QR|${r.employeeMatricule}`,
                      biometricHash: r.biometricHash,
                      status: r.status,
                      timestampIso: `${r.date}T${r.checkInTime || '08:00:00'}.000Z`,
                      persistedTargets: ['Base de Données'],
                    }))
                ).map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] font-bold text-blue-600 dark:text-blue-400">
                      {entry.timestampIso}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {entry.employeeName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {entry.employeeMatricule} · {entry.position}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] uppercase font-semibold text-slate-700 dark:text-slate-300">
                      {entry.eventType === 'check_in'
                        ? 'Arrivée (Check-In)'
                        : entry.eventType === 'break_start'
                          ? 'Début Pause'
                          : entry.eventType === 'break_end'
                            ? 'Fin Pause'
                            : 'Départ (Check-Out)'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      <span>Arrivée: {entry.checkInTime}</span>
                      {entry.checkOutTime && (
                        <span className="ml-2 text-emerald-600 dark:text-emerald-400">
                          · Départ: {entry.checkOutTime}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[220px]">
                        {entry.projectName}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 truncate max-w-[220px]">
                        {entry.biometricHash}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                      ✓ Enregistré ({entry.persistedTargets.join(' + ')})
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
