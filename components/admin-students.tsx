"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateStudentAccess } from "@/app/admin/students/actions";

type Student = {
  id: string;
  full_name: string;
  matriculation_number: string;
  eligible: boolean;
  account_status: string;
  auth_user_id: string | null;
  password_setup_required: boolean;
  email_setup_required: boolean;
};

type RosterPreview = {
  valid: boolean;
  records: number;
  errors: string[];
  preview: { full_name: string; matriculation_number: string }[];
};

export function AdminStudents({
  students,
  total,
  query,
}: {
  students: Student[];
  total: number;
  query: string;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<RosterPreview | null>(null);
  const [updateNames, setUpdateNames] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [initialPasswords, setInitialPasswords] = useState<Record<string, string>>({});
  const [provisioningFor, setProvisioningFor] = useState<string | null>(null);

  async function sendRoster(path: string) {
    if (!file) return;
    setError("");
    setMessage("");
    const form = new FormData();
    form.set("file", file);
    form.set("update_existing_names", String(updateNames));

    try {
      const response = await fetch(path, { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Roster request failed.");
        if (result.errors) setPreview((current) => current ? { ...current, errors: result.errors } : null);
        return;
      }

      if (path.endsWith("/preview")) {
        setPreview(result as RosterPreview);
        return;
      }

      const counts = result.counts;
      setMessage(
        counts
          ? `Import complete: ${counts.inserted} new, ${counts.updated} names updated, ${counts.unchanged} unchanged.`
          : "Roster import completed.",
      );
      setFile(null);
      setPreview(null);
      router.refresh();
    } catch {
      setError("Roster service is unavailable. Try again.");
    }
  }

  function changeAccess(student: Student, nextEligible: boolean, nextStatus: string) {
    setError("");
    startTransition(async () => {
      try {
        const result = await updateStudentAccess(student.id, nextEligible, nextStatus);
        if (result.error) {
          setError(result.error);
          return;
        }
        router.refresh();
      } catch {
        setError("Student access could not be changed.");
      }
    });
  }

  async function provision(studentId: string) {
    setError("");
    setMessage("");
    const initialPassword = initialPasswords[studentId]?.trim() ?? "";
    if (!initialPassword) {
      setError("Enter the student's Student ID to provision the account.");
      return;
    }
    setProvisioningFor(studentId);
    try {
      const response = await fetch(`/api/admin/students/${studentId}/provision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: initialPassword }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error ?? "Account provisioning failed.");
        return;
      }
      setInitialPasswords((current) => ({ ...current, [studentId]: "" }));
      setMessage("Account created. The student must sign in with their Student ID, create a private password, and verify a recovery email before voting.");
      router.refresh();
    } catch {
      setError("Student account provisioning is unavailable.");
    } finally {
      setProvisioningFor(null);
    }
  }

  return (
    <div>
      <section className="mt-8 border border-navy/10 bg-white p-6">
        <h2 className="text-xl font-semibold text-navy">Import authorized roster</h2>
        <p className="mt-2 text-sm leading-6 text-navy/55">
          CSV headers must include <code>full_name</code> and <code>matriculation_number</code>. Uploads are limited to 5 MB and 10,000 rows. Preview validates the file; importing is a single database transaction.
        </p>
        <p className="mt-2 text-xs leading-5 text-navy/45">
          Do not include Student IDs in the roster. During account provisioning, enter the Student ID as a temporary password; it is not saved by this page. The student must replace it and verify an email before accessing the ballot.
          Anyone who has the roster may know these temporary passwords, so keep the roster private and provision accounts only through the trusted admin page.
        </p>
        <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-end">
          <label className="block flex-1">
            <span className="mb-2 block text-xs font-bold uppercase tracking-[0.14em] text-navy/55">UTF-8 CSV file</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                setPreview(null);
                setError("");
              }}
              className="block w-full text-sm text-navy file:mr-4 file:h-11 file:border-0 file:bg-navy file:px-4 file:text-sm file:font-bold file:text-white"
            />
          </label>
          <label className="flex items-center gap-2 pb-3 text-sm text-navy/65">
            <input type="checkbox" checked={updateNames} onChange={(event) => setUpdateNames(event.target.checked)} />
            Update existing names
          </label>
          <button
            type="button"
            disabled={!file || pending}
            onClick={() => void sendRoster("/api/admin/roster/preview")}
            className="action-primary h-11 px-5 text-sm font-bold disabled:opacity-50"
          >
            Preview
          </button>
        </div>
        {preview && (
          <div className="mt-6 border-t border-navy/10 pt-5">
            <p className="text-sm font-semibold text-navy">
              {preview.records} valid records found. {preview.valid ? "Ready to import." : "Resolve errors before importing."}
            </p>
            {preview.errors.length > 0 && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-red">
                {preview.errors.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
              </ul>
            )}
            {preview.preview.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="border-b border-navy/10 text-xs uppercase text-navy/45"><th className="py-2">Full name</th><th className="py-2">Matriculation number</th></tr></thead>
                  <tbody>
                    {preview.preview.map((row) => (
                      <tr key={row.matriculation_number} className="border-b border-navy/5">
                        <td className="py-2 pr-4">{row.full_name}</td>
                        <td className="py-2">{row.matriculation_number}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-xs leading-5 text-navy/45">Existing student records are preserved. Names change only when the checkbox is selected; account links and eligibility are never overwritten by CSV import.</p>
            <button
              type="button"
              disabled={!preview.valid || !file || pending}
              onClick={() => void sendRoster("/api/admin/roster/import")}
              className="action-primary mt-4 h-11 px-5 text-sm font-bold disabled:opacity-50"
            >
              Import roster
            </button>
          </div>
        )}
      </section>

      {message && <p role="status" className="mt-4 border-l-2 border-[#4f9a72] bg-white px-4 py-3 text-sm text-navy">{message}</p>}
      {error && <p role="alert" className="mt-4 border-l-2 border-red bg-white px-4 py-3 text-sm text-navy">{error}</p>}

      <section className="mt-8 border border-navy/10 bg-white">
        <div className="flex flex-col gap-4 border-b border-navy/10 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold text-navy">Student records</h2>
            <p className="mt-1 text-sm text-navy/50">Showing {students.length} of {total} records.</p>
          </div>
          <form className="flex gap-2">
            <input type="search" name="q" defaultValue={query} placeholder="Search matriculation number" className="h-10 border border-navy/15 px-3 text-sm outline-none focus:border-cobalt" />
            <button className="h-10 bg-navy px-4 text-sm font-bold text-white">Search</button>
          </form>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-ivory text-xs uppercase tracking-wide text-navy/45">
              <tr><th className="px-6 py-3">Student</th><th className="px-4 py-3">Eligibility</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Provisioning</th></tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.id} className="border-t border-navy/8">
                  <td className="px-6 py-4">
                    <p className="font-semibold text-navy">{student.full_name}</p>
                    <p className="mt-1 text-xs text-navy/50">{student.matriculation_number}</p>
                  </td>
                  <td className="px-4 py-4">
                    <label className="flex items-center gap-2 text-xs">
                      <input
                        type="checkbox"
                        checked={student.eligible}
                        disabled={pending}
                        onChange={(event) => changeAccess(student, event.target.checked, student.account_status)}
                      />
                      Eligible
                    </label>
                  </td>
                  <td className="px-4 py-4">
                    <select
                      value={student.account_status}
                      disabled={pending}
                      onChange={(event) => changeAccess(student, student.eligible, event.target.value)}
                      className="h-9 border border-navy/15 bg-white px-2 text-xs"
                    >
                      <option value="verified">Verified</option>
                      <option value="suspended">Suspended</option>
                      <option value="disabled">Disabled</option>
                    </select>
                  </td>
                  <td className="px-4 py-4">
                    {student.auth_user_id ? (
                      <span className="text-xs text-navy/50">
                        {student.password_setup_required
                          ? "Password setup pending"
                          : student.email_setup_required
                            ? "Email verification pending"
                            : "Active"}
                      </span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <input
                          type="password"
                          autoComplete="off"
                          autoCapitalize="characters"
                          aria-label={`Temporary Student ID password for ${student.full_name}`}
                          placeholder="Student ID"
                          value={initialPasswords[student.id] ?? ""}
                          onChange={(event) => setInitialPasswords((current) => ({
                            ...current,
                            [student.id]: event.target.value,
                          }))}
                          className="h-9 w-28 border border-navy/15 px-2 text-xs"
                        />
                        <button
                          type="button"
                          disabled={provisioningFor !== null}
                          onClick={() => void provision(student.id)}
                          className="h-9 border border-gold px-3 text-xs font-bold text-navy transition hover:bg-gold-soft disabled:opacity-50"
                        >
                          {provisioningFor === student.id ? "Creating…" : "Create account"}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {!students.length && <tr><td colSpan={4} className="px-6 py-8 text-center text-sm text-navy/50">No matching records.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
