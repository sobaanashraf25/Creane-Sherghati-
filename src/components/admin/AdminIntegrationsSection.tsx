import React, { useEffect, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  changeAdminPassword,
  fetchAdminAuthStatus,
  triggerAbsenteeWebhook,
} from '../../lib/apiClient';
import {
  getFirebaseAdminIdToken,
  getSheetsAccessToken,
  signInWithGoogleForApp,
  subscribeSheetsToken,
} from '../../lib/firebase';
import {
  appendAuditLog,
  saveAttendanceBatch,
  saveExamMarksBatch,
  saveIntegrationSettings,
} from '../../lib/firestoreService';
import {
  createSchoolSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  initializeSheetHeaders,
  readAttendanceFromSheet,
  readExamMarksFromSheet,
  syncAttendanceRowsToSheet,
  syncExamMarksRowsToSheet,
  type SpreadsheetMetadata,
} from '../../lib/googleSheets';
import { getTodayIST } from '../../lib/pdfAndWhatsApp';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_USERNAME,
  type AttendanceRecord,
  type AuditLog,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type IntegrationSettings,
  type UserAccount,
} from '../../types/school';
import { ClassSheetsWorkspace } from '../ClassSheetsWorkspace';
import { ConfirmActionModal, GoogleSignInButton } from '../SharedUI';

