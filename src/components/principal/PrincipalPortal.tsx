import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  LayoutDashboard,
  Megaphone,
  UserCircle2,
} from 'lucide-react';
import {
  subscribeAcademicSettings,
  subscribeAdmissions,
  subscribeAttendance,
  subscribeClassRoutines,
  subscribeClassSheets,
  subscribeExamMarks,
  subscribeFees,
  subscribeHolidays,
  subscribeHomework,
  subscribeIntegrationSettings,
  subscribeNotices,
  subscribeQueries,
  subscribeUsers,
} from '../../lib/firestoreService';
import {
  getActiveClassSections,
  type AcademicSettings,
  type Admission,
  type AttendanceRecord,
  type ClassRoutine,
  type ClassSheetConfig,
  type ExamMark,
  type FeeRecord,
  type Holiday,
  type Homework,
  type IntegrationSettings,
  type Notice,
  type ParentQuery,
  type UserAccount,
} from '../../types/school';
import {
  DesktopTopPillNav,
  MobileBottomDock,
  SchoolFooter,
  WhatsAppSlipModal,
  type NavTabItem,
} from '../SharedUI';
import { PrincipalApprovalsTab } from './PrincipalApprovalsTab';
import { PrincipalNoticesTab } from './PrincipalNoticesTab';
import { PrincipalOverviewTab } from './PrincipalOverviewTab';
import { PrincipalProfileTab } from './PrincipalProfileTab';

type PrincipalTab = 'OVERVIEW' | 'NOTICES' | 'APPROVALS' | 'PROFILE';

export function PrincipalPortal({
  principal,
  onSignOut,
  onNotify,
}: {
  principal: UserAccount;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [tab, setTab] = useState<PrincipalTab>('OVERVIEW');
  const [students, setStudents] = useState<UserAccount[]>([]);
  const [teachers, setTeachers] = useState<UserAccount[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [homework, setHomework] = useState<Homework[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [examMarks, setExamMarks] = useState<ExamMark[]>([]);
  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [queries, setQueries] = useState<ParentQuery[]>([]);
  const [routines, setRoutines] = useState<ClassRoutine[]>([]);
  const [classSheets, setClassSheets] = useState<ClassSheetConfig[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [academics, setAcademics] = useState<AcademicSettings>({});
  const [integrations, setIntegrations] = useState<IntegrationSettings>({});
  const [slipUser, setSlipUser] = useState<UserAccount | null>(null);

  useEffect(() => {
    const unsubs = [
      subscribeUsers('STUDENT', setStudents),
      subscribeUsers('TEACHER', setTeachers),
      subscribeNotices(setNotices),
      subscribeHomework(setHomework),
      subscribeAttendance(setAttendance),
      subscribeExamMarks(setExamMarks),
      subscribeFees(setFees),
      subscribeAdmissions(setAdmissions),
      subscribeQueries(setQueries),
      subscribeClassRoutines(setRoutines),
      subscribeClassSheets(setClassSheets),
      subscribeHolidays(setHolidays),
      subscribeAcademicSettings(setAcademics),
      subscribeIntegrationSettings(setIntegrations),
    ];
    return () => unsubs.forEach((u) => u());
  }, []);

  useEffect(() => {
    const onNativeBack = (e: Event) => {
      if (slipUser) {
        e.preventDefault();
        setSlipUser(null);
      } else if (tab !== 'OVERVIEW') {
        e.preventDefault();
        setTab('OVERVIEW');
      }
    };
    window.addEventListener('creane:android-back', onNativeBack);
    return () => window.removeEventListener('creane:android-back', onNativeBack);
  }, [slipUser, tab]);

  const classSections = useMemo(() => getActiveClassSections(academics), [academics]);

  const pendingApprovals = useMemo(() => {
    const adm = admissions.filter((a) => a.status === 'PENDING').length;
    const esc = queries.filter((q) => q.escalatedToPrincipal && q.status !== 'RESOLVED').length;
    return adm + esc;
  }, [admissions, queries]);

  const navItems: NavTabItem<PrincipalTab>[] = [
    { key: 'OVERVIEW', label: 'Overview', icon: LayoutDashboard },
    { key: 'NOTICES', label: 'Notices', icon: Megaphone },
    { key: 'APPROVALS', label: 'Approvals', icon: CheckSquare, badgeCount: pendingApprovals || undefined },
    { key: 'PROFILE', label: 'Profile', icon: UserCircle2 },
  ];

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col safe-top">
      <header className="sticky top-0 z-30 frosted-header">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-[68px] flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#6B7280] leading-none">Principal Office</p>
            <h1 className="text-base sm:text-lg font-bold text-[#111827] truncate mt-1 leading-none">
              {principal.fullName}
            </h1>
          </div>

          <DesktopTopPillNav
            items={navItems}
            activeKey={tab}
            onSelect={setTab}
            layoutId="principal-desktop-nav"
          />

          <span className="px-3 py-1.5 rounded-full bg-white border border-black/[0.06] text-xs font-mono font-bold text-[#312E81] shrink-0">
            {principal.loginId}
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6">
        {tab === 'OVERVIEW' && (
          <PrincipalOverviewTab
            principal={principal}
            classSections={classSections}
            students={students}
            teachers={teachers}
            attendance={attendance}
            examMarks={examMarks}
            fees={fees}
            queries={queries}
            admissions={admissions}
            homework={homework}
            routines={routines}
            classSheets={classSheets}
            integrations={integrations}
            onNotify={onNotify}
          />
        )}

        {tab === 'NOTICES' && (
          <PrincipalNoticesTab
            principal={principal}
            classSections={classSections}
            notices={notices}
            onNotify={onNotify}
          />
        )}

        {tab === 'APPROVALS' && (
          <PrincipalApprovalsTab
            principal={principal}
            admissions={admissions}
            examMarks={examMarks}
            academics={academics}
            queries={queries}
            fees={fees}
            integrations={integrations}
            onCreatedStudentSlip={setSlipUser}
            onNotify={onNotify}
          />
        )}

        {tab === 'PROFILE' && (
          <PrincipalProfileTab
            principal={principal}
            holidays={holidays}
            onSignOut={onSignOut}
            onNotify={onNotify}
          />
        )}
      </main>

      <SchoolFooter hasBottomDock />
      <MobileBottomDock items={navItems} activeKey={tab} onSelect={setTab} layoutId="principal-mobile-dock" />

      <WhatsAppSlipModal
        user={slipUser}
        onClose={() => setSlipUser(null)}
        onCopied={() => onNotify('success', 'Student login slip copied.')}
      />
    </div>
  );
}
