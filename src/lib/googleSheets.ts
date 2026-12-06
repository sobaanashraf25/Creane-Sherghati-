import {
  getIsolatedClassTabs,
  maskAadhaar,
  normalizeClassKey,
  type AttendanceRecord,
  type ClassSheetConfig,
  type ExamMark,
  type UserAccount,
} from '../types/school';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface SpreadsheetMetadata {
  title: string;
  sheets: string[];
}

export const ATTENDANCE_HEADERS = [
  'Date',
  'RollNo',
  'StudentName',
  'Class',
  'ParentWhatsApp',
  'Status',
  'AlertSent',
];

export const EXAM_MARKS_HEADERS = [
  'RollNo',
  'StudentName',
  'Class',
  'Term',
  'Maths',
  'Science',
  'English',
  'Hindi',
  'SocialStudies',
  'Total',
  'Percentage',
  'Grade',
  'TeacherRemarks',
];

export const STUDENT_ROSTER_HEADERS = [
  'RollNo',
  'AdmissionNo',
  'StudentName',
  'Class',
  'DOB',
  'Gender',
  'BloodGroup',
  'FatherName',
  'FatherPhone',
  'MotherName',
  'MotherPhone',
  'AadhaarMasked',
  'Address',
  'City',
  'Pincode',
  'Status',
];

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel/Google Sheets) on text cells.
 */
export function sanitizeSheetString(val: unknown): string {
  const str = String(val ?? '').trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(val: unknown): string {
  const safe = typeof val === 'number' ? String(val) : sanitizeSheetString(val);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Triggers a clean, formula-safe RFC-4180 CSV download on mobile and desktop browsers.
 */
export function downloadClassSheetCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const safeFilename = filename.replace(/[^a-zA-Z0-9._\-]/g, '_');
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${csvLines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename.endsWith('.csv') ? safeFilename : `${safeFilename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Extracts a clean Google Spreadsheet ID from either a full Google Sheets URL
 * (e.g. https://docs.google.com/spreadsheets/d/1abc.../edit) or a raw ID.
 */
export function extractSpreadsheetId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return trimmed.replace(/[^a-zA-Z0-9-_]/g, '');
}

/**
 * Resolves the exact isolated sheet target for a class section so no two classes ever overwrite each other.
 */
export function resolveClassSheetTarget(
  classSection: string,
  classSheetConfig?: ClassSheetConfig,
  masterSheetId?: string
): {
  classSection: string;
  spreadsheetId: string;
  isDedicatedSheet: boolean;
  attendanceTab: string;
  examMarksTab: string;
  studentRosterTab: string;
} {
  const cleanClass = normalizeClassKey(classSection);
  const isolatedDefaults = getIsolatedClassTabs(cleanClass);
  const dedicatedId = extractSpreadsheetId(classSheetConfig?.googleSheetId || '');
  const fallbackMasterId = extractSpreadsheetId(masterSheetId || '');
  const spreadsheetId = dedicatedId || fallbackMasterId;

  return {
    classSection: cleanClass,
    spreadsheetId,
    isDedicatedSheet: Boolean(dedicatedId),
    attendanceTab: classSheetConfig?.attendanceTab?.trim() || isolatedDefaults.attendanceTab,
    examMarksTab: classSheetConfig?.examMarksTab?.trim() || isolatedDefaults.examMarksTab,
    studentRosterTab: classSheetConfig?.studentRosterTab?.trim() || isolatedDefaults.studentRosterTab,
  };
}

function quoteTab(tabName: string): string {
  const safe = (tabName || 'Sheet1').trim().replace(/'/g, "''");
  return `'${safe}'`;
}

async function sheetsFetch(url: string, accessToken: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    let detail = body.slice(0, 220);
    try {
      const parsed = JSON.parse(body) as { error?: { message?: string; status?: string } };
      if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      // keep raw snippet
    }
    if (res.status === 401) {
      throw new Error('Google Sheets session expired. Please click "Connect Google Sheets" again.');
    }
    if (res.status === 403) {
      throw new Error(
        `Google Sheets access denied (${detail}). Make sure your Google account has Editor access to this spreadsheet and that Google Sheets API is enabled.`
      );
    }
    if (res.status === 404) {
      throw new Error('Spreadsheet not found. Check that the Google Sheet URL or ID is correct.');
    }
    throw new Error(`Google Sheets API error (${res.status}): ${detail}`);
  }
  return res.json();
}

export async function createSchoolSpreadsheet(
  attendanceTab: string,
  examMarksTab: string,
  accessToken: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const attName = attendanceTab.trim() || 'Attendance';
  const marksName = examMarksTab.trim() || 'ExamMarks';

  const created = await sheetsFetch(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: 'Creane School Sherghati (CREANE01) — Master 2026-27' },
      sheets: [
        { properties: { title: attName } },
        { properties: { title: marksName } },
      ],
    }),
  });

  const spreadsheetId = String(created.spreadsheetId || '');
  const spreadsheetUrl = String(
    created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
  );

  await initializeSheetHeaders(spreadsheetId, attName, marksName, accessToken);
  return {
    spreadsheetId,
    spreadsheetUrl,
    title: created.properties?.title || 'Creane School Sherghati (CREANE01) — Master 2026-27',
  };
}

/**
 * Creates a completely separate, dedicated Google Spreadsheet for a single class section
 * with isolated Attendance, Exam Marks, and Student Roster tabs.
 */
export async function createDedicatedClassSpreadsheet(
  classSection: string,
  accessToken: string
): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  attendanceTab: string;
  examMarksTab: string;
  studentRosterTab: string;
}> {
  const cleanClass = normalizeClassKey(classSection);
  const tabs = getIsolatedClassTabs(cleanClass);
  const title = `Creane School Sherghati — Class ${cleanClass} (2026-27)`;

  const created = await sheetsFetch(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: tabs.attendanceTab } },
        { properties: { title: tabs.examMarksTab } },
        { properties: { title: tabs.studentRosterTab } },
      ],
    }),
  });

  const spreadsheetId = String(created.spreadsheetId || '');
  const spreadsheetUrl = String(
    created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`
  );

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: `${quoteTab(tabs.attendanceTab)}!A1:G1`, values: [ATTENDANCE_HEADERS] },
          { range: `${quoteTab(tabs.examMarksTab)}!A1:M1`, values: [EXAM_MARKS_HEADERS] },
          { range: `${quoteTab(tabs.studentRosterTab)}!A1:P1`, values: [STUDENT_ROSTER_HEADERS] },
        ],
      }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl,
    title,
    ...tabs,
  };
}