export function AdminIntegrationsSection({
  isGoogleAdmin,
  classSections,
  teachers,
  students,
  routines,
  classSheets,
  integrations,
  attendance,
  examMarks,
  auditLogs,
  onNotify,
}: {
  isGoogleAdmin: boolean;
  classSections: string[];
  teachers: UserAccount[];
  students: UserAccount[];
  routines: ClassRoutine[];
  classSheets: ClassSheetConfig[];
  integrations: IntegrationSettings;
  attendance: AttendanceRecord[];
  examMarks: ExamMark[];
  auditLogs: AuditLog[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [sheetInput, setSheetInput] = useState(integrations.googleSheetId || '');
  const [attendanceTab, setAttendanceTab] = useState(integrations.attendanceTab || 'Attendance');
  const [examMarksTab, setExamMarksTab] = useState(integrations.examMarksTab || 'ExamMarks');
  const [upiVpa, setUpiVpa] = useState(integrations.upiVpa || 'creaneschool@sbi');
  const [webhookUrl, setWebhookUrl] = useState(integrations.absenteeWebhookUrl || '');
  const [sheetsToken, setSheetsToken] = useState(() => getSheetsAccessToken() || '');
  const [verifiedSheetMeta, setVerifiedSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [connectingSheets, setConnectingSheets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    null | { title: string; desc: string; run: () => Promise<void> }
  >(null);

  // In-app Admin Password Change state
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [showPwdFields, setShowPwdFields] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdUpdatedAt, setPwdUpdatedAt] = useState<string | null>(null);

  useEffect(() => {
    return subscribeSheetsToken((tok) => setSheetsToken(tok || ''));
  }, []);

  useEffect(() => {
    let active = true;
    void fetchAdminAuthStatus()
      .then((res) => {
        if (active && res.updatedAt) setPwdUpdatedAt(res.updatedAt);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setSheetInput(integrations.googleSheetId || '');
    setAttendanceTab(integrations.attendanceTab || 'Attendance');
    setExamMarksTab(integrations.examMarksTab || 'ExamMarks');
    setUpiVpa(integrations.upiVpa || 'creaneschool@sbi');
    setWebhookUrl(integrations.absenteeWebhookUrl || '');
  }, [integrations]);

  const ensureToken = async (): Promise<string> => {
    if (sheetsToken) return sheetsToken;
    const cached = getSheetsAccessToken();
    if (cached) {
      setSheetsToken(cached);
      return cached;
    }
    const { accessToken } = await signInWithGoogleForApp();
    setSheetsToken(accessToken);
    return accessToken;
  };

  const handleConnectGoogleSheets = async () => {
    setConnectingSheets(true);
    try {
      const { accessToken } = await signInWithGoogleForApp();
      setSheetsToken(accessToken);
      onNotify('success', 'Google Sheets connected for this session.');
      const cleanId = extractSpreadsheetId(sheetInput);
      if (cleanId) {
        const meta = await fetchSpreadsheetMetadata(cleanId, accessToken).catch(() => null);
        if (meta) setVerifiedSheetMeta(meta);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to connect Google Sheets.');
    } finally {
      setConnectingSheets(false);
    }
  };

  const handleVerifyMasterSheet = async () => {
    const cleanId = extractSpreadsheetId(sheetInput);
    if (!cleanId) {
      onNotify('error', 'Enter a Google Sheet URL or ID first, or click Auto-Create Sheet.');
      return;
    }
    setBusy(true);
    try {
      const tok = await ensureToken();
      const meta = await fetchSpreadsheetMetadata(cleanId, tok);
      setVerifiedSheetMeta(meta);
      onNotify('success', `Verified "${meta.title}" (${meta.sheets.length} tab${meta.sheets.length === 1 ? '' : 's'}).`);
    } catch (err) {
      setVerifiedSheetMeta(null);
      onNotify('error', err instanceof Error ? err.message : 'Could not verify Google Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangeAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isGoogleAdmin && !currentPwd) {
      onNotify('error', 'Enter your current Super Admin password.');
      return;
    }
    if (newPwd.length < 6) {
      onNotify('error', 'New password must be at least 6 characters.');
      return;
    }
    if (newPwd !== confirmPwd) {
      onNotify('error', 'New password and confirmation do not match.');
      return;
    }

    setPwdBusy(true);
    try {
      const googleIdToken = isGoogleAdmin ? (await getFirebaseAdminIdToken()) || undefined : undefined;
      const res = await changeAdminPassword({
        currentPassword: currentPwd || undefined,
        newPassword: newPwd,
        googleIdToken,
      });
      if (res.updatedAt) setPwdUpdatedAt(res.updatedAt);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      await appendAuditLog({
        action: 'CHANGE_ADMIN_PASSWORD',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'security',
        summary: 'Super Admin login password updated in-app',
      });
      onNotify('success', res.message || 'Super Admin password changed successfully.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to change admin password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const cleanSheetId = extractSpreadsheetId(sheetInput);
      await saveIntegrationSettings({
        googleSheetId: cleanSheetId,
        attendanceTab: attendanceTab.trim() || 'Attendance',
        examMarksTab: examMarksTab.trim() || 'ExamMarks',
        upiVpa: upiVpa.trim() || 'creaneschool@sbi',
        absenteeWebhookUrl: webhookUrl.trim(),
      });
      setSheetInput(cleanSheetId);
      onNotify('success', 'Integration settings saved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoCreateSheet = () => {
    setConfirmAction({
      title: 'Create New School Google Sheet?',
      desc: 'This creates a new spreadsheet in your Google Drive with Attendance and ExamMarks tabs pre-formatted.',
      run: async () => {
        const tok = await ensureToken();
        const created = await createSchoolSpreadsheet(attendanceTab, examMarksTab, tok);
        await saveIntegrationSettings({
          googleSheetId: created.spreadsheetId,
          attendanceTab: attendanceTab.trim() || 'Attendance',
          examMarksTab: examMarksTab.trim() || 'ExamMarks',
        });
        setSheetInput(created.spreadsheetId);
        setVerifiedSheetMeta({
          title: created.title,
          sheets: [attendanceTab.trim() || 'Attendance', examMarksTab.trim() || 'ExamMarks'],
        });
        await appendAuditLog({
          action: 'CREATE_MASTER_SHEET',
          actorId: SUPER_ADMIN_EMAIL,
          actorRole: 'SUPER_ADMIN',
          targetType: 'integrations',
          targetId: created.spreadsheetId,
          summary: `Created school master Google Sheet "${created.title}"`,
        });
        onNotify('success', `Created & connected "${created.title}".`);
      },
    });
  };

  const handlePushAll = () => {
    setConfirmAction({
      title: 'Push Firestore Data to Google Sheets?',
      desc: `Write ${attendance.length} attendance rows and ${examMarks.length} exam mark rows to your configured Google Sheet?`,
      run: async () => {
        const cleanId = extractSpreadsheetId(sheetInput);
        if (!cleanId) throw new Error('Enter or create a Google Sheet first.');
        const tok = await ensureToken();
        await initializeSheetHeaders(cleanId, attendanceTab, examMarksTab, tok);
        await syncAttendanceRowsToSheet(cleanId, attendanceTab, attendance, tok);
        await syncExamMarksRowsToSheet(cleanId, examMarksTab, examMarks, tok);
        onNotify('success', 'Synced Attendance and ExamMarks to Google Sheets.');
      },
    });
  };

  const handlePullAll = async () => {
    setBusy(true);
    try {
      const cleanId = extractSpreadsheetId(sheetInput);
      if (!cleanId) throw new Error('Enter a Google Sheet ID or URL first.');
      const tok = await ensureToken();
      const [attRows, markRows] = await Promise.all([
        readAttendanceFromSheet(cleanId, attendanceTab, tok),
        readExamMarksFromSheet(cleanId, examMarksTab, tok),
      ]);
      const now = new Date().toISOString();
      if (attRows.length > 0) {
        await saveAttendanceBatch(
          attRows.map((r) => ({ ...r, markedBy: SUPER_ADMIN_EMAIL, updatedAt: now }))
        );
      }
      if (markRows.length > 0) {
        await saveExamMarksBatch(
          markRows.map((m) => ({ ...m, updatedBy: SUPER_ADMIN_EMAIL, updatedAt: now }))
        );
      }
      onNotify('success', `Pulled ${attRows.length} attendance & ${markRows.length} exam rows.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to read from Google Sheets.');
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerAbsenteeWebhook = async () => {
    setBusy(true);
    try {
      const today = getTodayIST();
      const todayAbsentees = attendance
        .filter((a) => a.date === today && a.status === 'ABSENT')
        .map((a) => ({
          rollNo: a.rollNo,
          studentName: a.studentName,
          classSection: a.classSection,
          parentWhatsApp: a.parentWhatsApp || '',
        }));
      const res = await triggerAbsenteeWebhook({
        schoolCode: SCHOOL_CODE,
        schoolName: SCHOOL_NAME,
        date: today,
        webhookUrl: webhookUrl.trim(),
        absentees: todayAbsentees,
      });
      await saveIntegrationSettings({ lastCronTriggerAt: new Date().toISOString() });
      await appendAuditLog({
        action: 'TRIGGER_ABSENTEE_WEBHOOK',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'webhook',
        summary: `Triggered absentee alert for ${todayAbsentees.length} absent students (${today})`,
      });
      onNotify('success', res.message || 'Absentee alert processed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Absentee alert failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin Password Change + Google Sheets Connection Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Super Admin Password Management */}
        <form onSubmit={handleChangeAdminPassword} className="card-soft p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-2xl bg-[#EEF2FF] text-[#312E81] flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-base font-bold text-[#111827]">Super Admin Password</h3>
                <p className="text-xs text-[#6B7280]">
                  Login ID: <span className="font-mono font-semibold text-[#111827]">{SUPER_ADMIN_USERNAME}</span>
                  {pwdUpdatedAt && (
                    <>
                      {' · '}Updated{' '}
                      {new Date(pwdUpdatedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </>
                  )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPwdFields((v) => !v)}
              className="p-2 rounded-xl bg-[#FAF9F6] text-[#6B7280] hover:text-[#111827]"
              aria-label={showPwdFields ? 'Hide passwords' : 'Show passwords'}
            >
              {showPwdFields ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="space-y-2.5">
            <input
              type={showPwdFields ? 'text' : 'password'}
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              autoComplete="current-password"
              placeholder={
                isGoogleAdmin
                  ? 'Current password (optional when signed in with Google)'
                  : 'Current Super Admin password'
              }
              className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-medium text-[#111827]"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type={showPwdFields ? 'text' : 'password'}
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                autoComplete="new-password"
                placeholder="New password (min 6 chars)"
                className="h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-medium text-[#111827]"
              />
              <input
                type={showPwdFields ? 'text' : 'password'}
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                autoComplete="new-password"
                placeholder="Confirm new password"
                className="h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-medium text-[#111827]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={pwdBusy}
            className="h-11 px-5 rounded-xl bg-[#312E81] hover:bg-[#3730A3] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
          >
            {pwdBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            <span>{pwdBusy ? 'Updating Password…' : 'Update Admin Password'}</span>
          </button>
        </form>

        {/* Google Sheets Account Connection Card */}
        <section className="card-soft p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#111827]">Google Sheets Connection</h3>
                  <p className="text-xs text-[#6B7280]">
                    {sheetsToken
                      ? 'Connected for this session — Auto-Create, Push & Pull are ready.'
                      : 'Connect your Google account to create and sync live Google Spreadsheets.'}
                  </p>
                </div>
              </div>
              {sheetsToken && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#059669] text-[11px] font-bold shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Connected</span>
                </span>
              )}
            </div>

            {verifiedSheetMeta && (
              <div className="p-3 rounded-xl bg-[#ECFDF5]/70 border border-[#A7F3D0] text-xs space-y-1">
                <p className="font-bold text-[#065F46] truncate">
                  Active Sheet: {verifiedSheetMeta.title}
                </p>
                <p className="text-[11px] text-[#047857] truncate">
                  Tabs: {verifiedSheetMeta.sheets.join(' · ') || 'None'}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <GoogleSignInButton
              onClick={() => void handleConnectGoogleSheets()}
              disabled={connectingSheets}
              label={sheetsToken ? 'Reconnect Google Sheets' : 'Connect Google Sheets'}
              className="flex-1 min-w-[200px]"
            />
            {extractSpreadsheetId(sheetInput) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyMasterSheet()}
                className="h-12 px-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.08] hover:border-[#059669]/40 text-xs font-bold text-[#111827] whitespace-nowrap"
              >
                Verify Sheet
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Per-Class Isolated Sheets Master Workspace (Admin sees & configures ALL classes) */}
      <ClassSheetsWorkspace
        role="SUPER_ADMIN"
        actorId={SUPER_ADMIN_EMAIL}
        classSections={classSections}
        teachers={teachers}
        students={students}
        attendance={attendance}
        examMarks={examMarks}
        routines={routines}
        classSheets={classSheets}
        integrations={integrations}
        onNotify={onNotify}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form onSubmit={handleSaveSettings} className="card-soft p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#059669]" />
              <h3 className="text-base font-bold text-[#111827]">Master Sheet Fallback, UPI &amp; Webhook</h3>
            </div>
            <button
              type="button"
              onClick={handleAutoCreateSheet}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#ECFDF5] text-[#059669] text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Auto-Create Sheet</span>
            </button>
          </div>

          <input
            type="text"
            value={sheetInput}
            onChange={(e) => setSheetInput(e.target.value)}
            placeholder="Paste Google Sheet URL or ID"
            className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono"
          />

          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={attendanceTab}
              onChange={(e) => setAttendanceTab(e.target.value)}
              placeholder="Attendance"
              className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
            />
            <input
              type="text"
              value={examMarksTab}
              onChange={(e) => setExamMarksTab(e.target.value)}
              placeholder="ExamMarks"
              className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
            />
          </div>

          <input
            type="text"
            value={upiVpa}
            onChange={(e) => setUpiVpa(e.target.value)}
            placeholder="School UPI VPA (e.g. creaneschool@sbi)"
            className="w-full h-10 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono"
          />

          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="Optional HTTPS Webhook URL (Make/n8n/WhatsApp API)"
            className="w-full h-10 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
          />

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-4 rounded-xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Settings</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handlePushAll}
              className="h-10 px-4 rounded-xl bg-[#ECFDF5] text-[#059669] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Push to Sheets</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePullAll()}
              className="h-10 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold text-[#111827]"
            >
              Pull from Sheets
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleTriggerAbsenteeWebhook()}
              className="h-10 px-4 rounded-xl bg-[#FFF7ED] text-[#EA580C] text-xs font-bold inline-flex items-center gap-1.5"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Run 10 AM Alert</span>
            </button>
          </div>
        </form>

        {/* Immutable Audit Log */}
        <section className="card-soft p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#4F46E5]" />
            <h3 className="text-base font-bold text-[#111827]">
              Audit Log ({auditLogs.length})
            </h3>
          </div>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {auditLogs.slice(0, 25).map((log) => (
              <div key={log.id} className="p-3 rounded-xl bg-[#FAF9F6] text-xs space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#312E81]">{log.action}</span>
                  <span className="text-[10px] text-[#9CA3AF] tabular-nums">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
                <p className="text-[#4B5563]">{log.summary}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <ConfirmActionModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || ''}
        description={confirmAction?.desc || ''}
        confirmLabel="Proceed"
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={async () => {
          if (!confirmAction) return;
          setBusy(true);
          try {
            await confirmAction.run();
            setConfirmAction(null);
          } catch (err) {
            onNotify('error', err instanceof Error ? err.message : 'Action failed.');
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
