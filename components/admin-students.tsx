"use client";

import { type FormEvent, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import {
  removeStudentRecord,
  saveSingleStudent,
  updateStudentAccess,
} from "@/app/admin/students/actions";
import {
  rejectedRowsToCsv,
  type RejectedRosterRow,
  type RosterColumnMapping,
  type UpdatePolicy,
} from "@/lib/roster-import";

type Student = {
  id: string;
  full_name: string;
  matriculation_number: string;
  student_id_number: string | null;
  department: string | null;
  level: string | null;
  eligible: boolean;
  account_status: string;
  auth_user_id: string | null;
  password_setup_required: boolean;
  email_setup_required: boolean;
};

type InspectResult = {
  headers: string[];
  suggestedMapping: RosterColumnMapping;
  rowCount: number;
  sampleRows: Record<string, string>[];
};

type PreviewRow = {
  row_number: number;
  full_name: string;
  matriculation_number: string;
  student_id_number: string | null;
  department: string | null;
  level: string | null;
  action: "insert" | "update" | "skip";
  changes?: string[];
};

type RosterPreview = {
  valid: boolean;
  records: number;
  newCount: number;
  updateCount: number;
  skipCount: number;
  rejectedCount: number;
  errors: string[];
  rejected: RejectedRosterRow[];
  preview: PreviewRow[];
};

type ImportSummary = {
  records_received: number;
  inserted: number;
  updated: number;
  skipped: number;
  rejected: number;
};

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function AdminStudents({
  students,
  total,
  readyToActivateCount = 0,
  query,
  page,
  pageSize,
}: {
  students: Student[];
  total: number;
  readyToActivateCount?: number;
  query: string;
  page: number;
  pageSize: number;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [inspected, setInspected] = useState<InspectResult | null>(null);
  const [mapping, setMapping] = useState<RosterColumnMapping>({
    full_name: "",
    matriculation_number: "",
  });
  const [updatePolicy, setUpdatePolicy] = useState<UpdatePolicy>("fill_empty");
  const [preview, setPreview] = useState<RosterPreview | null>(null);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [lastRejected, setLastRejected] = useState<RejectedRosterRow[]>([]);
  const [busyImport, setBusyImport] = useState(false);

  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [formName, setFormName] = useState("");
  const [formMatric, setFormMatric] = useState("");
  const [formSid, setFormSid] = useState("");
  const [formDept, setFormDept] = useState("");
  const [formLevel, setFormLevel] = useState("");
  const [formEligible, setFormEligible] = useState(true);
  const [formStatus, setFormStatus] = useState("verified");

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [initialPasswords, setInitialPasswords] = useState<Record<string, string>>({});
  const [provisioningFor, setProvisioningFor] = useState<string | null>(null);
  const [bulkActivating, setBulkActivating] = useState(false);
  const [bulkProgress, setBulkProgress] = useState("");

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function openAddStudent() {
    setEditingStudent(null);
    setFormName("");
    setFormMatric("");
    setFormSid("");
    setFormDept("Cyber Security");
    setFormLevel("");
    setFormEligible(true);
    setFormStatus("verified");
    setShowStudentForm(true);
    setError("");
    setMessage("");
  }

  function openEditStudent(student: Student) {
    setEditingStudent(student);
    setFormName(student.full_name);
    setFormMatric(student.matriculation_number);
    setFormSid(student.student_id_number ?? "");
    setFormDept(student.department ?? "");
    setFormLevel(student.level ?? "");
    setFormEligible(student.eligible);
    setFormStatus(student.account_status);
    setShowStudentForm(true);
    setError("");
    setMessage("");
  }

  function submitSingleStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await saveSingleStudent({
        id: editingStudent?.id,
        fullName: formName,
        matriculationNumber: formMatric,
        studentIdNumber: formSid,
        department: formDept,
        level: formLevel,
        eligible: formEligible,
        accountStatus: formStatus,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(editingStudent ? "Student record updated." : "Student added to the authorized roster.");
      setShowStudentForm(false);
      setEditingStudent(null);
      router.refresh();
    });
  }

  async function inspectFile(selectedFile: File) {
    setFile(selectedFile);
    setInspected(null);
    setPreview(null);
    setImportSummary(null);
    setLastRejected([]);
    setError("");
    setMessage("");
    setBusyImport(true);
    try {
      const form = new FormData();
      form.set("file", selectedFile);
      form.set("mode", "inspect");
      const res = await fetch("/api/admin/roster/preview", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to inspect CSV headers.");
        return;
      }
      const info = data as InspectResult;
      setInspected(info);
      setMapping(info.suggestedMapping);
    } catch {
      setError("Roster service is unavailable. Try again.");
    } finally {
      setBusyImport(false);
    }
  }

  async function runPreview() {
    if (!file) return;
    setError("");
    setMessage("");
    setImportSummary(null);
    setBusyImport(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("mode", "preview");
      form.set("mapping", JSON.stringify(mapping));
      form.set("update_policy", updatePolicy);
      const res = await fetch("/api/admin/roster/preview", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Roster preview failed.");
        return;
      }
      const result = data as RosterPreview;
      setPreview(result);
      setLastRejected(result.rejected ?? []);
    } catch {
      setError("Roster service is unavailable. Try again.");
    } finally {
      setBusyImport(false);
    }
  }

  async function commitImport() {
    if (!file || !preview?.valid) return;
    setError("");
    setMessage("");
    setBusyImport(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("mapping", JSON.stringify(mapping));
      form.set("update_policy", updatePolicy);
      const res = await fetch("/api/admin/roster/import", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Roster import failed.");
        return;
      }
      const counts = data.counts as ImportSummary;
      setImportSummary(counts);
      if (Array.isArray(data.parseRejected) && data.parseRejected.length > 0) {
        setLastRejected(data.parseRejected);
      }
      setMessage(
        `Bulk import complete: ${counts.inserted} inserted, ${counts.updated} updated, ${counts.skipped} skipped, ${counts.rejected} rejected.`,
      );
      setPreview(null);
      router.refresh();
    } catch {
      setError("Roster import service is unavailable. Try again.");
    } finally {
      setBusyImport(false);
    }
  }

  function changeAccess(student: Student, nextEligible: boolean, nextStatus: string) {
    setError("");
    startTransition(async () => {
      const result = await updateStudentAccess(student.id, nextEligible, nextStatus);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  function handleDelete(student: Student) {
    if (
      !window.confirm(
        `Remove ${student.full_name} (${student.matriculation_number})?\n\nStudents who have already voted cannot be permanently deleted and should be deactivated instead.`,
      )
    ) {
      return;
    }
    setError("");
    setMessage("");
    startTransition(async () => {
      const result = await removeStudentRecord(student.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(`Removed ${student.full_name} from the authorized student list.`);
      router.refresh();
    });
  }

  async function provision(student: Student) {
    setError("");
    setMessage("");
    const initialPassword =
      (initialPasswords[student.id]?.trim() || student.student_id_number?.trim() || "");
    if (!initialPassword) {
      setError("Enter a temporary Student ID password or import it via CSV first.");
      return;
    }
    setProvisioningFor(student.id);
    try {
      const response = await fetch(`/api/admin/students/${student.id}/provision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: initialPassword }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Account provisioning failed.");
        return;
      }
      setInitialPasswords((current) => ({ ...current, [student.id]: "" }));
      setMessage(
        "Account provisioned. The student must replace the temporary password and verify a recovery email before voting.",
      );
      router.refresh();
    } catch {
      setError("Student account provisioning is unavailable.");
    } finally {
      setProvisioningFor(null);
    }
  }

  async function bulkActivateAccounts() {
    if (readyToActivateCount <= 0 || bulkActivating) return;
    const confirmed = window.confirm(
      `Activate all ${readyToActivateCount.toLocaleString()} eligible student accounts using their stored Student ID as the initial sign-in password?`,
    );
    if (!confirmed) return;

    setError("");
    setMessage("");
    setBulkActivating(true);
    let totalProvisioned = 0;
    let totalFailed = 0;
    const failureSamples: string[] = [];

    try {
      for (let round = 0; round < 200; round += 1) {
        setBulkProgress(`Activating accounts… ${totalProvisioned.toLocaleString()} activated so far.`);
        const response = await fetch("/api/admin/students/bulk-provision", {
          method: "POST",
        });
        const result = (await response.json()) as {
          error?: string;
          processed?: number;
          provisioned?: number;
          failed?: number;
          remaining?: number;
          failures?: { matriculation_number: string; reason: string }[];
        };
        if (!response.ok) {
          setError(result.error ?? "Bulk account activation stopped due to a server error.");
          break;
        }
        totalProvisioned += result.provisioned ?? 0;
        totalFailed += result.failed ?? 0;
        if (Array.isArray(result.failures) && failureSamples.length < 5) {
          for (const item of result.failures) {
            if (failureSamples.length < 5) {
              failureSamples.push(`${item.matriculation_number}: ${item.reason}`);
            }
          }
        }
        if ((result.processed ?? 0) === 0 || (result.remaining ?? 0) === 0) {
          break;
        }
        // Prevent infinite loops if a batch made zero progress (all failed)
        if ((result.provisioned ?? 0) === 0 && (result.failed ?? 0) > 0) {
          break;
        }
      }

      if (totalFailed > 0) {
        setError(
          `Activated ${totalProvisioned.toLocaleString()} accounts, ${totalFailed.toLocaleString()} failed.${failureSamples.length ? ` Examples: ${failureSamples.join(" | ")}` : ""}`,
        );
      } else {
        setMessage(
          `Activated ${totalProvisioned.toLocaleString()} student accounts. Students can now sign in with their matriculation number and Student ID.`,
        );
      }
      router.refresh();
    } catch {
      setError("Bulk account activation service is unavailable.");
    } finally {
      setBulkActivating(false);
      setBulkProgress("");
    }
  }

  return (
    <div>
      {message && (
        <p role="status" className="mt-6 border-l-2 border-[#4f9a72] bg-white px-4 py-3 text-sm text-navy">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-6 border-l-2 border-red bg-white px-4 py-3 text-sm text-navy">
          {error}
        </p>
      )}

      {/* Bulk CSV Import Section */}
      <section className="mt-8 border border-navy/10 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <h2 className="text-xl font-semibold text-navy">Bulk CSV import</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-navy/55">
              Import up to 10,000 student records in one transaction. Map CSV columns to database fields, preview changes and duplicates, download rejected rows, and re-import safely without overwriting account links or voting status.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddStudent}
            className="action-primary inline-flex h-11 shrink-0 items-center gap-2 px-4 text-sm font-bold"
          >
            <Plus className="size-4" /> Add student
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end">
          <label className="block flex-1">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">
              Step 1: Upload UTF-8 CSV file
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busyImport}
              onChange={(event) => {
                const selected = event.target.files?.[0];
                if (selected) void inspectFile(selected);
              }}
              className="block w-full text-sm text-navy file:mr-4 file:h-11 file:border-0 file:bg-navy file:px-4 file:text-sm file:font-bold file:text-white"
            />
          </label>
        </div>

        {inspected && (
          <div className="mt-6 border-t border-navy/10 pt-5">
            <h3 className="text-sm font-bold uppercase tracking-[0.12em] text-cobalt">
              Step 2: Map columns ({inspected.rowCount.toLocaleString()} rows detected)
            </h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {(
                [
                  ["full_name", "Full name *", true],
                  ["matriculation_number", "Matriculation no. *", true],
                  ["student_id_number", "Student ID", false],
                  ["department", "Department", false],
                  ["level", "Level", false],
                ] as const
              ).map(([field, label, required]) => (
                <label key={field}>
                  <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">{label}</span>
                  <select
                    value={mapping[field] ?? ""}
                    onChange={(event) => {
                      setMapping((prev) => ({
                        ...prev,
                        [field]: event.target.value || (required ? "" : undefined),
                      }));
                      setPreview(null);
                    }}
                    className="h-10 w-full border border-navy/15 bg-white px-2 text-sm"
                  >
                    <option value="">{required ? "Select column…" : "— Ignore —"}</option>
                    {inspected.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end">
              <label className="flex-1">
                <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">
                  Existing student update policy
                </span>
                <select
                  value={updatePolicy}
                  onChange={(event) => {
                    setUpdatePolicy(event.target.value as UpdatePolicy);
                    setPreview(null);
                  }}
                  className="h-10 w-full border border-navy/15 bg-white px-3 text-sm"
                >
                  <option value="skip">Skip existing students (never modify existing records)</option>
                  <option value="fill_empty">Fill empty fields only (Student ID, department, level)</option>
                  <option value="update_safe">Update identity fields (preserves Auth links & eligibility)</option>
                </select>
              </label>
              <button
                type="button"
                disabled={busyImport || !mapping.full_name || !mapping.matriculation_number}
                onClick={() => void runPreview()}
                className="action-primary inline-flex h-10 items-center gap-2 px-5 text-sm font-bold disabled:opacity-50"
              >
                <Upload className="size-4" /> {busyImport ? "Validating…" : "Preview import"}
              </button>
            </div>
          </div>
        )}

        {preview && (
          <div className="mt-6 border-t border-navy/10 pt-5">
            <h3 className="text-sm font-bold uppercase tracking-[0.12em] text-cobalt">
              Step 3: Review preview before committing
            </h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <div className="border border-navy/10 bg-ivory p-3">
                <p className="text-xs font-bold uppercase text-navy/45">New inserts</p>
                <p className="mt-1 text-2xl font-semibold text-navy">{preview.newCount.toLocaleString()}</p>
              </div>
              <div className="border border-navy/10 bg-ivory p-3">
                <p className="text-xs font-bold uppercase text-navy/45">Updates</p>
                <p className="mt-1 text-2xl font-semibold text-cobalt">{preview.updateCount.toLocaleString()}</p>
              </div>
              <div className="border border-navy/10 bg-ivory p-3">
                <p className="text-xs font-bold uppercase text-navy/45">Skipped</p>
                <p className="mt-1 text-2xl font-semibold text-navy/65">{preview.skipCount.toLocaleString()}</p>
              </div>
              <div className="border border-navy/10 bg-ivory p-3">
                <p className="text-xs font-bold uppercase text-navy/45">Rejected</p>
                <p className={`mt-1 text-2xl font-semibold ${preview.rejectedCount ? "text-red" : "text-navy/65"}`}>
                  {preview.rejectedCount.toLocaleString()}
                </p>
              </div>
            </div>

            {preview.errors.length > 0 && (
              <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-red">
                {preview.errors.map((item, idx) => (
                  <li key={`${idx}-${item}`}>{item}</li>
                ))}
              </ul>
            )}

            {preview.preview.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-navy/10 uppercase text-navy/45">
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Full name</th>
                      <th className="py-2 pr-3">Matric no.</th>
                      <th className="py-2 pr-3">Student ID</th>
                      <th className="py-2 pr-3">Department</th>
                      <th className="py-2">Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.preview.map((row) => (
                      <tr key={`${row.row_number}-${row.matriculation_number}`} className="border-b border-navy/5">
                        <td className="py-2 pr-3 font-bold uppercase">
                          <span
                            className={
                              row.action === "insert"
                                ? "text-[#326d4d]"
                                : row.action === "update"
                                  ? "text-cobalt"
                                  : "text-navy/45"
                            }
                          >
                            {row.action}
                          </span>
                          {row.changes?.length ? (
                            <span className="ml-1 font-normal normal-case text-navy/45">
                              ({row.changes.join(", ")})
                            </span>
                          ) : null}
                        </td>
                        <td className="py-2 pr-3">{row.full_name}</td>
                        <td className="py-2 pr-3 font-mono">{row.matriculation_number}</td>
                        <td className="py-2 pr-3 font-mono">{row.student_id_number ?? "—"}</td>
                        <td className="py-2 pr-3">{row.department ?? "—"}</td>
                        <td className="py-2">{row.level ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                disabled={busyImport || !preview.valid || preview.newCount + preview.updateCount === 0}
                onClick={() => void commitImport()}
                className="action-primary h-11 px-5 text-sm font-bold disabled:opacity-50"
              >
                {busyImport
                  ? "Importing…"
                  : `Commit import (${(preview.newCount + preview.updateCount).toLocaleString()} changes)`}
              </button>
              {lastRejected.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv("rejected-students.csv", rejectedRowsToCsv(lastRejected))
                  }
                  className="inline-flex h-11 items-center gap-2 border border-red/30 px-4 text-sm font-bold text-red"
                >
                  <Download className="size-4" /> Download rejected rows ({lastRejected.length})
                </button>
              )}
            </div>
          </div>
        )}

        {importSummary && (
          <div className="mt-5 border-t border-navy/10 pt-4 text-sm text-navy">
            <p className="font-semibold">
              Last import summary: {importSummary.records_received} received · {importSummary.inserted} inserted ·{" "}
              {importSummary.updated} updated · {importSummary.skipped} skipped · {importSummary.rejected} rejected.
            </p>
            {lastRejected.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadCsv("rejected-students.csv", rejectedRowsToCsv(lastRejected))
                }
                className="mt-2 inline-flex items-center gap-2 text-xs font-bold text-red underline"
              >
                <Download className="size-3.5" /> Download rejected CSV rows
              </button>
            )}
          </div>
        )}
      </section>

      {/* Individual Add / Edit Modal Form */}
      {showStudentForm && (
        <section className="mt-8 border border-cobalt/30 bg-white p-6">
          <h2 className="text-lg font-semibold text-navy">
            {editingStudent ? `Edit student: ${editingStudent.matriculation_number}` : "Add individual student"}
          </h2>
          <form onSubmit={submitSingleStudent} className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="md:col-span-2">
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">Full name *</span>
              <input
                required
                maxLength={200}
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="h-10 w-full border border-navy/15 px-3 text-sm"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">Matriculation no. *</span>
              <input
                required
                maxLength={64}
                value={formMatric}
                onChange={(e) => setFormMatric(e.target.value)}
                className="h-10 w-full border border-navy/15 px-3 text-sm font-mono uppercase"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">Student ID</span>
              <input
                maxLength={64}
                value={formSid}
                onChange={(e) => setFormSid(e.target.value)}
                className="h-10 w-full border border-navy/15 px-3 text-sm font-mono uppercase"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">Department</span>
              <input
                maxLength={120}
                value={formDept}
                onChange={(e) => setFormDept(e.target.value)}
                className="h-10 w-full border border-navy/15 px-3 text-sm"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">Level</span>
              <input
                maxLength={40}
                placeholder="e.g. 200L"
                value={formLevel}
                onChange={(e) => setFormLevel(e.target.value)}
                className="h-10 w-full border border-navy/15 px-3 text-sm"
              />
            </label>
            <label>
              <span className="mb-1.5 block text-xs font-bold uppercase text-navy/55">Account status</span>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value)}
                className="h-10 w-full border border-navy/15 bg-white px-3 text-sm"
              >
                <option value="verified">Verified</option>
                <option value="suspended">Suspended</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-navy">
              <input
                type="checkbox"
                checked={formEligible}
                onChange={(e) => setFormEligible(e.target.checked)}
              />
              Eligible to vote
            </label>
            <div className="flex items-center gap-3 self-end md:col-span-3">
              <button type="submit" disabled={pending} className="action-primary h-10 px-5 text-sm font-bold disabled:opacity-50">
                {pending ? "Saving…" : editingStudent ? "Save changes" : "Add student"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowStudentForm(false);
                  setEditingStudent(null);
                }}
                className="h-10 border border-navy/15 px-4 text-sm font-bold text-navy"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Student Records Table */}
      <section className="mt-8 border border-navy/10 bg-white">
        {readyToActivateCount > 0 && (
          <div className="flex flex-col gap-3 border-b border-navy/10 bg-gold-soft/50 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-navy">
                {readyToActivateCount.toLocaleString()} student {readyToActivateCount === 1 ? "account is" : "accounts are"} ready to activate
              </p>
              <p className="mt-0.5 text-xs text-navy/60">
                {bulkProgress || "Creates sign-in accounts using each student's stored Student ID as their temporary initial password."}
              </p>
            </div>
            <button
              type="button"
              disabled={bulkActivating || provisioningFor !== null}
              onClick={() => void bulkActivateAccounts()}
              className="action-primary h-10 shrink-0 px-5 text-sm font-bold disabled:opacity-50"
            >
              {bulkActivating ? "Activating…" : `Activate all (${readyToActivateCount.toLocaleString()})`}
            </button>
          </div>
        )}
        <div className="flex flex-col gap-4 border-b border-navy/10 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-navy">Student records</h2>
            <p className="mt-1 text-sm text-navy/50">
              Showing {students.length} of {total.toLocaleString()} records (page {page} of {totalPages}).
            </p>
          </div>
          <form className="flex gap-2">
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Search name, matric no., or Student ID"
              className="h-10 w-64 border border-navy/15 px-3 text-sm outline-none focus:border-cobalt"
            />
            <button className="h-10 bg-navy px-4 text-sm font-bold text-white">Search</button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="bg-ivory text-xs uppercase tracking-wide text-navy/45">
              <tr>
                <th className="px-6 py-3">Student</th>
                <th className="px-4 py-3">Student ID</th>
                <th className="px-4 py-3">Dept / Level</th>
                <th className="px-4 py-3">Eligibility</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Provisioning</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.id} className="border-t border-navy/8">
                  <td className="px-6 py-4">
                    <p className="font-semibold text-navy">{student.full_name}</p>
                    <p className="mt-0.5 font-mono text-xs text-navy/50">{student.matriculation_number}</p>
                  </td>
                  <td className="px-4 py-4 font-mono text-xs text-navy/70">
                    {student.student_id_number ?? <span className="text-navy/35">—</span>}
                  </td>
                  <td className="px-4 py-4 text-xs text-navy/65">
                    <p>{student.department ?? "—"}</p>
                    {student.level && <p className="mt-0.5 text-navy/45">{student.level}</p>}
                  </td>
                  <td className="px-4 py-4">
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={student.eligible}
                        disabled={pending}
                        onChange={(event) =>
                          changeAccess(student, event.target.checked, student.account_status)
                        }
                      />
                      Eligible
                    </label>
                  </td>
                  <td className="px-4 py-4">
                    <select
                      value={student.account_status}
                      disabled={pending}
                      onChange={(event) =>
                        changeAccess(student, student.eligible, event.target.value)
                      }
                      className="h-9 border border-navy/15 bg-white px-2 text-xs"
                    >
                      <option value="verified">Verified</option>
                      <option value="suspended">Suspended</option>
                      <option value="disabled">Disabled</option>
                    </select>
                  </td>
                  <td className="px-4 py-4">
                    {student.auth_user_id ? (
                      <span className="text-xs text-navy/55">
                        {student.password_setup_required
                          ? "Password setup pending"
                          : student.email_setup_required
                            ? "Email verification pending"
                            : "Active"}
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        {!student.student_id_number && (
                          <input
                            type="password"
                            autoComplete="off"
                            aria-label={`Temporary Student ID for ${student.full_name}`}
                            placeholder="Student ID"
                            value={initialPasswords[student.id] ?? ""}
                            onChange={(event) =>
                              setInitialPasswords((current) => ({
                                ...current,
                                [student.id]: event.target.value,
                              }))
                            }
                            className="h-8 w-24 border border-navy/15 px-2 text-xs"
                          />
                        )}
                        <button
                          type="button"
                          disabled={provisioningFor !== null}
                          onClick={() => void provision(student)}
                          className="h-8 border border-gold px-2.5 text-xs font-bold text-navy transition hover:bg-gold-soft disabled:opacity-50"
                        >
                          {provisioningFor === student.id ? "Creating…" : "Provision"}
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditStudent(student)}
                        title="Edit student"
                        className="inline-flex size-8 items-center justify-center border border-navy/15 text-navy hover:border-cobalt hover:text-cobalt"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleDelete(student)}
                        title="Remove student"
                        className="inline-flex size-8 items-center justify-center border border-red/20 text-red hover:bg-red/5 disabled:opacity-40"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!students.length && (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-navy/50">
                    No matching student records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-navy/10 px-6 py-4 text-sm">
            <span className="text-navy/55">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              {page > 1 && (
                <Link
                  href={`/admin/students?page=${page - 1}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                  className="h-9 border border-navy/15 px-3 leading-9 font-semibold text-navy hover:border-cobalt"
                >
                  Previous
                </Link>
              )}
              {page < totalPages && (
                <Link
                  href={`/admin/students?page=${page + 1}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                  className="h-9 border border-navy/15 px-3 leading-9 font-semibold text-navy hover:border-cobalt"
                >
                  Next
                </Link>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