export async function fetchSpreadsheetMetadata(
  spreadsheetIdOrUrl: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  if (!spreadsheetId) throw new Error('Enter a valid Google Sheet ID or URL first.');
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties.title`,
    accessToken
  );
  return {
    title: data.properties?.title || 'Untitled Spreadsheet',
    sheets: (data.sheets || []).map((s: { properties?: { title?: string } }) => s.properties?.title || ''),
  };
}

async function ensureTabsExist(
  spreadsheetId: string,
  requiredTabs: string[],
  accessToken: string
): Promise<void> {
  const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
  const missing = requiredTabs.filter((t) => t && !meta.sheets.includes(t));
  if (missing.length === 0) return;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: missing.map((title) => ({
          addSheet: { properties: { title } },
        })),
      }),
    }
  );
}

async function clearTabRange(
  spreadsheetId: string,
  tabName: string,
  endCol: string,
  accessToken: string
): Promise<void> {
  const range = encodeURIComponent(`${quoteTab(tabName)}!A1:${endCol}5000`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}:clear`,
    accessToken,
    { method: 'POST', body: '{}' }
  );
}

export async function initializeSheetHeaders(
  spreadsheetIdOrUrl: string,
  attendanceTab: string,
  examMarksTab: string,
  accessToken: string
): Promise<void> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  const attName = attendanceTab.trim() || 'Attendance';
  const marksName = examMarksTab.trim() || 'ExamMarks';

  await ensureTabsExist(spreadsheetId, [attName, marksName], accessToken);

  const rangeAtt = `${quoteTab(attName)}!A1:G1`;
  const rangeMarks = `${quoteTab(marksName)}!A1:M1`;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: rangeAtt, values: [ATTENDANCE_HEADERS] },
          { range: rangeMarks, values: [EXAM_MARKS_HEADERS] },
        ],
      }),
    }
  );
}

export async function readAttendanceFromSheet(
  spreadsheetIdOrUrl: string,
  tabName: string,
  accessToken: string,
  expectedClassSection?: string
): Promise<Omit<AttendanceRecord, 'id' | 'markedBy' | 'updatedAt'>[]> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  const range = encodeURIComponent(`${quoteTab(tabName)}!A2:G2000`);
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken
  );
  const rows: string[][] = data.values || [];
  const targetNorm = expectedClassSection ? normalizeClassKey(expectedClassSection) : '';

  return rows
    .filter((r) => r[0] && r[1])
    .map((r) => {
      const rowClass = String(r[3] || expectedClassSection || '').trim();
      return {
        date: String(r[0] || '').trim(),
        rollNo: String(r[1] || '').trim().toUpperCase(),
        studentName: String(r[2] || '').trim(),
        classSection: targetNorm ? expectedClassSection!.trim() : rowClass,
        parentWhatsApp: String(r[4] || '').trim(),
        status: (String(r[5] || '').toUpperCase() === 'ABSENT' ? 'ABSENT' : 'PRESENT') as 'PRESENT' | 'ABSENT',
        alertSent: String(r[6] || '').toLowerCase() === 'true' || String(r[6] || '').toLowerCase() === 'yes',
        syncedToSheet: true,
      };
    })
    .filter((r) => (!targetNorm ? true : normalizeClassKey(r.classSection) === targetNorm));
}

