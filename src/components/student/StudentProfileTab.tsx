import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Briefcase,
  ChevronDown,
  Eye,
  EyeOff,
  Headphones,
  LogOut,
  Trophy,
  User,
} from 'lucide-react';
import {
  formatAadhaar,
  maskAadhaar,
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type AttendanceRecord,
  type ExamMark,
  type LeaveRequest,
  type UserAccount,
} from '../../types/school';
import type { StudentViewKey } from './StudentDrawerMenu';

function ProfileAccordionCard({
  title,
  icon: Icon,
  iconBg,
  iconColor,
  defaultOpen = false,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="ecare-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left"
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl ${iconBg} ${iconColor} flex items-center justify-center shrink-0`}
          >
            <Icon className="w-5 h-5" />
          </div>
          <span className="text-[15px] font-bold text-[#111827] truncate">{title}</span>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-[#6B7280] shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {open && (
        <div className="px-5 pb-5 pt-2 border-t border-black/[0.04]">{children}</div>
      )}
    </div>
  );
}

function DetailPair({
  label,
  value,
  isPhone = false,
  spanFull = false,
}: {
  label: string;
  value?: string;
  isPhone?: boolean;
  spanFull?: boolean;
}) {
  const display = value?.trim() || '—';
  return (
    <div className={`min-w-0 ${spanFull ? 'col-span-2' : ''}`}>
      <p className="text-[11px] font-medium text-[#6B7280]">{label}</p>
      {isPhone && value?.trim() ? (
        <a
          href={`tel:${value.replace(/\s+/g, '')}`}
          className="text-sm font-bold text-[#52A656] underline underline-offset-2 tabular-nums block truncate mt-0.5"
        >
          {display}
        </a>
      ) : (
        <p className={`text-sm font-bold text-[#111827] mt-0.5 ${spanFull ? 'break-words' : 'truncate'}`}>
          {display}
        </p>
      )}
    </div>
  );
}

