import { jsPDF } from 'jspdf';
import { shareOrDownloadPdfBlob } from './platform';
import {
  FOOTER_CREDIT,
  SCHOOL_CODE,
  SCHOOL_NAME,
  SCHOOL_SESSION,
  type ExamMark,
  type FeeRecord,
  type Notice,
  type NoticeExpiryPreset,
  type UserAccount,
} from '../types/school';

export function normalizePhoneForWhatsApp(raw?: string): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildWhatsAppHref(phone: string | undefined, message: string): string {
  const cleanPhone = normalizePhoneForWhatsApp(phone);
  const encoded = encodeURIComponent(message);
  return cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsAppLoginSlip(user: UserAccount): string {
  const roleLabel =
    user.role === 'PRINCIPAL'
      ? 'Principal'
      : user.role === 'TEACHER'
      ? 'Teacher'
      : 'Student / Parent';
  const lines = [
    `*${SCHOOL_NAME}*`,
    `School Code: ${SCHOOL_CODE} | Session: ${SCHOOL_SESSION}`,
    `--------------------------------`,
    `Official ${roleLabel} Portal Credentials`,
    `Name: ${user.fullName}`,
    user.classSection ? `Class / Section: ${user.classSection}` : '',
    user.subject ? `Subject: ${user.subject}` : '',
    user.assignedClasses?.length ? `Assigned Classes: ${user.assignedClasses.join(', ')}` : '',
    `Login ID: ${user.loginId}`,
    `Access PIN: ${user.pinOrPassword}`,
    `--------------------------------`,
    `Portal Link: ${typeof window !== 'undefined' ? window.location.origin : ''}`,
    `Keep your PIN confidential. — Administration`,
  ];
  return lines.filter(Boolean).join('\n');
}

export function buildNoticeWhatsAppText(notice: Notice): string {
  return [
    `*${SCHOOL_NAME} (${SCHOOL_CODE})*`,
    `Notice for: ${notice.targetClass === 'ALL' ? 'All Classes' : `Class ${notice.targetClass}`}`,
    `*${notice.title}*`,
    '',
    notice.body,
    '',
    `— ${notice.authorName} (${notice.authorRole})`,
  ].join('\n');
}

export function buildUpiIntentUrl(vpa: string, amount: number, rollNo: string, term: string): string {
  const safeVpa = (vpa || 'creaneschool@sbi').trim();
  const params = new URLSearchParams({
    pa: safeVpa,
    pn: SCHOOL_NAME,
    am: String(Number(amount || 0).toFixed(2)),
    cu: 'INR',
    tn: `${SCHOOL_CODE} Fee ${rollNo} ${term}`.slice(0, 60),
  });
  return `upi://pay?${params.toString()}`;
}

export function computeExpiryDate(preset: NoticeExpiryPreset): string {
  if (preset === 'permanent') return '';
  const now = Date.now();
  const hours = preset === '24h' ? 24 : preset === '3d' ? 72 : 168;
  return new Date(now + hours * 3600 * 1000).toISOString();
}

export function isNoticeExpired(notice: Notice): boolean {
  if (!notice.expiryDate) return false;
  const ts = Date.parse(notice.expiryDate);
  return !Number.isNaN(ts) && ts < Date.now();
}

export function getTodayIST(): string {
  const now = new Date();
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const istDate = new Date(now.getTime() + istOffsetMs);
  return istDate.toISOString().slice(0, 10);
}

export async function generateFeeReceiptPdf(
  fee: FeeRecord,
  upiVpa?: string
): Promise<'shared' | 'saved' | 'downloaded'> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = pdf.internal.pageSize.getWidth();

  // Header band
  pdf.setFillColor(15, 23, 42);
  pdf.rect(0, 0, w, 34, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(17);
  pdf.text(SCHOOL_NAME.toUpperCase(), 16, 15);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(`School Code: ${SCHOOL_CODE}   |   Academic Session: ${SCHOOL_SESSION}`, 16, 23);
  pdf.text('OFFICIAL FEE PAYMENT RECEIPT', w - 16, 15, { align: 'right' });
  pdf.text(`Receipt Ref: REC-${fee.id.slice(0, 8).toUpperCase()}`, w - 16, 23, { align: 'right' });

  // Body card
  pdf.setTextColor(15, 23, 42);
  pdf.setDrawColor(226, 232, 240);
  pdf.roundedRect(16, 44, w - 32, 118, 3, 3, 'S');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text('Student & Payment Details', 24, 55);

  const rows: [string, string][] = [
    ['Student Name', fee.studentName],
    ['Roll / Admission ID', fee.rollNo],
    ['Class / Section', fee.classSection],
    ['Fee Term / Head', fee.term],
    ['Amount Paid', `INR ${fee.amount.toLocaleString('en-IN')}.00`],
    ['Payment Status', fee.status],
    ['UPI Transaction / UTR ID', fee.upiTxnId || 'Recorded at School Counter'],
    ['Payee VPA', upiVpa || 'creaneschool@sbi'],
    ['Paid Date & Time', fee.paidAt ? new Date(fee.paidAt).toLocaleString('en-IN') : new Date().toLocaleString('en-IN')],
  ];

  let y = 66;
  pdf.setFontSize(10);
  for (const [label, value] of rows) {
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(100, 116, 139);
    pdf.text(label, 24, y);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(15, 23, 42);
    pdf.text(String(value), 86, y);
    pdf.setDrawColor(241, 245, 249);
    pdf.line(24, y + 3, w - 24, y + 3);
    y += 10;
  }

  // Stamp & Footer
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text('This is a computer-generated official receipt from Creane School, Sherghati.', 16, 178);
  pdf.line(w - 76, 198, w - 16, 198);
  pdf.text('Authorized Accounts Signatory', w - 46, 204, { align: 'center' });

  pdf.setFontSize(8.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`${SCHOOL_NAME} · ${SCHOOL_CODE} · ${FOOTER_CREDIT}`, w / 2, 282, { align: 'center' });

  const filename = `Creane_Fee_Receipt_${fee.rollNo}_${fee.term.replace(/\s+/g, '_')}.pdf`;
  const blob = pdf.output('blob');
  return shareOrDownloadPdfBlob(
    blob,
    filename,
    `${SCHOOL_NAME} Fee Receipt`,
    `Official fee receipt for ${fee.studentName} (Roll ${fee.rollNo}) — ${fee.term}`
  );
}

export async function generateReportCardPdf(
  student: Pick<UserAccount, 'fullName' | 'loginId' | 'classSection' | 'parentName'>,
  mark: ExamMark,
  isOfficial = true
): Promise<'shared' | 'saved' | 'downloaded'> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = pdf.internal.pageSize.getWidth();

  // Header band (Creane School Green)
  pdf.setFillColor(82, 166, 86);
  pdf.rect(0, 0, w, 38, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(SCHOOL_NAME.toUpperCase(), w / 2, 14, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(`School Code: ${SCHOOL_CODE}  ·  Academic Session: ${SCHOOL_SESSION}`, w / 2, 22, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(
    `${isOfficial ? 'OFFICIAL' : 'PROVISIONAL'} PROGRESS REPORT CARD — ${String(mark.term || 'TERM').toUpperCase()}`,
    w / 2,
    31,
    { align: 'center' }
  );

  // Student info box
  pdf.setDrawColor(203, 213, 225);
  pdf.roundedRect(16, 46, w - 32, 30, 2, 2, 'S');
  pdf.setTextColor(15, 23, 42);
  pdf.setFontSize(10);

  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(100, 116, 139);
  pdf.text('Student Name:', 22, 56);
  pdf.text('Roll / Admission ID:', 22, 66);
  pdf.text('Class / Section:', 118, 56);
  pdf.text('Parent / Guardian:', 118, 66);

  pdf.setFont('helvetica', 'bold');
  pdf.setTextColor(15, 23, 42);
  pdf.text(String(student.fullName || 'Student'), 56, 56);
  pdf.text(String(student.loginId || mark.rollNo || '—'), 56, 66);
  pdf.text(String(student.classSection || mark.classSection || '—'), 152, 56);
  pdf.text(String(student.parentName || 'Parent / Guardian'), 152, 66);

  // Subject marks table
  const subjects: [string, number][] = [
    ['Mathematics', Number(mark.maths) || 0],
    ['Science', Number(mark.science) || 0],
    ['English', Number(mark.english) || 0],
    ['Hindi', Number(mark.hindi) || 0],
    ['Social Studies', Number(mark.socialStudies) || 0],
  ];

  const total = subjects.reduce((acc, [, v]) => acc + v, 0);
  const pct = Number(((total / 500) * 100).toFixed(1));
  const grade =
    mark.grade ||
    (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 45 ? 'C' : pct >= 33 ? 'D' : 'E');
  const passed = subjects.every(([, v]) => v >= 33) && pct >= 33;

  let y = 88;
  pdf.setFillColor(245, 246, 248);
  pdf.rect(16, y, w - 32, 10, 'F');
  pdf.setDrawColor(203, 213, 225);
  pdf.rect(16, y, w - 32, 10, 'S');
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(9.5);
  pdf.setTextColor(15, 23, 42);
  pdf.text('Subject', 22, y + 6.5);
  pdf.text('Max Marks', 102, y + 6.5, { align: 'right' });
  pdf.text('Marks Obtained', 142, y + 6.5, { align: 'right' });
  pdf.text('Status', w - 22, y + 6.5, { align: 'right' });

  y += 10;
  pdf.setFont('helvetica', 'normal');
  for (const [subj, score] of subjects) {
    pdf.rect(16, y, w - 32, 11, 'S');
    pdf.setTextColor(15, 23, 42);
    pdf.text(subj, 22, y + 7);
    pdf.text('100', 102, y + 7, { align: 'right' });
    pdf.setFont('helvetica', 'bold');
    pdf.text(String(score), 142, y + 7, { align: 'right' });
    pdf.setTextColor(score >= 33 ? 52 : 225, score >= 33 ? 148 : 29, score >= 33 ? 58 : 72);
    pdf.text(score >= 33 ? 'PASS' : 'NEEDS WORK', w - 22, y + 7, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    y += 11;
  }

  // Summary bar
  y += 6;
  pdf.setFillColor(236, 247, 237);
  pdf.roundedRect(16, y, w - 32, 22, 2, 2, 'FD');
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10.5);
  pdf.text(`Grand Total: ${total} / 500`, 22, y + 9);
  pdf.text(`Percentage: ${pct.toFixed(1)}%`, 86, y + 9);
  pdf.text(`Grade: ${grade}`, 138, y + 9);
  pdf.setTextColor(passed ? 52 : 225, passed ? 148 : 29, passed ? 58 : 72);
  pdf.text(`Result: ${passed ? 'PROMOTED / PASS' : 'IMPROVEMENT REQUIRED'}`, 22, y + 17);

  // Remarks
  y += 32;
  pdf.setTextColor(15, 23, 42);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(10);
  pdf.text('Class Teacher Remarks:', 16, y);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(51, 65, 85);
  const remarkLines = pdf.splitTextToSize(
    mark.teacherRemarks || 'Consistent effort demonstrated across academic assessments.',
    w - 32
  );
  pdf.text(remarkLines, 16, y + 7);

  // Signatures
  const sigY = 248;
  pdf.setDrawColor(148, 163, 184);
  pdf.line(22, sigY, 72, sigY);
  pdf.line(w / 2 - 25, sigY, w / 2 + 25, sigY);
  pdf.line(w - 72, sigY, w - 22, sigY);
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text('Class Teacher', 47, sigY + 6, { align: 'center' });
  pdf.text('Exam Controller', w / 2, sigY + 6, { align: 'center' });
  pdf.text('Principal, Creane School', w - 47, sigY + 6, { align: 'center' });

  pdf.setFontSize(8.5);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`${SCHOOL_NAME} · ${SCHOOL_CODE} · ${FOOTER_CREDIT}`, w / 2, 282, { align: 'center' });

  const safeRoll = String(student.loginId || mark.rollNo || 'Student').replace(/[^a-zA-Z0-9_-]/g, '');
  const safeTerm = String(mark.term || 'Term').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const filename = `Creane_ReportCard_${safeRoll}_${safeTerm}.pdf`;
  const blob = pdf.output('blob');
  return shareOrDownloadPdfBlob(
    blob,
    filename,
    `${SCHOOL_NAME} Progress Report Card`,
    `${isOfficial ? 'Official' : 'Provisional'} ${mark.term} Report Card for ${student.fullName} (Roll ${student.loginId})`
  );
}

export async function generateStudentIdCardPdf(
  student: UserAccount
): Promise<'shared' | 'saved' | 'downloaded'> {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = pdf.internal.pageSize.getWidth();
  const cardW = 122;
  const cardH = 186;
  const cardX = (pageW - cardW) / 2;
  const cardY = 28;

  // Outer Card Border
  pdf.setFillColor(255, 255, 255);
  pdf.setDrawColor(82, 166, 86);
  pdf.setLineWidth(0.8);
  pdf.roundedRect(cardX, cardY, cardW, cardH, 6, 6, 'FD');

  // Creane Green Header Band
  pdf.setFillColor(82, 166, 86);
  pdf.roundedRect(cardX, cardY, cardW, 34, 6, 6, 'F');
  pdf.rect(cardX, cardY + 22, cardW, 12, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8.5);
  pdf.text(`STUDENT IDENTITY CARD  ·  SESSION ${SCHOOL_SESSION}`, pageW / 2, cardY + 11, {
    align: 'center',
  });
  pdf.setFontSize(15);
  pdf.text(SCHOOL_NAME.toUpperCase(), pageW / 2, cardY + 20, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(`School Code: ${SCHOOL_CODE}  ·  Sherghati, Bihar`, pageW / 2, cardY + 28, {
    align: 'center',
  });

  // Portrait Box (supports safe base64 JPEG/PNG student photo, fallback to crisp initials badge)
  const photoSize = 32;
  const photoX = (pageW - photoSize) / 2;
  const photoY = cardY + 42;
  pdf.setFillColor(236, 247, 237);
  pdf.setDrawColor(82, 166, 86);
  pdf.setLineWidth(0.6);
  pdf.roundedRect(photoX, photoY, photoSize, photoSize, 4, 4, 'FD');

  let photoRendered = false;
  if (student.photoUrl && /^data:image\/(jpeg|jpg|png);base64,/i.test(student.photoUrl)) {
    try {
      const fmt = student.photoUrl.toLowerCase().includes('image/png') ? 'PNG' : 'JPEG';
      pdf.addImage(student.photoUrl, fmt, photoX + 0.8, photoY + 0.8, photoSize - 1.6, photoSize - 1.6);
      photoRendered = true;
    } catch {
      photoRendered = false;
    }
  }
  if (!photoRendered) {
    const initials = student.fullName
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    pdf.setTextColor(82, 166, 86);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    pdf.text(initials || 'CS', pageW / 2, photoY + 19.5, { align: 'center' });
  }

  // Student Name & Class Badge
  pdf.setTextColor(17, 24, 39);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(student.fullName.toUpperCase(), pageW / 2, photoY + photoSize + 10, { align: 'center' });

  pdf.setTextColor(82, 166, 86);
  pdf.setFontSize(10);
  pdf.text(
    `Class ${student.classSection || '—'}   ·   Roll No. ${student.loginId}`,
    pageW / 2,
    photoY + photoSize + 17,
    { align: 'center' }
  );

  // Details Grid Box
  const boxX = cardX + 10;
  const boxY = photoY + photoSize + 24;
  const boxW = cardW - 20;
  pdf.setFillColor(245, 246, 248);
  pdf.setDrawColor(229, 231, 235);
  pdf.setLineWidth(0.3);
  pdf.roundedRect(boxX, boxY, boxW, 64, 3, 3, 'FD');

  const fullAddress = [student.address, student.city, student.pincode].filter(Boolean).join(', ');
  const detailRows: [string, string][] = [
    ['Admission No.', student.admissionNo || '—'],
    ["Father's Name", student.fatherName || student.parentName || '—'],
    ['Parent Contact', student.fatherPhone || student.parentWhatsApp || '—'],
    ['Date of Birth', student.dob || '—'],
    ['Blood Group', student.bloodGroup || '—'],
    ['Address', fullAddress || 'Sherghati, Gaya, Bihar'],
  ];

  let rowY = boxY + 9;
  for (const [label, value] of detailRows) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(107, 114, 128);
    pdf.text(label, boxX + 5, rowY);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(17, 24, 39);
    const wrapped = pdf.splitTextToSize(String(value), boxW - 42);
    pdf.text(wrapped.slice(0, 2), boxX + 38, rowY);
    rowY += wrapped.length > 1 ? 11.5 : 9.5;
  }

  // Verification Footer & Principal Sign
  const footerY = cardY + cardH - 16;
  pdf.setDrawColor(203, 213, 225);
  pdf.line(cardX + 12, footerY - 3, cardX + 54, footerY - 3);
  pdf.line(cardX + cardW - 54, footerY - 3, cardX + cardW - 12, footerY - 3);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.setTextColor(100, 116, 139);
  pdf.text(`ID Ref: ${SCHOOL_CODE}-${student.loginId}`, cardX + 33, footerY + 2, {
    align: 'center',
  });
  pdf.text('Principal Signature', cardX + cardW - 33, footerY + 2, { align: 'center' });

  pdf.setFontSize(8);
  pdf.setTextColor(148, 163, 184);
  pdf.text(`${SCHOOL_NAME} · ${SCHOOL_CODE} · ${FOOTER_CREDIT}`, pageW / 2, 282, {
    align: 'center',
  });

  const safeRoll = String(student.loginId || 'Student').replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `Creane_ID_Card_${safeRoll}.pdf`;
  const blob = pdf.output('blob');
  return shareOrDownloadPdfBlob(
    blob,
    filename,
    `${SCHOOL_NAME} Student ID Card`,
    `Official Digital Student ID Card for ${student.fullName} (Roll ${student.loginId}, Class ${student.classSection || '—'})`
  );
}