/**
 * Syncs attendance rows to an isolated tab. If `classSection` is supplied, strictly filters
 * both incoming and existing rows to ONLY that class so zero cross-class overwrite can occur.
 */
export async function syncAttendanceRowsToSheet(
  spreadsheetIdOrUrl: string,
  tabName: string,
  records: AttendanceRecord[],
  accessToken: string,
  classSection?: string
): Promise<number> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  const safeTab = tabName.trim() || (classSection ? getIsolatedClassTabs(classSection).attendanceTab : 'Attendance');
  const targetNorm = classSection ? normalizeClassKey(classSection) : '';
  const scopedRecords = targetNorm
    ? records.filter((r) => normalizeClassKey(r.classSection) === targetNorm)
    : records;

  await ensureTabsExist(spreadsheetId, [safeTab], accessToken);

  const existing = await readAttendanceFromSheet(spreadsheetId, safeTab, accessToken, classSection).catch(() => []);
  const rowMap = new Map<string, string[]>();
  for (const r of existing) {
    const key = `${r.date}__${r.rollNo.toUpperCase()}`;
    rowMap.set(key, [
      sanitizeSheetString(r.date),
      sanitizeSheetString(r.rollNo),
      sanitizeSheetString(r.studentName),
      sanitizeSheetString(r.classSection),
      sanitizeSheetString(r.parentWhatsApp || ''),
      r.status,
      r.alertSent ? 'TRUE' : 'FALSE',
    ]);
  }
  for (const r of scopedRecords) {
    const key = `${r.date}__${r.rollNo.toUpperCase()}`;
    rowMap.set(key, [
      sanitizeSheetString(r.date),
      sanitizeSheetString(r.rollNo),
      sanitizeSheetString(r.studentName),
      sanitizeSheetString(r.classSection),
      sanitizeSheetString(r.parentWhatsApp || ''),
      r.status,
      r.alertSent ? 'TRUE' : 'FALSE',
    ]);
  }

  const sortedRows = Array.from(rowMap.values()).sort((a, b) =>
    b[0].localeCompare(a[0]) || a[1].localeCompare(b[1])
  );
  const values = [ATTENDANCE_HEADERS, ...sortedRows];

  await clearTabRange(spreadsheetId, safeTab, 'G', accessToken);
  const range = encodeURIComponent(`${quoteTab(safeTab)}!A1:G${values.length}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values }),
    }
  );
  return scopedRecords.length;
}

export async function readExamMarksFromSheet(
  spreadsheetIdOrUrl: string,
  tabName: string,
  accessToken: string,
  expectedClassSection?: string
): Promise<Omit<ExamMark, 'id' | 'updatedBy' | 'updatedAt'>[]> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  const range = encodeURIComponent(`${quoteTab(tabName)}!A2:M2000`);
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken
  );
  const rows: string[][] = data.values || [];
  const targetNorm = expectedClassSection ? normalizeClassKey(expectedClassSection) : '';

  return rows
    .filter((r) => r[0] && r[3])
    .map((r) => {
      const maths = Math.min(100, Math.max(0, Number(r[4]) || 0));
      const science = Math.min(100, Math.max(0, Number(r[5]) || 0));
      const english = Math.min(100, Math.max(0, Number(r[6]) || 0));
      const hindi = Math.min(100, Math.max(0, Number(r[7]) || 0));
      const socialStudies = Math.min(100, Math.max(0, Number(r[8]) || 0));
      const total = maths + science + english + hindi + socialStudies;
      const percentage = Number(((total / 500) * 100).toFixed(1));
      const remarks = String(r[12] ?? r[9] ?? '').trim();
      const rowClass = String(r[2] || expectedClassSection || '').trim();
      return {
        rollNo: String(r[0] || '').trim().toUpperCase(),
        studentName: String(r[1] || '').trim(),
        classSection: targetNorm ? expectedClassSection!.trim() : rowClass,
        term: String(r[3] || '').trim(),
        maths,
        science,
        english,
        hindi,
        socialStudies,
        total,
        percentage,
        grade: computeGrade(percentage),
        teacherRemarks: remarks,
        syncedToSheet: true,
      };
    })
    .filter((m) => (!targetNorm ? true : normalizeClassKey(m.classSection) === targetNorm));
}

export async function syncExamMarksRowsToSheet(
  spreadsheetIdOrUrl: string,
  tabName: string,
  marks: ExamMark[],
  accessToken: string,
  classSection?: string
): Promise<number> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  const safeTab = tabName.trim() || (classSection ? getIsolatedClassTabs(classSection).examMarksTab : 'ExamMarks');
  const targetNorm = classSection ? normalizeClassKey(classSection) : '';
  const scopedMarks = targetNorm
    ? marks.filter((m) => normalizeClassKey(m.classSection) === targetNorm)
    : marks;

  await ensureTabsExist(spreadsheetId, [safeTab], accessToken);

  const existing = await readExamMarksFromSheet(spreadsheetId, safeTab, accessToken, classSection).catch(() => []);
  const rowMap = new Map<string, (string | number)[]>();

  const toRow = (m: Omit<ExamMark, 'id' | 'updatedBy' | 'updatedAt'>): (string | number)[] => {
    const total = m.maths + m.science + m.english + m.hindi + m.socialStudies;
    const pct = Number(((total / 500) * 100).toFixed(1));
    return [
      sanitizeSheetString(m.rollNo),
      sanitizeSheetString(m.studentName),
      sanitizeSheetString(m.classSection),
      sanitizeSheetString(m.term),
      m.maths,
      m.science,
      m.english,
      m.hindi,
      m.socialStudies,
      total,
      pct,
      computeGrade(pct),
      sanitizeSheetString(m.teacherRemarks || ''),
    ];
  };

  for (const m of existing) {
    rowMap.set(`${m.term}__${m.rollNo.toUpperCase()}`, toRow(m));
  }
  for (const m of scopedMarks) {
    rowMap.set(`${m.term}__${m.rollNo.toUpperCase()}`, toRow(m));
  }

  const values = [EXAM_MARKS_HEADERS, ...Array.from(rowMap.values())];
  await clearTabRange(spreadsheetId, safeTab, 'M', accessToken);
  const range = encodeURIComponent(`${quoteTab(safeTab)}!A1:M${values.length}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values }),
    }
  );
  return scopedMarks.length;
}