export function StudentProfileTab({
  student,
  accountCount,
  attendance,
  leaves,
  examMarks,
  classTeacherName,
  onOpenManageAccounts,
  onNavigateView,
  onSignOut,
}: {
  student: UserAccount;
  accountCount: number;
  attendance: AttendanceRecord[];
  leaves: LeaveRequest[];
  examMarks: ExamMark[];
  classTeacherName?: string;
  onOpenManageAccounts: () => void;
  onNavigateView: (view: StudentViewKey) => void;
  onSignOut: () => void;
}) {
  const [showAadhaar, setShowAadhaar] = useState(false);

  const presentDays = attendance.filter((a) => a.status === 'PRESENT').length;
  const attendancePct =
    attendance.length > 0 ? Math.round((presentDays / attendance.length) * 100) : 100;

  const latestPct = useMemo(() => {
    if (examMarks.length === 0) return null;
    const latest = [...examMarks].sort((a, b) =>
      (b.updatedAt || '').localeCompare(a.updatedAt || '')
    )[0];
    const total =
      (Number(latest.maths) || 0) +
      (Number(latest.science) || 0) +
      (Number(latest.english) || 0) +
      (Number(latest.hindi) || 0) +
      (Number(latest.socialStudies) || 0);
    return Number(((total / 500) * 100).toFixed(1));
  }, [examMarks]);

  const [classNamePart, sectionPart] = (student.classSection || '—').split('-');
  const initials = student.fullName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const admissionDateText = student.admissionDate
    ? student.admissionDate
    : student.createdAt
    ? new Date(student.createdAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Session 2026–27';

  const fullAddress = [student.address, student.city, student.pincode]
    .filter((v) => v && v.trim())
    .join(', ');

  return (
    <div className="px-4 sm:px-6 lg:px-0 pt-5 space-y-5">
      {/* Centered Student Identity Hero */}
      <div className="ecare-card p-6 flex flex-col items-center text-center">
        {student.photoUrl ? (
          <img
            src={student.photoUrl}
            alt={student.fullName}
            referrerPolicy="no-referrer"
            className="w-22 h-22 rounded-full object-cover border-[3px] border-[#52A656] shadow-sm"
          />
        ) : (
          <div className="w-20 h-20 rounded-full bg-[#ECF7ED] border-2 border-[#52A656] text-[#52A656] font-extrabold text-2xl flex items-center justify-center shadow-xs">
            {initials}
          </div>
        )}
        <h1 className="text-lg font-extrabold text-[#111827] uppercase tracking-tight mt-3">
          {student.fullName}
        </h1>
        <p className="text-xs font-semibold text-[#6B7280] mt-1 tabular-nums">
          Class {student.classSection || '—'} · Roll {student.loginId} · {SCHOOL_NAME}
        </p>

        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          onClick={onOpenManageAccounts}
          className="mt-4 px-6 py-2.5 rounded-full border border-[#52A656] text-[#52A656] hover:bg-[#ECF7ED] text-xs font-bold transition-colors"
        >
          Manage accounts{accountCount > 1 ? ` (${accountCount})` : ''}
        </motion.button>

        {/* 3 Mini Stat Cards */}
        <div className="grid grid-cols-3 gap-2.5 w-full mt-5 pt-5 border-t border-black/[0.05]">
          <button
            type="button"
            onClick={() => onNavigateView('ATTENDANCE')}
            className="p-3 rounded-2xl bg-[#F5F6F8] hover:bg-[#ECF7ED] text-center transition-colors"
          >
            <p className="text-base font-extrabold text-[#52A656] tabular-nums">
              {attendancePct}%
            </p>
            <p className="text-[11px] font-semibold text-[#6B7280] mt-0.5">Attendance</p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('ATTENDANCE')}
            className="p-3 rounded-2xl bg-[#F5F6F8] hover:bg-[#ECF7ED] text-center transition-colors"
          >
            <p className="text-base font-extrabold text-[#111827] tabular-nums">{leaves.length}</p>
            <p className="text-[11px] font-semibold text-[#6B7280] mt-0.5">Leaves</p>
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('REPORT_CARD')}
            className="p-3 rounded-2xl bg-[#F5F6F8] hover:bg-[#ECF7ED] text-center transition-colors"
          >
            <p className="text-base font-extrabold text-[#4F46E5] tabular-nums">
              {latestPct !== null ? `${latestPct}%` : 'View'}
            </p>
            <p className="text-[11px] font-semibold text-[#6B7280] mt-0.5">Last Exam</p>
          </button>
        </div>
      </div>

      {/* Expandable White Accordion Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 items-start">
        <ProfileAccordionCard
          title="Academic Mapping"
          icon={Briefcase}
          iconBg="bg-[#E0F2FE]"
          iconColor="text-[#0284C7]"
          defaultOpen
        >
          <div className="grid grid-cols-2 gap-4 pt-2">
            <DetailPair label="Roll Number" value={student.loginId} />
            <DetailPair label="Admission No" value={student.admissionNo || '—'} />
            <DetailPair label="Class" value={classNamePart || '—'} />
            <DetailPair label="Section" value={sectionPart || 'A'} />
            <DetailPair label="Date of Admission" value={admissionDateText} />
            <DetailPair label="Academic Session" value={SCHOOL_SESSION} />
            <DetailPair label="Class Teacher" value={classTeacherName || 'Assigned Faculty'} />
            <DetailPair label="School Code" value={SCHOOL_CODE} />
          </div>
        </ProfileAccordionCard>

        <ProfileAccordionCard
          title="Personal Details"
          icon={Trophy}
          iconBg="bg-[#ECF7ED]"
          iconColor="text-[#52A656]"
          defaultOpen
        >
          <div className="grid grid-cols-2 gap-4 pt-2">
            <DetailPair label="Date of Birth" value={student.dob || '—'} />
            <DetailPair label="Gender" value={student.gender || '—'} />
            <DetailPair label="Religion" value={student.religion || '—'} />
            <DetailPair label="School Category" value={student.category || '—'} />
            <DetailPair label="Nationality" value={student.nationality || 'Indian'} />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#6B7280]">Aadhaar Number</p>
              {student.aadhaarNo ? (
                <div className="flex items-center gap-1.5 mt-0.5">
                  <p className="text-sm font-bold text-[#111827] font-mono tabular-nums truncate">
                    {showAadhaar ? formatAadhaar(student.aadhaarNo) : maskAadhaar(student.aadhaarNo)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAadhaar((v) => !v)}
                    aria-label={showAadhaar ? 'Hide Aadhaar' : 'Show Aadhaar'}
                    className="text-[#6B7280] hover:text-[#111827] p-0.5"
                  >
                    {showAadhaar ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ) : (
                <p className="text-sm font-bold text-[#111827] mt-0.5">—</p>
              )}
            </div>
            <DetailPair label="Residential Address" value={fullAddress || '—'} spanFull />
          </div>
        </ProfileAccordionCard>

        <ProfileAccordionCard
          title="Family"
          icon={User}
          iconBg="bg-[#EEF2FF]"
          iconColor="text-[#4F46E5]"
          defaultOpen
        >
          <div className="grid grid-cols-2 gap-4 pt-2">
            <DetailPair
              label="Father's Name"
              value={student.fatherName || student.parentName || '—'}
            />
            <DetailPair
              label="Father's Mobile"
              value={student.fatherPhone || student.parentWhatsApp}
              isPhone
            />
            <DetailPair label="Father's Occupation" value={student.fatherOccupation || '—'} />
            <DetailPair label="Mother's Name" value={student.motherName || '—'} />
            <DetailPair label="Mother's Mobile" value={student.motherPhone} isPhone />
            <DetailPair label="Mother's Occupation" value={student.motherOccupation || '—'} />
          </div>
        </ProfileAccordionCard>

        <ProfileAccordionCard
          title="Health & Medical"
          icon={Headphones}
          iconBg="bg-[#CCFBF1]"
          iconColor="text-[#0D9488]"
          defaultOpen
        >
          <div className="grid grid-cols-2 gap-4 pt-2">
            <DetailPair label="Blood Group" value={student.bloodGroup || '—'} />
            <DetailPair
              label="Emergency Contact"
              value={student.emergencyContact || student.fatherPhone || student.parentWhatsApp}
              isPhone
            />
            <DetailPair
              label="Allergies / Medical Notes"
              value={student.medicalNotes || 'No known medical conditions'}
              spanFull
            />
          </div>
        </ProfileAccordionCard>
      </div>

      {/* Preferences -> Logout Card */}
      <div className="space-y-2.5 pt-1">
        <p className="text-sm font-bold text-[#6B7280] px-1">Preferences</p>
        <motion.button
          type="button"
          whileTap={{ scale: 0.985 }}
          onClick={onSignOut}
          className="ecare-card w-full px-5 py-4 flex items-center gap-3.5 text-left hover:bg-[#FFF5F5] transition-colors"
        >
          <span className="w-10 h-10 rounded-xl bg-[#FEE2E2] text-[#EF4444] flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5" />
          </span>
          <span className="text-[15px] font-bold text-[#EF4444]">Logout</span>
        </motion.button>
      </div>
    </div>
  );
}
