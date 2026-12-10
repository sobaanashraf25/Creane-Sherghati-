import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  CheckCircle2,
  Download,
  Lock,
  MessageCircle,
  Send,
  Unlock,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  appendAuditLog,
  createOrUpdateUserAccount,
  generatePin,
  generateRollNumber,
  saveAcademicSettings,
  updateAdmissionDecision,
  updateParentQuery,
} from '../../lib/firestoreService';
import { generateFeeReceiptPdf } from '../../lib/pdfAndWhatsApp';
import {
  EXAM_TERMS,
  type AcademicSettings,
  type Admission,
  type ExamMark,
  type FeeRecord,
  type IntegrationSettings,
  type ParentQuery,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

type SubTab = 'ADMISSIONS' | 'RESULTS' | 'QUERIES_FEES';

export function PrincipalApprovalsTab({
  principal,
  admissions,
  examMarks,
  academics,
  queries,
  fees,
  integrations,
  onCreatedStudentSlip,
  onNotify,
}: {
  principal: UserAccount;
  admissions: Admission[];
  examMarks: ExamMark[];
  academics: AcademicSettings;
  queries: ParentQuery[];
  fees: FeeRecord[];
  integrations: IntegrationSettings;
  onCreatedStudentSlip: (user: UserAccount) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [sub, setSub] = useState<SubTab>('ADMISSIONS');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const publishedTerms = academics.publishedTerms || [];
  const lockedTerms = academics.lockedTerms || [];

  const handleApproveAdmission = async (adm: Admission) => {
    setBusyId(adm.id);
    try {
      const roll = generateRollNumber();
      const pin = generatePin(4);
      const created = await createOrUpdateUserAccount({
        role: 'STUDENT',
        loginId: roll,
        pinOrPassword: pin,
        fullName: adm.studentName,
        classSection: adm.appliedClass,
        parentName: adm.parentName,
        parentWhatsApp: adm.parentWhatsApp,
        active: true,
        createdBy: principal.loginId,
      });
      await updateAdmissionDecision(adm.id, 'APPROVED', created.loginId);
      await appendAuditLog({
        action: 'PRINCIPAL_APPROVE_ADMISSION',
        actorId: principal.loginId,
        actorRole: 'PRINCIPAL',
        targetType: 'admission',
        targetId: adm.appId,
        summary: `Approved ${adm.studentName} (${adm.appId}) -> created Roll ${created.loginId}`,
      });
      onCreatedStudentSlip(created);
      onNotify('success', `Approved! Created Student ID ${created.loginId}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to approve admission.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectAdmission = async (adm: Admission) => {
    setBusyId(adm.id);
    try {
      await updateAdmissionDecision(adm.id, 'REJECTED');
      onNotify('info', `Rejected application ${adm.appId}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to reject.');
    } finally {
      setBusyId(null);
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
          ? `Locked ${term} marks editing.`
          : `Unlocked ${term} marks editing.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update term setting.');
    }
  };

  const handleReplyQuery = async (q: ParentQuery) => {
    const text = (replyDrafts[q.id] || '').trim();
    if (!text) return;
    setBusyId(q.id);
    try {
      await updateParentQuery(q.id, {
        messages: [
          ...q.messages,
          {
            senderRole: 'PRINCIPAL',
            senderName: `Principal ${principal.fullName}`,
            text,
            sentAt: new Date().toISOString(),
          },
        ],
      });
      setReplyDrafts((p) => ({ ...p, [q.id]: '' }));
      onNotify('success', 'Principal reply sent.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="p-1.5 rounded-2xl bg-[#F3F2EE] inline-grid grid-cols-3 gap-1 w-full sm:w-auto">
        {([
          { key: 'ADMISSIONS', label: 'Admissions', icon: UserCheck },
          { key: 'RESULTS', label: 'Report Cards', icon: Award },
          { key: 'QUERIES_FEES', label: 'Queries & Fees', icon: MessageCircle },
        ] as const).map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSub(item.key)}
              className={`relative px-3 sm:px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                sub === item.key ? 'text-[#111827]' : 'text-[#6B7280]'
              }`}
            >
              {sub === item.key && (
                <motion.span layoutId="prn-app-seg" className="absolute inset-0 rounded-xl bg-white shadow-xs" />
              )}
              <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      {sub === 'ADMISSIONS' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {admissions.length === 0 ? (
            <div className="card-soft p-8 text-center text-xs text-[#6B7280] md:col-span-2">
              No admission applications submitted yet.
            </div>
          ) : (
            admissions.map((adm) => (
              <div key={adm.id} className="card-soft p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono text-[#6B7280]">{adm.appId}</p>
                    <h4 className="text-base font-bold text-[#111827]">{adm.studentName}</h4>
                    <p className="text-xs text-[#4B5563] mt-0.5">
                      Class {adm.appliedClass} · Parent: {adm.parentName} ({adm.parentWhatsApp})
                    </p>
                  </div>
                  <StatusBadge
                    tone={adm.status === 'APPROVED' ? 'emerald' : adm.status === 'REJECTED' ? 'rose' : 'amber'}
                    label={adm.status}
                  />
                </div>
                {adm.status === 'PENDING' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === adm.id}
                      onClick={() => void handleApproveAdmission(adm)}
                      className="flex-1 h-10 rounded-xl bg-[#059669] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Approve & Create ID</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === adm.id}
                      onClick={() => void handleRejectAdmission(adm)}
                      className="h-10 px-4 rounded-xl bg-[#FFF1F2] text-[#E11D48] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {sub === 'RESULTS' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {EXAM_TERMS.map((term) => {
            const termMarks = examMarks.filter((m) => m.term === term);
            const passed = termMarks.filter(
              (m) =>
                m.maths >= 33 &&
                m.science >= 33 &&
                m.english >= 33 &&
                m.hindi >= 33 &&
                m.socialStudies >= 33
            ).length;
            const passPct = termMarks.length > 0 ? Math.round((passed / termMarks.length) * 100) : 0;
            const isPublished = publishedTerms.includes(term);
            const isLocked = lockedTerms.includes(term);

            return (
              <div key={term} className="card-soft p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-[#111827]">{term}</h4>
                    <p className="text-xs text-[#6B7280] tabular-nums mt-0.5">
                      {termMarks.length} student sheets · {termMarks.length > 0 ? `${passPct}% Pass Rate` : 'No marks yet'}
                    </p>
                  </div>
                  <StatusBadge tone={isPublished ? 'emerald' : 'neutral'} label={isPublished ? 'Published' : 'Draft'} />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleTermSetting(term, 'publishedTerms')}
                    className={`flex-1 h-10 rounded-xl text-xs font-bold ${
                      isPublished ? 'bg-[#FFF1F2] text-[#E11D48]' : 'bg-[#312E81] text-white'
                    }`}
                  >
                    {isPublished ? 'Unpublish Results' : 'Publish Report Cards'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleTermSetting(term, 'lockedTerms')}
                    className="h-10 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold text-[#111827] inline-flex items-center gap-1.5"
                  >
                    {isLocked ? <Lock className="w-3.5 h-3.5 text-[#EA580C]" /> : <Unlock className="w-3.5 h-3.5" />}
                    <span>{isLocked ? 'Locked' : 'Lock'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {sub === 'QUERIES_FEES' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#111827] px-1">
              Parent Queries ({queries.length})
            </h3>
            {queries.length === 0 ? (
              <div className="card-soft p-6 text-xs text-[#6B7280]">No parent queries.</div>
            ) : (
              queries.slice(0, 12).map((q) => (
                <div key={q.id} className="card-soft p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-[#111827]">{q.subject}</p>
                      <p className="text-xs text-[#6B7280]">
                        {q.studentName} · Class {q.classSection} (Roll {q.rollNo})
                      </p>
                    </div>
                    <StatusBadge
                      tone={q.status === 'RESOLVED' ? 'emerald' : q.escalatedToPrincipal ? 'amber' : 'indigo'}
                      label={q.escalatedToPrincipal ? 'Escalated' : q.status}
                    />
                  </div>
                  <div className="space-y-1.5 max-h-32 overflow-y-auto p-3 rounded-xl bg-[#FAF9F6]">
                    {q.messages.map((m, i) => (
                      <p key={`${m.sentAt}_${i}`} className="text-xs text-[#374151]">
                        <span className="font-bold text-[#312E81]">{m.senderName}: </span>
                        {m.text}
                      </p>
                    ))}
                  </div>
                  {q.status !== 'RESOLVED' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={replyDrafts[q.id] || ''}
                        onChange={(e) => setReplyDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                        placeholder="Reply as Principal…"
                        className="flex-1 h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
                      />
                      <button
                        type="button"
                        disabled={busyId === q.id}
                        onClick={() => void handleReplyQuery(q)}
                        className="h-10 px-3.5 rounded-xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateParentQuery(q.id, { status: 'RESOLVED' })}
                        className="h-10 px-3 rounded-xl bg-[#ECFDF5] text-[#059669] text-xs font-bold"
                      >
                        Resolve
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#111827] px-1">
              Recent Fee Ledger ({fees.length})
            </h3>
            {fees.length === 0 ? (
              <div className="card-soft p-6 text-xs text-[#6B7280]">No fee records yet.</div>
            ) : (
              fees.slice(0, 12).map((fee) => (
                <div key={fee.id} className="card-soft p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">
                      {fee.studentName}{' '}
                      <span className="text-xs font-mono text-[#6B7280]">({fee.classSection})</span>
                    </p>
                    <p className="text-xs text-[#6B7280] tabular-nums">
                      {fee.term} · ₹{Number(fee.amount || 0).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge tone={fee.status === 'PAID' ? 'emerald' : 'amber'} label={fee.status} />
                    {fee.status === 'PAID' && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await generateFeeReceiptPdf(fee, integrations.upiVpa);
                            onNotify('success', 'Fee receipt PDF ready.');
                          } catch (err) {
                            onNotify('error', err instanceof Error ? err.message : 'Unable to download receipt.');
                          }
                        }}
                        aria-label="Download fee receipt PDF"
                        className="p-2 rounded-xl bg-[#ECFDF5] text-[#059669]"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
