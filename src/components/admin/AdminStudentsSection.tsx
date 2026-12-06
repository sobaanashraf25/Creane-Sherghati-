import React, { useMemo, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Pencil,
  Power,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  appendAuditLog,
  bulkCreateUsers,
  createOrUpdateUserAccount,
  deleteUserAccount,
  generatePin,
  generateRollNumber,
  patchUserAccount,
  uploadProfilePhoto,
} from '../../lib/firestoreService';
import { getTodayIST } from '../../lib/pdfAndWhatsApp';
import {
  formatAadhaar,
  maskAadhaar,
  sanitizeAadhaarDigits,
  SUPER_ADMIN_EMAIL,
  type UserAccount,
} from '../../types/school';
import { StatusBadge } from '../SharedUI';

const BLOOD_GROUPS = ['', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'] as const;
const CATEGORIES = ['', 'General', 'OBC', 'SC', 'ST', 'EWS'] as const;
const GENDERS = ['', 'Male', 'Female', 'Other'] as const;

export function AdminStudentsSection({
  students,
  classSections,
  onOpenSlip,
  onNotify,
}: {
  students: UserAccount[];
  classSections: string[];
  onOpenSlip: (user: UserAccount) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [editingStudent, setEditingStudent] = useState<UserAccount | null>(null);

  // 1. Academic & Login
  const [fullName, setFullName] = useState('');
  const [loginId, setLoginId] = useState(() => generateRollNumber());
  const [pin, setPin] = useState(() => generatePin(4));
  const [classSection, setClassSection] = useState(classSections[0] || '1-A');
  const [admissionNo, setAdmissionNo] = useState('');
  const [admissionDate, setAdmissionDate] = useState(() => getTodayIST());

  // 2. Personal & Identity
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other' | ''>('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [religion, setReligion] = useState('');
  const [category, setCategory] = useState('');
  const [nationality, setNationality] = useState('Indian');

  // 3. Father & Mother Details
  const [fatherName, setFatherName] = useState('');
  const [fatherPhone, setFatherPhone] = useState('');
  const [fatherOccupation, setFatherOccupation] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherPhone, setMotherPhone] = useState('');
  const [motherOccupation, setMotherOccupation] = useState('');

  // 4. Address & Health
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Sherghati');
  const [pincode, setPincode] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);
  const [revealedAadhaar, setRevealedAadhaar] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);

  const [csvText, setCsvText] = useState('');
  const [showCsv, setShowCsv] = useState(false);
  const [search, setSearch] = useState('');
  const [filterClass, setFilterClass] = useState('ALL');

  const resetForm = () => {
    setEditingStudent(null);
    setFullName('');
    setLoginId(generateRollNumber());
    setPin(generatePin(4));
    setClassSection(classSections[0] || '1-A');
    setAdmissionNo('');
    setAdmissionDate(getTodayIST());
    setDob('');
    setGender('');
    setAadhaarNo('');
    setBloodGroup('');
    setReligion('');
    setCategory('');
    setNationality('Indian');
    setFatherName('');
    setFatherPhone('');
    setFatherOccupation('');
    setMotherName('');
    setMotherPhone('');
    setMotherOccupation('');
    setAddress('');
    setCity('Sherghati');
    setPincode('');
    setEmergencyContact('');
    setMedicalNotes('');
    setPhotoFile(null);
  };

  const startEditStudent = (s: UserAccount) => {
    setEditingStudent(s);
    setFullName(s.fullName || '');
    setLoginId(s.loginId || '');
    setPin(s.pinOrPassword || '');
    setClassSection(s.classSection || classSections[0] || '1-A');
    setAdmissionNo(s.admissionNo || '');
    setAdmissionDate(s.admissionDate || '');
    setDob(s.dob || '');
    setGender(s.gender || '');
    setAadhaarNo(formatAadhaar(s.aadhaarNo));
    setBloodGroup(s.bloodGroup || '');
    setReligion(s.religion || '');
    setCategory(s.category || '');
    setNationality(s.nationality || 'Indian');
    setFatherName(s.fatherName || s.parentName || '');
    setFatherPhone(s.fatherPhone || s.parentWhatsApp || '');
    setFatherOccupation(s.fatherOccupation || '');
    setMotherName(s.motherName || '');
    setMotherPhone(s.motherPhone || '');
    setMotherOccupation(s.motherOccupation || '');
    setAddress(s.address || '');
    setCity(s.city || 'Sherghati');
    setPincode(s.pincode || '');
    setEmergencyContact(s.emergencyContact || '');
    setMedicalNotes(s.medicalNotes || '');
    setPhotoFile(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (filterClass !== 'ALL' && s.classSection !== filterClass) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.loginId.toLowerCase().includes(q) ||
        (s.fatherName || '').toLowerCase().includes(q) ||
        (s.motherName || '').toLowerCase().includes(q) ||
        (s.parentName || '').toLowerCase().includes(q) ||
        (s.admissionNo || '').toLowerCase().includes(q)
      );
    });
  }, [students, search, filterClass]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanRoll = loginId.trim().toUpperCase().replace(/[^A-Za-z0-9_\-]/g, '');
    if (!fullName.trim() || !cleanRoll) {
      onNotify('error', 'Enter Student Full Name and Roll Number.');
      return;
    }
    if (!dob.trim()) {
      onNotify('error', 'Enter Date of Birth (DOB) for the student.');
      return;
    }
    if (!fatherName.trim() || !motherName.trim()) {
      onNotify('error', 'Enter both Father Name and Mother Name.');
      return;
    }
    if (!fatherPhone.trim()) {
      onNotify('error', 'Enter Father / Primary Parent WhatsApp number.');
      return;
    }
    if (!address.trim()) {
      onNotify('error', 'Enter residential address.');
      return;
    }

    const cleanAadhaar = sanitizeAadhaarDigits(aadhaarNo);
    if (cleanAadhaar && cleanAadhaar.length !== 12) {
      onNotify('error', 'Aadhaar Number must be exactly 12 digits.');
      return;
    }

    // Prevent accidental overwrite of an existing student when enrolling a new student
    if (
      !editingStudent &&
      students.some((s) => s.loginId.trim().toUpperCase() === cleanRoll)
    ) {
      onNotify(
        'error',
        `Roll No "${cleanRoll}" already exists. Click Edit on that student or choose a different Roll No.`
      );
      return;
    }

    setBusy(true);
    try {
      let photoUrl = editingStudent?.photoUrl || '';
      if (photoFile) {
        photoUrl = await uploadProfilePhoto(photoFile, 'STUDENT', cleanRoll);
      }

      const saved = await createOrUpdateUserAccount({
        id: editingStudent?.id,
        createdAt: editingStudent?.createdAt,
        role: 'STUDENT',
        loginId: cleanRoll,
        pinOrPassword: pin.trim() || generatePin(4),
        fullName: fullName.trim(),
        classSection,
        admissionNo: admissionNo.trim(),
        admissionDate: admissionDate.trim(),
        dob: dob.trim(),
        gender,
        bloodGroup,
        religion: religion.trim(),
        category,
        nationality: nationality.trim() || 'Indian',
        aadhaarNo: cleanAadhaar,
        address: address.trim(),
        city: city.trim(),
        pincode: pincode.replace(/\D/g, '').slice(0, 6),
        fatherName: fatherName.trim(),
        fatherPhone: fatherPhone.trim(),
        fatherOccupation: fatherOccupation.trim(),
        motherName: motherName.trim(),
        motherPhone: motherPhone.trim(),
        motherOccupation: motherOccupation.trim(),
        emergencyContact: emergencyContact.trim(),
        medicalNotes: medicalNotes.trim(),
        parentName: fatherName.trim(),
        parentWhatsApp: fatherPhone.trim(),
        photoUrl,
        active: editingStudent ? editingStudent.active : true,
        createdBy: editingStudent?.createdBy || SUPER_ADMIN_EMAIL,
      });

      // Never write Aadhaar or PIN into Audit Log!
      await appendAuditLog({
        action: editingStudent ? 'UPDATE_STUDENT' : 'CREATE_STUDENT',
        actorId: SUPER_ADMIN_EMAIL,
        actorRole: 'SUPER_ADMIN',
        targetType: 'user',
        targetId: saved.loginId,
        summary: `${editingStudent ? 'Updated' : 'Enrolled'} student ${saved.fullName} (Roll ${saved.loginId}, Class ${classSection})`,
      });

      const wasEditing = Boolean(editingStudent);
      resetForm();
      if (!wasEditing) {
        onOpenSlip(saved);
      }
      onNotify(
        'success',
        wasEditing
          ? `Updated complete profile for ${saved.fullName} (${saved.loginId}).`
          : `Student ${saved.fullName} (${saved.loginId}) enrolled with full details.`
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to save student.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateStudentPhoto = async (student: UserAccount, file: File) => {
    setUploadingPhotoId(student.id);
    try {
      const photoUrl = await uploadProfilePhoto(file, 'STUDENT', student.loginId);
      await patchUserAccount(student.id, { photoUrl });
      onNotify('success', `ID Card photo updated for ${student.fullName}.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingPhotoId(null);
    }
  };

  const handleCsvImport = async () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      onNotify(
        'error',
        'Paste CSV rows: FullName,Class,FatherName,WhatsApp,RollNo,PIN,DOB,MotherName,AadhaarNo,Address'
      );
      return;
    }
    setBusy(true);
    try {
      const rows = lines
        .filter((l, i) => !(i === 0 && l.toLowerCase().includes('fullname')))
        .map((line) => {
          const cols = line.split(',').map((c) => c.trim());
          return {
            role: 'STUDENT' as const,
            fullName: cols[0] || 'Student',
            classSection: cols[1] || classSections[0] || '1-A',
            fatherName: cols[2] || '',
            parentName: cols[2] || '',
            fatherPhone: cols[3] || '',
            parentWhatsApp: cols[3] || '',
            loginId: cols[4] || generateRollNumber(),
            pinOrPassword: cols[5] || generatePin(4),
            dob: cols[6] || '',
            motherName: cols[7] || '',
            aadhaarNo: sanitizeAadhaarDigits(cols[8] || ''),
            address: cols[9] || '',
            city: 'Sherghati',
            nationality: 'Indian',
            active: true,
            createdBy: SUPER_ADMIN_EMAIL,
          };
        });
      const created = await bulkCreateUsers(rows);
      setCsvText('');
      setShowCsv(false);
      onNotify('success', `Imported ${created.length} student account(s).`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <div className="space-y-4 lg:col-span-5">
        <form onSubmit={handleSubmit} className="card-soft p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[#4F46E5]" />
              <h3 className="text-base font-bold text-[#111827]">
                {editingStudent ? `Edit Student (${editingStudent.loginId})` : 'Enroll Student'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {editingStudent ? (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#E11D48]"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Cancel Edit</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCsv((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#4F46E5]"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{showCsv ? 'Hide CSV' : 'Bulk CSV'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Section 1: Basic & Academic */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold text-[#4F46E5] tracking-wide">
              1. Academic &amp; Portal Login
            </p>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Student Full Name *"
              className="w-full h-11 px-3.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-sm"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                disabled={Boolean(editingStudent)}
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="Roll No *"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono uppercase tabular-nums disabled:opacity-60"
              />
              <input
                type="text"
                required
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="4-digit PIN *"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono tabular-nums"
              />
              <select
                value={classSection}
                onChange={(e) => setClassSection(e.target.value)}
                className="h-10 px-2.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-bold"
              >
                {classSections.map((c) => (
                  <option key={c} value={c}>
                    Class {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={admissionNo}
                onChange={(e) => setAdmissionNo(e.target.value)}
                placeholder="Admission No (e.g. ADM-26-01)"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono"
              />
              <input
                type="date"
                value={admissionDate}
                onChange={(e) => setAdmissionDate(e.target.value)}
                aria-label="Date of Admission"
                title="Date of Admission"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs tabular-nums"
              />
            </div>
          </div>

          {/* Section 2: Personal & Identity */}
          <div className="space-y-2.5 pt-2 border-t border-black/[0.05]">
            <p className="text-[11px] font-bold text-[#4F46E5] tracking-wide">
              2. Personal &amp; Identity Details
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-[#6B7280] pl-1">Date of Birth *</span>
                <input
                  type="date"
                  required
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold text-[#6B7280] pl-1">Gender</span>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other' | '')}
                  className="w-full h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
                >
                  {GENDERS.map((g) => (
                    <option key={g || 'none'} value={g}>
                      {g || 'Select Gender'}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={aadhaarNo}
                onChange={(e) => setAadhaarNo(formatAadhaar(e.target.value))}
                placeholder="Aadhaar No (12 digits)"
                maxLength={14}
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono tabular-nums"
              />
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              >
                {BLOOD_GROUPS.map((bg) => (
                  <option key={bg || 'none'} value={bg}>
                    {bg ? `Blood Group: ${bg}` : 'Blood Group'}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={religion}
                onChange={(e) => setReligion(e.target.value)}
                placeholder="Religion"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 px-2.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c || 'none'} value={c}>
                    {c || 'Category'}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                placeholder="Nationality"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              />
            </div>
          </div>

          {/* Section 3: Father & Mother Details */}
          <div className="space-y-2.5 pt-2 border-t border-black/[0.05]">
            <p className="text-[11px] font-bold text-[#4F46E5] tracking-wide">
              3. Father &amp; Mother Details
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                placeholder="Father's Full Name *"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              />
              <input
                type="tel"
                required
                value={fatherPhone}
                onChange={(e) => setFatherPhone(e.target.value)}
                placeholder="Father's WhatsApp *"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs tabular-nums"
              />
            </div>
            <input
              type="text"
              value={fatherOccupation}
              onChange={(e) => setFatherOccupation(e.target.value)}
              placeholder="Father's Occupation (optional)"
              className="w-full h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={motherName}
                onChange={(e) => setMotherName(e.target.value)}
                placeholder="Mother's Full Name *"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              />
              <input
                type="tel"
                value={motherPhone}
                onChange={(e) => setMotherPhone(e.target.value)}
                placeholder="Mother's Mobile (opt.)"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs tabular-nums"
              />
            </div>
            <input
              type="text"
              value={motherOccupation}
              onChange={(e) => setMotherOccupation(e.target.value)}
              placeholder="Mother's Occupation (optional)"
              className="w-full h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
            />
          </div>

          {/* Section 4: Address & Health */}
          <div className="space-y-2.5 pt-2 border-t border-black/[0.05]">
            <p className="text-[11px] font-bold text-[#4F46E5] tracking-wide">
              4. Residential Address &amp; Medical
            </p>
            <textarea
              rows={2}
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Full Residential Address (House/Mohalla/Ward/Street) *"
              className="w-full p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City / Town"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="Pincode (6 digits)"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono tabular-nums"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="tel"
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                placeholder="Emergency Contact"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs tabular-nums"
              />
              <input
                type="text"
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
                placeholder="Allergies / Medical Notes"
                className="h-10 px-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FAF9F6] border border-dashed border-black/15 cursor-pointer text-xs font-semibold text-[#4B5563]">
            <span className="inline-flex items-center gap-2 truncate">
              <Camera className="w-4 h-4 text-[#52A656] shrink-0" />
              <span className="truncate">
                {photoFile
                  ? photoFile.name
                  : editingStudent?.photoUrl
                  ? 'Replace Student ID Card Photo (optional)'
                  : 'Upload Student ID Card Photo (optional)'}
              </span>
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              className="hidden"
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="w-full h-12 rounded-2xl bg-[#312E81] hover:bg-[#3730A3] text-white text-sm font-bold disabled:opacity-60 transition-colors"
          >
            {busy
              ? 'Saving…'
              : editingStudent
              ? 'Save Student Details'
              : 'Create Student & Login Slip'}
          </button>
        </form>

        {showCsv && (
          <div className="card-soft p-5 space-y-3">
            <p className="text-xs font-bold text-[#111827]">
              Bulk CSV Import
            </p>
            <p className="text-[11px] text-[#6B7280] font-mono">
              FullName,Class,FatherName,WhatsApp,RollNo,PIN,DOB,MotherName,AadhaarNo,Address
            </p>
            <textarea
              rows={4}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'Ayaan Khan,5-A,Imran Khan,9876543210,26101,4521,2015-05-12,Sana Khan,123456789012,Main Road Sherghati'}
              className="w-full p-3 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-xs font-mono"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCsvImport()}
              className="w-full h-10 rounded-xl bg-[#059669] text-white text-xs font-bold"
            >
              Import Students
            </button>
          </div>
        )}
      </div>

      <div className="space-y-3 lg:col-span-7">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-[#9CA3AF] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, roll, father, mother, admission no…"
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-white border border-black/[0.06] text-xs"
            />
          </div>
          <select
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="h-10 px-3 rounded-xl bg-white border border-black/[0.06] text-xs font-bold"
          >
            <option value="ALL">All Classes ({students.length})</option>
            {classSections.map((c) => (
              <option key={c} value={c}>
                Class {c}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2.5 max-h-[820px] overflow-y-auto pr-0.5">
          {filtered.length === 0 ? (
            <div className="card-soft p-8 text-center text-xs text-[#6B7280]">
              No matching students found.
            </div>
          ) : (
            filtered.map((s) => {
              const av = s.fullName
                .split(/\s+/)
                .map((w) => w[0])
                .join('')
                .slice(0, 2)
                .toUpperCase();
              const showAadhaar = Boolean(revealedAadhaar[s.id]);
              return (
                <div key={s.id} className="card-soft p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {s.photoUrl ? (
                        <img
                          src={s.photoUrl}
                          alt={s.fullName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover border-2 border-[#52A656]/40 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#EEF2FF] text-[#312E81] font-bold text-xs flex items-center justify-center shrink-0">
                          {av}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-bold text-[#111827] truncate">{s.fullName}</p>
                          <StatusBadge tone="indigo" label={s.classSection || '—'} />
                          {!s.active && <StatusBadge tone="rose" label="Inactive" />}
                        </div>
                        <p className="text-xs text-[#6B7280] font-mono tabular-nums mt-0.5">
                          Roll {s.loginId} · PIN {s.pinOrPassword}
                          {s.dob ? ` · DOB ${s.dob}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => startEditStudent(s)}
                        className="px-2.5 py-1.5 rounded-xl bg-[#FAF9F6] border border-black/[0.08] text-[#111827] text-xs font-bold inline-flex items-center gap-1 hover:bg-[#EEF2FF]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <label
                        title="Upload / Change ID Card Photo"
                        className="px-2.5 py-1.5 rounded-xl bg-[#ECF7ED] text-[#3D8B41] text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-[#52A656] hover:text-white transition-colors"
                      >
                        {uploadingPhotoId === s.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Camera className="w-3.5 h-3.5" />
                        )}
                        <span>{s.photoUrl ? 'Photo' : 'Add Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUpdateStudentPhoto(s, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => onOpenSlip(s)}
                        className="px-3 py-1.5 rounded-xl bg-[#EEF2FF] text-[#312E81] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Slip</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextPin = generatePin(4);
                          await patchUserAccount(s.id, { pinOrPassword: nextPin });
                          onOpenSlip({ ...s, pinOrPassword: nextPin });
                        }}
                        aria-label="Reset PIN"
                        className="p-2 rounded-xl bg-[#FAF9F6] text-[#4B5563]"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void patchUserAccount(s.id, { active: !s.active })}
                        aria-label="Toggle active"
                        className="p-2 rounded-xl bg-[#FAF9F6] text-[#4B5563]"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteUserAccount(s.id)}
                        aria-label="Delete student"
                        className="p-2 rounded-xl bg-[#FFF1F2] text-[#E11D48]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Extended Details Summary Line (Clean unboxed metadata) */}
                  <div className="pt-2 border-t border-black/[0.04] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#4B5563]">
                    <span>
                      Father: <strong className="text-[#111827]">{s.fatherName || s.parentName || '—'}</strong>
                    </span>
                    {s.motherName && (
                      <span>
                        · Mother: <strong className="text-[#111827]">{s.motherName}</strong>
                      </span>
                    )}
                    {(s.fatherPhone || s.parentWhatsApp) && (
                      <span className="tabular-nums">
                        · {s.fatherPhone || s.parentWhatsApp}
                      </span>
                    )}
                    {s.aadhaarNo && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        · Aadhaar: {showAadhaar ? formatAadhaar(s.aadhaarNo) : maskAadhaar(s.aadhaarNo)}
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedAadhaar((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                          }
                          aria-label="Reveal Aadhaar"
                          className="text-[#6B7280] hover:text-[#111827]"
                        >
                          {showAadhaar ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        </button>
                      </span>
                    )}
                    {s.address && (
                      <span className="truncate max-w-full">
                        · {[s.address, s.city, s.pincode].filter(Boolean).join(', ')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