export async function syncClassRosterToSheet(
  spreadsheetIdOrUrl: string,
  classSection: string,
  tabName: string,
  students: UserAccount[],
  accessToken: string
): Promise<number> {
  const spreadsheetId = extractSpreadsheetId(spreadsheetIdOrUrl);
  const targetNorm = normalizeClassKey(classSection);
  const safeTab = tabName.trim() || getIsolatedClassTabs(classSection).studentRosterTab;
  const scopedStudents = students
    .filter((s) => s.role === 'STUDENT' && normalizeClassKey(s.classSection) === targetNorm)
    .sort((a, b) => a.loginId.localeCompare(b.loginId, undefined, { numeric: true }));

  await ensureTabsExist(spreadsheetId, [safeTab], accessToken);

  const rows = scopedStudents.map((s) => [
    sanitizeSheetString(s.loginId),
    sanitizeSheetString(s.admissionNo || ''),
    sanitizeSheetString(s.fullName),
    sanitizeSheetString(s.classSection || classSection),
    sanitizeSheetString(s.dob || ''),
    sanitizeSheetString(s.gender || ''),
    sanitizeSheetString(s.bloodGroup || ''),
    sanitizeSheetString(s.fatherName || s.parentName || ''),
    sanitizeSheetString(s.fatherPhone || s.parentWhatsApp || ''),
    sanitizeSheetString(s.motherName || ''),
    sanitizeSheetString(s.motherPhone || ''),
    sanitizeSheetString(maskAadhaar(s.aadhaarNo)),
    sanitizeSheetString(s.address || ''),
    sanitizeSheetString(s.city || ''),
    sanitizeSheetString(s.pincode || ''),
    s.active ? 'ACTIVE' : 'INACTIVE',
  ]);

  const values = [STUDENT_ROSTER_HEADERS, ...rows];
  await clearTabRange(spreadsheetId, safeTab, 'P', accessToken);
  const range = encodeURIComponent(`${quoteTab(safeTab)}!A1:P${values.length}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({ values }),
    }
  );
  return scopedStudents.length;
}

export function computeGrade(percentage: number): string {
  if (percentage >= 91) return 'A1';
  if (percentage >= 81) return 'A2';
  if (percentage >= 71) return 'B1';
  if (percentage >= 61) return 'B2';
  if (percentage >= 51) return 'C1';
  if (percentage >= 41) return 'C2';
  if (percentage >= 33) return 'D';
  return 'E';
}
