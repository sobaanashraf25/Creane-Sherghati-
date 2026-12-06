import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Loader2,
  Printer,
  Sparkles,
} from 'lucide-react';
import { generateReportCardPdf } from '../../lib/pdfAndWhatsApp';
import { isNativeCapacitor } from '../../lib/platform';
import {
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type ExamMark,
  type UserAccount,
} from '../../types/school';

export function StudentReportCardView({
  student,
  examMarks,
  publishedTerms,
  onNotify,
}: {
  student: UserAccount;
  examMarks: ExamMark[];
  publishedTerms: string[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const sortedMarks = useMemo(
    () =>
      [...examMarks].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    [examMarks]
  );

  const [selectedMarkId, setSelectedMarkId] = useState<string>('');

  const activeMark = useMemo(() => {
    if (sortedMarks.length === 0) return null;
    return sortedMarks.find((m) => m.id === selectedMarkId) || sortedMarks[0];
  }, [sortedMarks, selectedMarkId]);

  if (sortedMarks.length === 0 || !activeMark) {
    return (
      <div className="ecare-card p-8 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-[#ECF7ED] text-[#52A656] flex items-center justify-center mx-auto">
          <Award className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-[#111827]">No Report Cards Uploaded Yet</h3>
        <p className="text-xs text-[#6B7280] max-w-sm mx-auto leading-relaxed">
          As soon as your Class Teacher or Administration enters your exam marks for Roll{' '}
          <span className="font-mono font-bold text-[#111827]">{student.loginId}</span>, your
          interactive report card and downloadable A4 PDF will appear right here.
        </p>
      </div>
    );
  }

  const isOfficial = publishedTerms.includes(activeMark.term);
  const subjects = [
    { name: 'Mathematics', score: Number(activeMark.maths) || 0, color: '#52A656' },
    { name: 'Science', score: Number(activeMark.science) || 0, color: '#3B82F6' },
    { name: 'English', score: Number(activeMark.english) || 0, color: '#8B5CF6' },
    { name: 'Hindi', score: Number(activeMark.hindi) || 0, color: '#F59E0B' },
    { name: 'Social Studies', score: Number(activeMark.socialStudies) || 0, color: '#EC4899' },
  ];
  const total = subjects.reduce((acc, s) => acc + s.score, 0);
  const pct = Number(((total / 500) * 100).toFixed(1));
  const grade =
    activeMark.grade ||
    (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 45 ? 'C' : pct >= 33 ? 'D' : 'E');
  const passed = subjects.every((s) => s.score >= 33) && pct >= 33;

  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const outcome = await generateReportCardPdf(student, activeMark, isOfficial);
      onNotify(
        'success',
        outcome === 'downloaded'
          ? `Report Card PDF downloaded for ${activeMark.term}.`
          : `Report Card PDF ready to save/open for ${activeMark.term}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to generate PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Term Picker Pills */}
      {sortedMarks.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 no-print">
          {sortedMarks.map((m) => {
            const active = m.id === activeMark.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMarkId(m.id)}
                className={`px-3.5 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-[#52A656] text-white shadow-xs'
                    : 'bg-white text-[#4B5563] border border-black/[0.06]'
                }`}
              >
                {m.term}
              </button>
            );
          })}
        </div>
      )}

      {/* Official / Printable Report Card Sheet */}
      <div className="ecare-card overflow-hidden">
        {/* School Banner */}
        <div className="bg-[#52A656] p-5 text-white">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-wider uppercase text-white/80">
                {SCHOOL_CODE} · SESSION {SCHOOL_SESSION}
              </p>
              <h3 className="text-lg font-extrabold mt-0.5">{SCHOOL_NAME}</h3>
              <p className="text-xs font-semibold text-white/90 mt-1">{activeMark.term}</p>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${
                isOfficial
                  ? 'bg-white text-[#3D8B41]'
                  : 'bg-[#FEF3C7] text-[#B45309]'
              }`}
            >
              {isOfficial ? (
                <>
                  <FileCheck2 className="w-3 h-3" />
                  <span>Official Published</span>
                </>
              ) : (
                <>
                  <Clock className="w-3 h-3" />
                  <span>Provisional Marks</span>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Student Details Row */}
        <div className="p-5 bg-[#FAFBFD] border-b border-black/[0.05] grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <p className="text-[11px] text-[#6B7280] font-medium">Student Name</p>
            <p className="text-xs font-bold text-[#111827] mt-0.5">{student.fullName}</p>
          </div>
          <div>
            <p className="text-[11px] text-[#6B7280] font-medium">Roll Number</p>
            <p className="text-xs font-bold font-mono text-[#111827] mt-0.5 tabular-nums">
              {student.loginId}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#6B7280] font-medium">Class & Section</p>
            <p className="text-xs font-bold text-[#111827] mt-0.5">
              {student.classSection || activeMark.classSection || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-[#6B7280] font-medium">Parent / Guardian</p>
            <p className="text-xs font-bold text-[#111827] mt-0.5 truncate">
              {student.parentName || '—'}
            </p>
          </div>
        </div>

        {/* Highlight Summary KPI Strip */}
        <div className="p-5 grid grid-cols-3 gap-3 border-b border-black/[0.05]">
          <div className="p-3 rounded-2xl bg-[#ECF7ED] text-center">
            <p className="text-[11px] font-semibold text-[#3D8B41]">Percentage</p>
            <p className="text-xl font-extrabold text-[#111827] tabular-nums mt-0.5">{pct}%</p>
          </div>
          <div className="p-3 rounded-2xl bg-[#F5F6F8] text-center">
            <p className="text-[11px] font-semibold text-[#6B7280]">Grand Total</p>
            <p className="text-xl font-extrabold text-[#111827] tabular-nums mt-0.5">
              {total}
              <span className="text-xs font-semibold text-[#6B7280]">/500</span>
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-[#EEF2FF] text-center">
            <p className="text-[11px] font-semibold text-[#4F46E5]">Grade</p>
            <p className="text-xl font-extrabold text-[#312E81] mt-0.5">{grade}</p>
          </div>
        </div>

        {/* Subject Breakdown */}
        <div className="p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-[#111827] uppercase tracking-wider">
              Subject Performance
            </h4>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                passed ? 'bg-[#ECF7ED] text-[#3D8B41]' : 'bg-[#FFF1F2] text-[#E11D48]'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{passed ? 'PASS / PROMOTED' : 'NEEDS IMPROVEMENT'}</span>
            </span>
          </div>

          <div className="space-y-3">
            {subjects.map((sub) => (
              <div key={sub.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#1F2937]">{sub.name}</span>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span className="font-extrabold text-[#111827]">{sub.score}</span>
                    <span className="text-[#9CA3AF]">/ 100</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                        sub.score >= 33
                          ? 'bg-[#ECF7ED] text-[#3D8B41]'
                          : 'bg-[#FFF1F2] text-[#E11D48]'
                      }`}
                    >
                      {sub.score >= 33 ? 'PASS' : 'LOW'}
                    </span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F1F3F5] overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.min(100, Math.max(0, sub.score))}%` }}
                    transition={{ duration: 0.55, ease: 'easeOut' }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: sub.score >= 33 ? sub.color : '#E11D48' }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Teacher Remarks */}
          <div className="mt-4 p-3.5 rounded-2xl bg-[#F5F6F8] flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-[#52A656] shrink-0 mt-0.5" />
            <div>
              <p className="text-[11px] font-bold text-[#4B5563]">Class Teacher Remarks</p>
              <p className="text-xs text-[#1F2937] mt-0.5 leading-relaxed">
                {activeMark.teacherRemarks ||
                  'Good effort and steady academic progress demonstrated this term.'}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className={`grid grid-cols-1 ${isNativeCapacitor() ? '' : 'sm:grid-cols-2'} gap-2.5 pt-2 no-print`}>
            <motion.button
              type="button"
              disabled={downloadingPdf}
              whileTap={{ scale: 0.98 }}
              onClick={() => void handleDownloadPdf()}
              className="h-11 rounded-full bg-[#52A656] hover:bg-[#46944A] text-white text-xs font-bold inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-60"
            >
              {downloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{downloadingPdf ? 'Preparing PDF…' : 'Download / Save Report Card PDF'}</span>
            </motion.button>
            {!isNativeCapacitor() && (
              <motion.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => window.print()}
                className="h-11 rounded-full bg-white border border-[#52A656] text-[#52A656] hover:bg-[#ECF7ED] text-xs font-bold inline-flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Print Report Card</span>
              </motion.button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
