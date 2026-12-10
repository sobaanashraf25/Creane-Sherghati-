import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  GraduationCap,
  Layers,
  LogOut,
  Megaphone,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  logoutAdminSession,
  subscribeAdminSession,
} from '../../lib/apiClient';
import {
  getDeviceId,
  getDeviceLabel,
  signOutFirebaseUser,
} from '../../lib/firebase';
import {
  subscribeAcademicSettings,
  subscribeAdmissions,
  subscribeAttendance,
  subscribeAuditLogs,
  subscribeClassRoutines,
  subscribeClassSheets,
  subscribeExamMarks,
  subscribeFees,
  subscribeIntegrationSettings,
  subscribeNotices,
  subscribeSecuritySettings,
  subscribeUsers,
  updateSecuritySettings,
} from '../../lib/firestoreService';
import {
  getActiveClassSections,
  SUPER_ADMIN_EMAIL,
  type AcademicSettings,
  type Admission,
  type AttendanceRecord,
  type AuditLog,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type FeeRecord,
  type IntegrationSettings,
  type Notice,
  type SecuritySettings,
  type UserAccount,
} from '../../types/school';
import {
  DesktopTopPillNav,
  MobileBottomDock,
  SchoolFooter,
  WhatsAppSlipModal,
  type NavTabItem,
} from '../SharedUI';
import { AdminAuthGate, AdminDeviceLockGate } from './AdminAuthGate';
import { AdminExamsSection } from './AdminExamsSection';
import { AdminIntegrationsSection } from './AdminIntegrationsSection';
import { AdminNoticesFeesSection } from './AdminNoticesFeesSection';
import { AdminPrincipalSection } from './AdminPrincipalSection';
import { AdminSectionsManager } from './AdminSectionsManager';
import { AdminStudentsSection } from './AdminStudentsSection';
import { AdminTeachersSection } from './AdminTeachersSection';

type AdminTab = 'STAFF' | 'STUDENTS' | 'NOTICES_FEES' | 'SETTINGS';

