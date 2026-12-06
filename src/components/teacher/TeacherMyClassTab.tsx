import React, { useState } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import {
  appendAuditLog,
  reviewLeaveRequest,
  updateParentQuery,
} from '../../lib/firestoreService';
import { buildWhatsAppHref } from '../../lib/pdfAndWhatsApp';
import {
  normalizeClassKey,
  type LeaveRequest,
  type ParentQuery,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

export function TeacherMyClassTab({
  teacher,
  activeClass,
  students,
  leaves,
  queries,
  onNotify,
}: {
  teacher: UserAccount;
  activeClass: string;
  students: UserAccount[];
  leaves: LeaveRequest[];
  queries: ParentQuery[];
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const classKey = normalizeClassKey(activeClass);
  const classStudents = students.filter(
    (s) => s.active && normalizeClassKey(s.classSection) === classKey
  );
  const classLeaves = leaves.filter((l) => normalizeClassKey(l.classSection) === classKey);
  const pendingLeaves = classLeaves.filter((l) => l.status === 'PENDING');
  const classQueries = queries.filter((q) => normalizeClassKey(q.classSection) === classKey);

  const handleLeaveDecision = async (leave: LeaveRequest, status: 'APPROVED' | 'REJECTED') => {
    setBusyId(leave.id);
    try {
      await reviewLeaveRequest(leave.id, status, `${teacher.fullName} (${teacher.loginId})`);
      await appendAuditLog({
        action: `LEAVE_${status}`,
        actorId: teacher.loginId,
        actorRole: 'TEACHER',
        targetType: 'leave',
        targetId: leave.id,
        summary: `${status} leave for ${leave.studentName} (${leave.rollNo})`,
      });
      onNotify('success', `Leave ${status.toLowerCase()} for ${leave.studentName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update leave.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReply = async (q: ParentQuery) => {
    const text = (replyDrafts[q.id] || '').trim();
    if (!text) return;
    setBusyId(q.id);
    try {
      await updateParentQuery(q.id, {
        messages: [
          ...q.messages,
          {
            senderRole: 'TEACHER',
            senderName: teacher.fullName,
            text,
            sentAt: new Date().toISOString(),
          },
        ],
      });
      setReplyDrafts((prev) => ({ ...prev, [q.id]: '' }));
      onNotify('success', 'Reply sent to parent.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to send reply.');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveQuery = async (q: ParentQuery) => {
    setBusyId(q.id);
    try {
      await updateParentQuery(q.id, { status: 'RESOLVED' });
      onNotify('info', 'Query marked resolved.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to update query.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Metric Row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card-soft p-4">
          <p className="text-[11px] font-semibold text-[#6B7280]">Students</p>
          <p className="text-2xl font-bold text-[#111827] tabular-nums mt-1">{classStudents.length}</p>
        </div>
        <div className="card-soft p-4">
          <p className="text-[11px] font-semibold text-[#6B7280]">Pending Leaves</p>
          <p className="text-2xl font-bold text-[#EA580C] tabular-nums mt-1">{pendingLeaves.length}</p>
        </div>
        <div className="card-soft p-4">
          <p className="text-[11px] font-semibold text-[#6B7280]">Open Queries</p>
          <p className="text-2xl font-bold text-[#4F46E5] tabular-nums mt-1">
            {classQueries.filter((q) => q.status !== 'RESOLVED').length}
          </p>
        </div>
      </div>

      {/* Pending Leaves */}
      {classLeaves.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-sm font-bold text-[#111827] px-1">Leave Requests · Class {activeClass}</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {classLeaves.slice(0, 8).map((lv) => (
              <div key={lv.id} className="card-soft p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[#111827]">
                      {lv.studentName}{' '}
                      <span className="text-xs font-mono text-[#6B7280]">({lv.rollNo})</span>
                    </p>
                    <p className="text-xs text-[#6B7280] tabular-nums mt-0.5">
                      {lv.fromDate} {lv.toDate !== lv.fromDate ? `→ ${lv.toDate}` : ''}
                    </p>
                  </div>
                  <StatusBadge
                    tone={lv.status === 'APPROVED' ? 'emerald' : lv.status === 'REJECTED' ? 'rose' : 'amber'}
                    label={lv.status}
                  />
                </div>
                <p className="text-xs text-[#4B5563] leading-relaxed">{lv.reason}</p>
                {lv.status === 'PENDING' && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === lv.id}
                      onClick={() => void handleLeaveDecision(lv, 'APPROVED')}
                      className="flex-1 h-10 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#059669] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === lv.id}
                      onClick={() => void handleLeaveDecision(lv, 'REJECTED')}
                      className="flex-1 h-10 rounded-xl bg-[#FFF1F2] hover:bg-[#FFE4E6] text-[#E11D48] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Parent Queries */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 px-1">
          <MessageCircle className="w-4 h-4 text-[#4F46E5]" />
          <h3 className="text-sm font-bold text-[#111827]">Parent Queries · Class {activeClass}</h3>
        </div>
        {classQueries.length === 0 ? (
          <div className="card-soft p-6 text-center text-xs text-[#6B7280]">
            No parent messages for Class {activeClass} right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {classQueries.slice(0, 10).map((q) => (
              <div key={q.id} className="card-soft p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#111827] truncate">{q.subject}</p>
                    <p className="text-xs text-[#6B7280] tabular-nums">
                      {q.studentName} · Roll {q.rollNo}
                    </p>
                  </div>
                  <StatusBadge
                    tone={q.status === 'RESOLVED' ? 'emerald' : q.escalatedToPrincipal ? 'amber' : 'indigo'}
                    label={q.escalatedToPrincipal ? 'Escalated' : q.status}
                  />
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto p-3 rounded-2xl bg-[#FAF9F6]">
                  {q.messages.map((m, i) => (
                    <div key={`${m.sentAt}_${i}`} className="text-xs">
                      <span className="font-bold text-[#312E81]">{m.senderName}: </span>
                      <span className="text-[#374151]">{m.text}</span>
                    </div>
                  ))}
                </div>
                {q.status !== 'RESOLVED' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyDrafts[q.id] || ''}
                      onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Write a reply…"
                      className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs text-[#111827]"
                    />
                    <button
                      type="button"
                      disabled={busyId === q.id}
                      onClick={() => void handleSendReply(q)}
                      className="h-10 px-3.5 rounded-xl bg-[#312E81] text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Reply</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === q.id}
                      onClick={() => void handleResolveQuery(q)}
                      className="h-10 px-3 rounded-xl bg-[#ECFDF5] text-[#059669] text-xs font-bold"
                    >
                      Done
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Class Roster */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 px-1">
          <Users className="w-4 h-4 text-[#4F46E5]" />
          <h3 className="text-sm font-bold text-[#111827]">
            Class {activeClass} Students ({classStudents.length})
          </h3>
        </div>
        {classStudents.length === 0 ? (
          <div className="card-soft p-6 text-center text-xs text-[#6B7280]">
            No active students enrolled in Class {activeClass} yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {classStudents.map((stu) => (
              <div key={stu.id} className="card-soft p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#111827] truncate">{stu.fullName}</p>
                  <p className="text-xs text-[#6B7280] font-mono tabular-nums truncate">
                    Roll {stu.loginId} · {stu.fatherName || stu.parentName || 'Parent'}
                  </p>
                  {(stu.dob || stu.bloodGroup) && (
                    <p className="text-[11px] text-[#9CA3AF] tabular-nums truncate mt-0.5">
                      {stu.dob ? `DOB: ${stu.dob}` : ''}
                      {stu.dob && stu.bloodGroup ? ' · ' : ''}
                      {stu.bloodGroup ? `Blood: ${stu.bloodGroup}` : ''}
                    </p>
                  )}
                </div>
                {teacher.permissions?.canSendWhatsApp && stu.parentWhatsApp && (
                  <a
                    href={buildWhatsAppHref(
                      stu.parentWhatsApp,
                      `Hello ${stu.parentName || 'Parent'}, update regarding ${stu.fullName} (Class ${activeClass}) from ${teacher.fullName}.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-[#ECFDF5] text-[#059669] text-xs font-bold whitespace-nowrap shrink-0"
                  >
                    WhatsApp
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
