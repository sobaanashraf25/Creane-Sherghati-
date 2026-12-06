# Creane School, Sherghati (CREANE01) — Firestore Security Specification

## 1. Data Invariants
1. **Super Admin Exclusivity**: Only `ashrafsobaan@gmail.com` with `email_verified == true` may read/write `schoolSettings/security` (single-session device lock), modify `schoolSettings/integrations`, delete `auditLogs`, or manage `SUPER_ADMIN` role documents.
2. **Immutable Audit Trail**: `auditLogs` documents are strictly append-only; updates and deletes are denied for all clients.
3. **Strict Schema Enforcement**: Every write to every collection validates exact field keys (`hasAll` + `hasOnly`), field types, string `.size()` limits, bounded array sizes, and valid document ID regex (`^[a-zA-Z0-9_\-]+$`).
4. **Role & Privilege Protection**: Non-Super-Admin writes to `users` can never create or promote a `SUPER_ADMIN` or `PRINCIPAL` account.
5. **Terminal Admission & Fee Integrity**: Admission status transitions and fee payment records enforce strict enums and valid numeric/string bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Write to `schoolSettings/security` with `email == 'ashrafsobaan@gmail.com'` but `email_verified == false`.
2. **Privilege Escalation to Super Admin**: Create `users/{id}` with `role: 'SUPER_ADMIN'` from non-Super-Admin client.
3. **Audit Log Tampering**: Attempt `update` or `delete` on any `auditLogs/{logId}` document.
4. **Shadow Field Injection on Notice**: Create `notices/{id}` with an undocumented `isSystemOverride: true` ghost field.
5. **Oversized String DoS**: Create `homework/{id}` with a 50KB `description` string exceeding 4000 chars.
6. **ID Poisoning**: Create `admissions/../../evil` or 200-char document ID failing `isValidId()`.
7. **Invalid Role Enum**: Create `users/{id}` with `role: 'HACKER'`.
8. **Invalid Attendance Status**: Write `attendanceRecords/{id}` with `status: 'EXCUSED_BYPASS'`.
9. **Out-of-Bounds Exam Marks**: Write `examMarks/{id}` with `maths: 999` or negative marks.
10. **Negative Fee Amount**: Write `fees/{id}` with `amount: -500`.
11. **Unbounded Array Injection**: Write `users/{id}` with `assignedClasses` containing 100 entries (exceeding max 25).
12. **Unauthorized Security Lock Read**: Non-Super-Admin client attempts `get` on `schoolSettings/security`.