export function SuperAdminConsole({
  firebaseUser,
  onBackToLogin,
  onNotify,
}: {
  firebaseUser: User | null;
  onBackToLogin: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [adminSessionToken, setAdminSessionToken] = useState<string | null>(null);

  useEffect(() => {
    return subscribeAdminSession(setAdminSessionToken);
  }, []);

  const isGoogleAdmin =
    Boolean(firebaseUser) &&
    firebaseUser?.email?.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
  const isAuthorizedAdmin = isGoogleAdmin || Boolean(adminSessionToken);

  const [tab, setTab] = useState<AdminTab>('STAFF');
  const [studentSubTab, setStudentSubTab] = useState<'DIRECTORY' | 'EXAMS'>('DIRECTORY');
  const [security, setSecurity] = useState<SecuritySettings | null>(null);
  const [securityLoaded, setSecurityLoaded] = useState(false);

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [examMarks, setExamMarks] = useState<ExamMark[]>([]);
  const [routines, setRoutines] = useState<ClassRoutine[]>([]);
  const [classSheets, setClassSheets] = useState<ClassSheetConfig[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [academics, setAcademics] = useState<AcademicSettings>({});
  const [integrations, setIntegrations] = useState<IntegrationSettings>({});
  const [slipUser, setSlipUser] = useState<UserAccount | null>(null);

  const deviceId = getDeviceId();

  useEffect(() => {
    if (!isGoogleAdmin) {
      setSecurityLoaded(true);
      return;
    }
    const unsub = subscribeSecuritySettings(
      (data) => {
        setSecurity(data);
        setSecurityLoaded(true);
        if (!data?.sessionDeviceId) {
          void updateSecuritySettings({
            sessionDeviceId: deviceId,
            deviceLabel: getDeviceLabel(),
            lockedAt: new Date().toISOString(),
            lockedByEmail: SUPER_ADMIN_EMAIL,
          });
        }
      },
      () => setSecurityLoaded(true)
    );
    return unsub;
  }, [isGoogleAdmin, deviceId]);

  const deviceLockedElsewhere =
    isGoogleAdmin &&
    securityLoaded &&
    Boolean(security?.sessionDeviceId) &&
    security?.sessionDeviceId !== deviceId;

  useEffect(() => {
    if (!isAuthorizedAdmin || deviceLockedElsewhere) return;
    const unsubs = [
      subscribeUsers('ALL', setUsers),
      subscribeNotices(setNotices),
      subscribeFees(setFees),
      subscribeAdmissions(setAdmissions),
      subscribeAttendance(setAttendance),
      subscribeExamMarks(setExamMarks),
      subscribeClassRoutines(setRoutines),
      subscribeClassSheets(setClassSheets),
      subscribeAuditLogs(setAuditLogs),
      subscribeAcademicSettings(setAcademics),
      subscribeIntegrationSettings(setIntegrations),
    ];
    return () => unsubs.forEach((u) => u());
  }, [isAuthorizedAdmin, deviceLockedElsewhere]);

  const classSections = useMemo(() => getActiveClassSections(academics), [academics]);
  const principals = useMemo(() => users.filter((u) => u.role === 'PRINCIPAL'), [users]);
  const teachers = useMemo(() => users.filter((u) => u.role === 'TEACHER'), [users]);
  const students = useMemo(() => users.filter((u) => u.role === 'STUDENT'), [users]);

  if (!isAuthorizedAdmin) {
    return <AdminAuthGate onBackToLogin={onBackToLogin} onNotify={onNotify} />;
  }

  if (deviceLockedElsewhere && security) {
    return <AdminDeviceLockGate security={security} onNotify={onNotify} />;
  }

  const navItems: NavTabItem<AdminTab>[] = [
    { key: 'STAFF', label: 'Staff & Sections', icon: ShieldCheck },
    { key: 'STUDENTS', label: 'Students', icon: GraduationCap },
    { key: 'NOTICES_FEES', label: 'Notices & Fees', icon: Megaphone },
    { key: 'SETTINGS', label: 'Settings & Sync', icon: Settings },
  ];

  const handleSignOut = async () => {
    await logoutAdminSession();
    if (firebaseUser) {
      await signOutFirebaseUser();
    }
    onBackToLogin();
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top">
      <header className="sticky top-0 z-30 frosted-header">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#6B7280] leading-none">Super Admin</p>
            <h1 className="text-base sm:text-lg font-bold text-[#111827] truncate mt-1 leading-none">
              Creane School, Sherghati
            </h1>
          </div>

          <DesktopTopPillNav
            items={navItems}
            activeKey={tab}
            onSelect={setTab}
            layoutId="admin-desktop-nav"
          />

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-black/[0.06] text-xs font-bold text-[#E11D48] hover:bg-[#FFF1F2] shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Compact Overview Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card-soft p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#6B7280]">Principals</p>
              <p className="text-2xl font-extrabold text-[#111827] tabular-nums">{principals.length}</p>
            </div>
            <ShieldCheck className="w-5 h-5 text-[#4F46E5]" />
          </div>
          <div className="card-soft p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#6B7280]">Teachers</p>
              <p className="text-2xl font-extrabold text-[#111827] tabular-nums">{teachers.length}</p>
            </div>
            <Users className="w-5 h-5 text-[#059669]" />
          </div>
          <div className="card-soft p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#6B7280]">Students</p>
              <p className="text-2xl font-extrabold text-[#111827] tabular-nums">{students.length}</p>
            </div>
            <GraduationCap className="w-5 h-5 text-[#EA580C]" />
          </div>
          <div className="card-soft p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-[#6B7280]">Class Sections</p>
              <p className="text-2xl font-extrabold text-[#312E81] tabular-nums">{classSections.length}</p>
            </div>
            <Layers className="w-5 h-5 text-[#312E81]" />
          </div>
        </div>

        {tab === 'STAFF' && (
          <div className="space-y-6">
            <AdminSectionsManager
              classSections={classSections}
              students={students}
              onNotify={onNotify}
            />
            <AdminPrincipalSection
              principals={principals}
              onOpenSlip={setSlipUser}
              onNotify={onNotify}
            />
            <AdminTeachersSection
              teachers={teachers}
              classSections={classSections}
              onOpenSlip={setSlipUser}
              onNotify={onNotify}
            />
          </div>
        )}

        {tab === 'STUDENTS' && (
          <div className="space-y-5">
            <div className="inline-flex p-1 rounded-2xl bg-[#F3F2EE] gap-1">
              <button
                type="button"
                onClick={() => setStudentSubTab('DIRECTORY')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                  studentSubTab === 'DIRECTORY' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                Student Directory
              </button>
              <button
                type="button"
                onClick={() => setStudentSubTab('EXAMS')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                  studentSubTab === 'EXAMS' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                Report Cards & Marks
              </button>
            </div>

            {studentSubTab === 'DIRECTORY' ? (
              <AdminStudentsSection
                students={students}
                classSections={classSections}
                onOpenSlip={setSlipUser}
                onNotify={onNotify}
              />
            ) : (
              <AdminExamsSection
                classSections={classSections}
                students={students}
                examMarks={examMarks}
                academics={academics}
                onNotify={onNotify}
              />
            )}
          </div>
        )}

        {tab === 'NOTICES_FEES' && (
          <AdminNoticesFeesSection
            classSections={classSections}
            students={students}
            notices={notices}
            fees={fees}
            admissions={admissions}
            integrations={integrations}
            onOpenSlip={setSlipUser}
            onNotify={onNotify}
          />
        )}

        {tab === 'SETTINGS' && (
          <AdminIntegrationsSection
            isGoogleAdmin={isGoogleAdmin}
            classSections={classSections}
            teachers={teachers}
            students={students}
            routines={routines}
            classSheets={classSheets}
            integrations={integrations}
            attendance={attendance}
            examMarks={examMarks}
            auditLogs={auditLogs}
            onNotify={onNotify}
          />
        )}
      </main>

      <SchoolFooter hasBottomDock />
      <MobileBottomDock items={navItems} activeKey={tab} onSelect={setTab} layoutId="admin-mobile-dock" />

      <WhatsAppSlipModal
        user={slipUser}
        onClose={() => setSlipUser(null)}
        onCopied={() => onNotify('success', 'Login slip copied to clipboard.')}
      />
    </div>
  );
}
