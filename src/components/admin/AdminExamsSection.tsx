import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Save,
  Unlock,
} from 'lucide-react';
import {
  appendAuditLog,
  saveAcademicSettings,
  saveExamMarksBatch,
} from '../../lib/firestoreService';
import { generateReportCardPdf } from '../../lib/pdfAndWhatsApp';
import {
  EXAM_TERMS,
  SUPER_ADMIN_EMAIL,
  type AcademicSettings,
  type ExamMark,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

type MarksDraft = {
  maths: string;
  science: string;
  english: string;
  hindi: string;
  socialStudies: string;
  teacherRemarks: string;
};

export function AdminExamsSection({
  classSections,
  students,
  examMarks,
  academics,
  onNotify,
}: {
  classSections: string[];
  students: UserAccount[];
  examMarks: ExamMark[];
  academics: AcademicSettings;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [selectedClass, setSelectedClass] = useState<string>(classSections[0] || '10-A');
  const [selectedTerm, setSelectedTerm] = useState<string>(EXAM_TERMS[1]);
  const [drafts, setDrafts] = useState<Record<string, MarksDraft>>({});
  const [saving, setSaving] = useState(false);

  const publishedTerms = academics.publishedTerms || [];
  const lockedTerms = academics.lockedTerms || [];

  const effectiveClass = classSections.includes(selectedClass)
    ? selectedClass
    : classSections[0] || '';

  const classStudents = useMemo(
    () =>
      students
        .filter((s) => s.active && s.classSection === effectiveClass)
        .sort((a, b) => a.loginId.localeCompare(b.loginId)),
    [students, effectiveClass]
  );

  const existingByRoll = useMemo(() => {
    const map = new Map<string, ExamMark>();
    for (const m of examMarks) {
      if (m.term === selectedTerm) {
        map.set(m.rollNo.trim().toUpperCase(), m);
      }
    }
    return map;
  }, [examMarks, selectedTerm]);

  const getDraft = (rollNo: string): MarksDraft => {
    const key = `${selectedTerm}__${rollNo.trim().toUpperCase()}`;
    if (drafts[key]) return drafts[key];
    const ex = existingByRoll.get(rollNo.trim().toUpperCase());
    return {
      maths: ex ? String(ex.maths) : '',
      science: ex ? String(ex.science) : '',
      english: ex ? String(ex.english) : '',
      hindi: ex ? String(ex.hindi) : '',
      socialStudies: ex ? String(ex.socialStudies) : '',
      teacherRemarks: ex?.teacherRemarks || '',
    };
  };

  const setField = (rollNo: string, field: keyof MarksDraft, value: string) => {
    const key = `${selectedTerm}__${rollNo.trim().toUpperCase()}`;
    const current = getDraft(rollNo);
    setDrafts((prev) => ({
      ...prev,
      [key]: { ...current, [field]: value },
    }));
  };

  const handleSaveMarks = async (autoPublish: boolean) => {
    const entries: Omit<ExamMark, 'id' | 'total' | 'percentage' | 'grade'>[] = [];
    const now = new Date().toISOString();

    for (const stu of classStudents) {
      const d = getDraft(stu.loginId);
      const hasAny =
        d.maths !== '' ||
        d.science !== '' ||
        d.english !== '' ||
        d.hindi !== '' ||
        d.socialStudies !== '';
      if (!hasAny) continue;

      const clamp = (raw: string) => Math.max(0, Math.min(100, Number(raw) || 0));
      entries.push({
        term: selectedTerm,
        rollNo: stu.loginId.trim().toUpperCase(),
        studentName: stu.fullName,
        classSection: effectiveClass,
        maths: clamp(d.maths),
        science: clamp(d.science),
        english: clamp(d.english),
        hindi: clamp(d.hindi),
        socialStudies: clamp(d.socialStudies),
        teacherRemarks: d.teacherRemarks.trim(),
        updatedBy: SUPER_ADMIN_EMAIL,
        updatedAt: now,
      });
    }

    if (entries.length === 0) {
      onNotify('error', 'Enter marks for at least one student before saving.');
      return;
    }

    setSaving(true);
    try {
      await saveExamMarksBatch(entries);
      if (autoPublish && !publishedTerms.includes(selectedTerm)) {
        await saveAcademicSettings({ publishedTerms: [...publishedTerms, selectedTerm] });
      }
      await appendAuditLog({
        action: 'ADMIN_SAVE_EXAM_MARKS',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'examMarks',
        targetId: `${effectiveClass}_${selectedTerm}`,
        summary: `Saved ${entries.length} report card mark sheets for Class ${effectiveClass} (${selectedTerm})${autoPublish ? ' & published' : ''}`,
      });
      onNotify(
        'success',
        autoPublish
          ? `Saved ${entries.length} mark sheets & published ${selectedTerm} report cards!`
          : `Saved ${entries.length} mark sheets for Class ${effectiveClass}.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save exam marks.');
    } finally {
      setSaving(false);
    }
  };

  const toggleTermSetting = async (term: string, kind: 'publishedTerms' | 'lockedTerms') => {
    const current = kind === 'publishedTerms' ? publishedTerms : lockedTerms;
    const next = current.includes(term) ? current.filter((t) => t !== term) : [...current, term];
    try {
      await saveAcademicSettings({ [kind]: next });
      onNotify(
        'success',
        kind === 'publishedTerms'
          ? next.includes(term)
            ? `Published ${term} report cards to Student Portal.`
            : `Unpublished ${term}.`
          : next.includes(term)
          ? `Locked ${term} editing.`
          : `Unlocked ${term} editing.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update term setting.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Publish & Lock Controls */}
      <div className="card-soft p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Award className="w-5 h-5 text-[#52A656]" />
          <div>
            <h3 className="text-base font-bold text-[#111827]">Publish & Lock Report Card Terms</h3>
            <p className="text-xs text-[#6B7280]">
              Published terms appear as Official Report Cards in the Student Portal immediately.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {EXAM_TERMS.map((term) => {
            const count = examMarks.filter((m) => m.term === term).length;
            const isPub = publishedTerms.includes(term);
            const isLocked = lockedTerms.includes(term);
            return (
              <div
                key={term}
                className="p-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.05] flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#111827]">{term}</p>
                    <p className="text-xs text-[#6B7280] tabular-nums">{count} student sheets saved</p>
                  </div>
                  <StatusBadge tone={isPub ? 'emerald' : 'neutral'} label={isPub ? 'Published' : 'Draft'} />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleTermSetting(term, 'publishedTerms')}
                    className={`flex-1 h-9 rounded-xl text-xs font-bold ${
                      isPub ? 'bg-[#FFF1F2] text-[#E11D48]' : 'bg-[#52A656] text-white'
                    }`}
                  >
                    {isPub ? 'Unpublish' : 'Publish Official'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleTermSetting(term, 'lockedTerms')}
                    className="h-9 px-3 rounded-xl bg-white border border-black/[0.08] text-xs font-bold text-[#111827] inline-flex items-center gap-1"
                  >
                    {isLocked ? <Lock className="w-3.5 h-3.5 text-[#EA580C]" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>{isLocked ? 'Locked' : 'Lock'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Marks Entry Matrix */}
      <div className="card-soft p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#111827]">Enter / Edit Student Report Card Marks</h3>
            <p className="text-xs text-[#6B7280]">Out of 100 per subject · Saves directly to Firestore</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={effectiveClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold text-[#111827]"
            >
              {classSections.map((cs) => (
                <option key={cs} value={cs}>
                  Class {cs}
                </option>
              ))}
            </select>
            <select
              value={selectedTerm}
              onChange={(e) => setSelectedTerm(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold text-[#111827]"
            >
              {EXAM_TERMS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        {classStudents.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280] bg-[#FAF9F6] rounded-2xl">
            No active students in Class {effectiveClass}. Add students in the Student Directory first.
          </div>
        ) : (
          <div className="space-y-3">
            {classStudents.map((stu) => {
              const d = getDraft(stu.loginId);
              const existing = existingByRoll.get(stu.loginId.trim().toUpperCase());
              const nums = [d.maths, d.science, d.english, d.hindi, d.socialStudies].map((v) =>
                v === '' ? 0 : Math.max(0, Math.min(100, Number(v) || 0))
              );
              const total = nums.reduce((a, b) => a + b, 0);
              const pct = ((total / 500) * 100).toFixed(1);

              return (
                <div
                  key={stu.id}
                  className="p-4 rounded-2xl bg-[#FAF9F6] border border-black/[0.05] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">{stu.fullName}</p>
                      <p className="text-xs font-mono text-[#6B7280]">
                        Roll {stu.loginId} · Total: {total}/500 ({pct}%)
                      </p>
                    </div>
                    {existing && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await generateReportCardPdf(stu, existing, publishedTerms.includes(selectedTerm));
                            onNotify('success', `Report card PDF ready for ${stu.fullName}.`);
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'Unable to generate PDF.');
                          }
                        }}
                        className="h-9 px-3 rounded-xl bg-white border border-black/[0.08] text-xs font-bold text-[#52A656] inline-flex items-center gap-1.5 hover:bg-[#ECF7ED]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>PDF Preview</span>
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {([
                      ['maths', 'Maths'],
                      ['science', 'Science'],
                      ['english', 'English'],
                      ['hindi', 'Hindi'],
                      ['socialStudies', 'S. Studies'],
                    ] as const).map(([field, label]) => (
                      <label key={field} className="space-y-1">
                        <span className="text-[11px] font-semibold text-[#6B7280] block">{label}</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={d[field]}
                          onChange={(e) => setField(stu.loginId, field, e.target.value)}
                          placeholder="0-100"
                          className="w-full h-10 px-3 rounded-xl bg-white border border-black/[0.08] text-sm font-bold text-[#111827] tabular-nums"
                        />
                      </label>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={d.teacherRemarks}
                    onChange={(e) => setField(stu.loginId, 'teacherRemarks', e.target.value)}
                    placeholder="Class Teacher / Principal remarks (optional)"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-black/[0.08] text-xs text-[#111827]"
                  />
                </div>
              );
            })}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveMarks(false)}
                className="h-11 px-5 rounded-2xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Marks</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveMarks(true)}
                className="h-11 px-5 rounded-2xl bg-[#52A656] text-white text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                <span>Save & Publish Report Cards</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
