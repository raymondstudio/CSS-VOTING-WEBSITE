import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluateStudentEligibility } from "../lib/eligibility";
import { getAdminActionErrorMessage, getStudentVotingErrorMessage } from "../lib/error-messages";

const verifiedStudent = {
  eligible: true,
  account_status: "verified",
  password_setup_required: false,
  email_setup_required: false,
};

test("globally eligible student with NO election_eligibility row (null) is eligible on upcoming election", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "upcoming" },
    electionSpecificEligible: null,
    submitted: false,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "eligible_upcoming");
  assert.match(result.message, /eligible to vote/i);
});

test("globally eligible student with NO election_eligibility row (null) can vote on open election", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "open" },
    electionSpecificEligible: null,
    submitted: false,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, true);
  assert.equal(result.reason, "eligible_open");
});

test("student with explicit election eligibility = false is denied", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "open" },
    electionSpecificEligible: false,
    submitted: false,
  });

  assert.equal(result.eligible, false);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "election_excluded");
});

test("student with explicit election eligibility = true (restored) can vote on open election", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "open" },
    electionSpecificEligible: true,
    submitted: false,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, true);
  assert.equal(result.reason, "eligible_open");
});

test("suspended student is blocked even if election is open", () => {
  const result = evaluateStudentEligibility({
    student: { ...verifiedStudent, account_status: "suspended" },
    election: { status: "open" },
    electionSpecificEligible: true,
  });

  assert.equal(result.eligible, false);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "account_suspended");
  assert.match(result.message, /suspended/i);
});

test("disabled student is blocked even if election is open", () => {
  const result = evaluateStudentEligibility({
    student: { ...verifiedStudent, account_status: "disabled" },
    election: { status: "open" },
    electionSpecificEligible: true,
  });

  assert.equal(result.eligible, false);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "account_disabled");
  assert.match(result.message, /disabled/i);
});

test("student with incomplete password or email setup is blocked", () => {
  const passwordPending = evaluateStudentEligibility({
    student: { ...verifiedStudent, password_setup_required: true },
    election: { status: "open" },
  });
  const emailPending = evaluateStudentEligibility({
    student: { ...verifiedStudent, email_setup_required: true },
    election: { status: "open" },
  });

  assert.equal(passwordPending.eligible, false);
  assert.equal(passwordPending.reason, "setup_required");
  assert.equal(emailPending.eligible, false);
  assert.equal(emailPending.reason, "setup_required");
});

test("student on paused election remains eligible but cannot submit", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "paused" },
    electionSpecificEligible: null,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "eligible_paused");
  assert.match(result.message, /paused/i);
});

test("student on closed election remains eligible but cannot submit", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "closed" },
    electionSpecificEligible: null,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "eligible_closed");
});

test("student who already submitted cannot submit twice", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: { status: "open" },
    electionSpecificEligible: null,
    submitted: true,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, false);
  assert.equal(result.submitted, true);
  assert.equal(result.reason, "already_voted");
  assert.match(result.message, /already submitted/i);
});

test("student with no open election sees clear empty state instead of ineligible error", () => {
  const result = evaluateStudentEligibility({
    student: verifiedStudent,
    election: null,
  });

  assert.equal(result.eligible, true);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "no_election");
  assert.equal(result.message, "There is currently no open election.");
});

test("globally ineligible student is still denied when no override row exists", () => {
  const result = evaluateStudentEligibility({
    student: { ...verifiedStudent, eligible: false },
    election: { status: "open" },
    electionSpecificEligible: null,
  });

  assert.equal(result.eligible, false);
  assert.equal(result.canVote, false);
  assert.equal(result.reason, "globally_ineligible");
});

test("student voting error messages never expose raw Postgres internals", () => {
  assert.equal(
    getStudentVotingErrorMessage("Ballot has already been submitted"),
    "You have already submitted your ballot.",
  );
  assert.equal(
    getStudentVotingErrorMessage("syntax error at or near SELECT from pg_tables"),
    "We couldn't update your ballot. Please check the election status and try again.",
  );
});

test("admin action error messages map known failures and hide SQL internals", () => {
  assert.match(
    getAdminActionErrorMessage(
      "duplicate key value violates unique constraint authorized_students_matriculation_number_key",
      "Fallback",
    ),
    /matriculation number already exists/i,
  );
  assert.equal(
    getAdminActionErrorMessage(
      "ERROR: relation public.some_internal_table does not exist",
      "Operation failed.",
    ),
    "Operation failed.",
  );
});
