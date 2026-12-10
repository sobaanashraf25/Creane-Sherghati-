import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  IndianRupee,
  Megaphone,
  Paperclip,
  Pin,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createFeeRecord,
  createNotice,
  createOrUpdateUserAccount,
  deleteFeeRecord,
  deleteNotice,
  generatePin,
  generateRollNumber,
  markFeePaid,
  updateAdmissionDecision,
  updateNotice,
  uploadNoticeFile,
} from '../../lib/firestoreService';
import { computeExpiryDate, generateFeeReceiptPdf } from '../../lib/pdfAndWhatsApp';
import { downloadAttachmentFile } from '../../lib/platform';
import {
  SUPER_ADMIN_EMAIL,
  type Admission,
  type FeeRecord,
  type IntegrationSettings,
  type Notice,
  type NoticeExpiryPreset,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function AdminNoticesFeesSection({
  classSections,
  students,
  notices,
  fees,
  admissions,
  integrations,
  onOpenSlip,
  onNotify,
}: {
  classSections: string[];
  students: UserAccount[];
  notices: Notice[];
  fees: FeeRecord[];
  admissions: Admission[];
  integrations: IntegrationSettings;
  onOpenSlip: (user: UserAccount) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  // Notice composer
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [targetClass, setTargetClass] = useState('ALL');
  const [expiry, setExpiry] = useState<NoticeExpiryPreset>('7d');
  const [pinned, setPinned] = useState(true);
  const [noticeFile, setNoticeFile] = useState<File | null>(null);

  // Fee bill composer
  const [feeTargetClass, setFeeTargetClass] = useState(classSections[0] || '1-A');
  const [feeTerm, setFeeTerm] = useState('Quarter 1 Tuition (2026-27)');
  const [feeAmount, setFeeAmount] = useState('1500');
  const [busy, setBusy] = useState(false);

  const handlePublishNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      let attachmentUrl = '';
      let attachmentName = '';
      let attachmentType = '';
      if (noticeFile) {
        const uploaded = await uploadNoticeFile(noticeFile);
        attachmentUrl = uploaded.url;
        attachmentName = uploaded.name;
        attachmentType = uploaded.type;
      }
      await createNotice({
        title: title.trim(),
        body: body.trim(),
        targetClass,
        expiryPreset: expiry,
        expiryDate: computeExpiryDate(expiry),
        pinned,
        attachmentUrl: attachmentUrl || undefined,
        attachmentName: attachmentName || undefined,
        attachmentType: attachmentType || undefined,
        authorId: SUPER_ADMIN_EMAIL,
        authorName: 'Super Admin',
        authorRole: 'SUPER_ADMIN',
        whatsappSent: false,
      });
      setTitle('');
      setBody('');
      setNoticeFile(null);
      onNotify('success', 'Notice published.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to publish notice.');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueClassFees = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(feeAmount);
    if (!feeTerm.trim() || Number.isNaN(amt) || amt <= 0) {
      onNotify('error', 'Enter a valid fee term and amount.');
      return;
    }
    const targetStudents = students.filter((s) => s.active && s.classSection === feeTargetClass);
    if (targetStudents.length === 0) {
      onNotify('error', `No active students in Class ${feeTargetClass}.`);
      return;
    }
    setBusy(true);
    try {
      await Promise.all(
        targetStudents.map((s) =>
          createFeeRecord({
            rollNo: s.loginId,
            studentName: s.fullName,
            classSection: feeTargetClass,
            term: feeTerm.trim(),
            amount: amt,
            status: 'PENDING',
          })
        )
      );
      onNotify('success', `Issued ₹${amt.toLocaleString('en-IN')} fee bill to ${targetStudents.length} students in Class ${feeTargetClass}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to issue fees.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveAdmission = async (adm: Admission) => {
    setBusy(true);
    try {
      const created = await createOrUpdateUserAccount({
        role: 'STUDENT',
        loginId: generateRollNumber(),
        pinOrPassword: generatePin(4),
        fullName: adm.studentName,
        classSection: adm.appliedClass,
        parentName: adm.parentName,
        parentWhatsApp: adm.parentWhatsApp,
        active: true,
        createdBy: SUPER_ADMIN_EMAIL,
      });
      await updateAdmissionDecision(adm.id, 'APPROVED', created.loginId);
      onOpenSlip(created);
      onNotify('success', `Approved ${adm.studentName} -> Roll ${created.loginId}`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to approve admission.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Notice Publisher */}
        <form onSubmit={handlePublishNotice} className="card-soft p-6 space-y-3.5">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#4F46E5]" />
            <h3 className="text-base font-bold text-[#111827]">Publish School Notice</h3>
          </div>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notice title"
            className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
          />
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Message…"
            className="w-full p-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={targetClass}
              onChange={(e) => setTargetClass(e.target.value)}
              className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold"
            >
              <option value="ALL">All Classes</option>
              {classSections.map((c) => (
                <option key={c} value={c}>
                  Class {c}
                </option>
              ))}
            </select>
            <select
              value={expiry}
              onChange={(e) => setExpiry(e.target.value as NoticeExpiryPreset)}
              className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-semibold"
            >
              <option value="24h">24 Hours</option>
              <option value="3d">3 Days</option>
              <option value="7d">7 Days</option>
              <option value="permanent">Permanent</option>
            </select>
          </div>
          <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-dashed border-black/15 cursor-pointer text-xs font-semibold text-[#4B5563]">
            <span className="inline-flex items-center gap-2 truncate">
              <Upload className="w-4 h-4 text-[#4F46E5] shrink-0" />
              <span className="truncate">
                {noticeFile ? noticeFile.name : 'Attach PDF or Image (optional)'}
              </span>
            </span>
            <input
              type="file"
              accept=".pdf,image/*,.doc,.docx"
              onChange={(e) => setNoticeFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>
          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827]">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="accent-[#312E81]"
              />
              <span>Pin to top</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="h-10 px-5 rounded-xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{busy ? 'Publishing…' : 'Publish'}</span>
            </button>
          </div>
        </form>

        {/* Class-Wide Fee Issuer */}
        <form onSubmit={handleIssueClassFees} className="card-soft p-6 space-y-3.5">
          <div className="flex items-center gap-2">
            <IndianRupee className="w-4 h-4 text-[#059669]" />
            <h3 className="text-base font-bold text-[#111827]">Issue Class Fee Bills</h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={feeTargetClass}
              onChange={(e) => setFeeTargetClass(e.target.value)}
              className="h-11 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold"
            >
              {classSections.map((c) => (
                <option key={c} value={c}>
                  Class {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              value={feeAmount}
              onChange={(e) => setFeeAmount(e.target.value)}
              placeholder="Amount ₹"
              className="h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm font-bold tabular-nums"
            />
          </div>
          <input
            type="text"
            value={feeTerm}
            onChange={(e) => setFeeTerm(e.target.value)}
            placeholder="Fee term / head"
            className="w-full h-11 px-4 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full h-11 rounded-2xl bg-[#059669] text-white text-xs font-bold"
          >
            Issue Fee Bills to Class {feeTargetClass}
          </button>
        </form>
      </div>

      {/* Pending Admissions */}
      {admissions.filter((a) => a.status === 'PENDING').length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-sm font-bold text-[#111827] px-1">Pending Admissions</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {admissions
              .filter((a) => a.status === 'PENDING')
              .map((adm) => (
                <div key={adm.id} className="card-soft p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[#111827]">
                      {adm.studentName} · Class {adm.appliedClass}
                    </p>
                    <p className="text-xs text-[#6B7280]">
                      {adm.appId} · {adm.parentName} ({adm.parentWhatsApp})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApproveAdmission(adm)}
                    className="px-3.5 py-2 rounded-xl bg-[#059669] text-white text-xs font-bold shrink-0"
                  >
                    Approve
                  </button>
                </div>
              ))}
          </div>
        </section>
      )}

      {/* Recent Notices + Recent Fee Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-[#111827] px-1">Active Notices ({notices.length})</h3>
          {notices.slice(0, 8).map((n) => (
            <div key={n.id} className="card-soft p-4 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827] truncate">{n.title}</p>
                <p className="text-[11px] text-[#6B7280] mt-0.5">
                  {n.targetClass === 'ALL' ? 'All Classes' : `Class ${n.targetClass}`} · {n.authorName}
                </p>
                {n.attachmentUrl && (
                  <button
                    type="button"
                    onClick={() => void downloadAttachmentFile(n.attachmentUrl!, n.attachmentName)}
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-[#4F46E5] hover:underline"
                  >
                    <Paperclip className="w-3 h-3" />
                    <span className="truncate max-w-[180px]">{n.attachmentName || 'Attachment'}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await updateNotice(n.id, { pinned: !n.pinned });
                      onNotify('info', n.pinned ? 'Notice unpinned.' : 'Notice pinned to top.');
                    } catch (err) {
                      onNotify('error', err instanceof Error ? err.message : 'Unable to update notice.');
                    }
                  }}
                  className={`p-1.5 rounded-lg ${n.pinned ? 'text-[#EA580C]' : 'text-[#9CA3AF]'}`}
                  aria-label="Pin"
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteNotice(n.id);
                      onNotify('info', 'Notice deleted.');
                    } catch (err) {
                      onNotify('error', err instanceof Error ? err.message : 'Unable to delete notice.');
                    }
                  }}
                  className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#E11D48]"
                  aria-label="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-[#111827] px-1">Recent Fees ({fees.length})</h3>
          {fees.slice(0, 10).map((f) => (
            <div key={f.id} className="card-soft p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#111827] truncate">
                  {f.studentName} ({f.classSection}) · ₹{f.amount.toLocaleString('en-IN')}
                </p>
                <p className="text-[11px] text-[#6B7280] truncate">{f.term}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <StatusBadge tone={f.status === 'PAID' ? 'emerald' : 'amber'} label={f.status} />
                {f.status === 'PENDING' ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await markFeePaid(f.id, 'CASH_COUNTER');
                        onNotify('success', `Marked fee paid for ${f.studentName}.`);
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Unable to update fee.');
                      }
                    }}
                    className="p-1.5 rounded-lg bg-[#ECFDF5] text-[#059669]"
                    aria-label="Mark paid"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await generateFeeReceiptPdf(f, integrations.upiVpa);
                        onNotify('success', 'Fee receipt PDF ready.');
                      } catch (err) {
                        onNotify('error', err instanceof Error ? err.message : 'Unable to export fee receipt.');
                      }
                    }}
                    className="p-1.5 rounded-lg bg-[#EEF2FF] text-[#312E81]"
                    aria-label="Download PDF"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await deleteFeeRecord(f.id);
                      onNotify('info', 'Fee record deleted.');
                    } catch (err) {
                      onNotify('error', err instanceof Error ? err.message : 'Unable to delete fee record.');
                    }
                  }}
                  className="p-1.5 rounded-lg text-[#9CA3AF] hover:text-[#E11D48]"
                  aria-label="Delete fee"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
