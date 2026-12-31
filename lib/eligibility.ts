export type StudentEligibilityInput = {
  student: {
    eligible: boolean;
    account_status: string;
    password_setup_required: boolean;
    email_setup_required: boolean;
  };
  election: {
    status: string;
  } | null;
  /**
   * Election-specific eligibility override from election_eligibility.
   * null / undefined means no override row exists and defaults to true.
   */
  electionSpecificEligible?: boolean | null;
  submitted?: boolean;
};

export type EligibilityReason =
  | "eligible_open"
  | "eligible_upcoming"
  | "eligible_paused"
  | "eligible_closed"
  | "already_voted"
  | "no_election"
  | "account_suspended"
  | "account_disabled"
  | "setup_required"
  | "globally_ineligible"
  | "election_excluded";

export type StudentEligibilityResult = {
  eligible: boolean;
  canVote: boolean;
  submitted: boolean;
  reason: EligibilityReason;
  label: string;
  message: string;
};

/**
 * Shared eligibility evaluator mirroring public.get_student_vote_status().
 * Missing election-specific eligibility rows default to true.
 * Separates student eligibility from whether voting is currently open.
 */
export function evaluateStudentEligibility({
  student,
  election,
  electionSpecificEligible = null,
  submitted = false,
}: StudentEligibilityInput): StudentEligibilityResult {
  // 1. Account security restrictions always take precedence.
  if (student.account_status === "suspended") {
    return {
      eligible: false,
      canVote: false,
      submitted: Boolean(submitted),
      reason: "account_suspended",
      label: "Account suspended",
      message: "Your account has been suspended. Contact the election administrator.",
    };
  }

  if (student.account_status === "disabled") {
    return {
      eligible: false,
      canVote: false,
      submitted: Boolean(submitted),
      reason: "account_disabled",
      label: "Account disabled",
      message: "Your account has been disabled. Contact the election administrator.",
    };
  }

  if (student.account_status !== "verified") {
    return {
      eligible: false,
      canVote: false,
      submitted: Boolean(submitted),
      reason: "setup_required",
      label: "Awaiting verification",
      message: "Your account is awaiting verification.",
    };
  }

  if (student.password_setup_required || student.email_setup_required) {
    return {
      eligible: false,
      canVote: false,
      submitted: Boolean(submitted),
      reason: "setup_required",
      label: "Setup required",
      message: "Complete your password and email verification setup before voting.",
    };
  }

  // 2. Global student eligibility check.
  if (!student.eligible) {
    return {
      eligible: false,
      canVote: false,
      submitted: Boolean(submitted),
      reason: "globally_ineligible",
      label: "Not eligible",
      message: "Your student record is currently marked ineligible to vote. Contact the election administrator if you believe this is incorrect.",
    };
  }

  // 3. No visible/active election at all — do NOT tell a valid student they are ineligible.
  if (!election) {
    return {
      eligible: true,
      canVote: false,
      submitted: false,
      reason: "no_election",
      label: "Eligible student",
      message: "There is currently no open election.",
    };
  }

  // 4. Explicit election-specific exclusion (null/undefined defaults to true).
  const isElectionEligible = electionSpecificEligible ?? true;
  if (!isElectionEligible) {
    return {
      eligible: false,
      canVote: false,
      submitted: Boolean(submitted),
      reason: "election_excluded",
      label: "Excluded from election",
      message: "Your eligibility for this specific election has been revoked by an administrator. Contact the election administrator if you believe this is incorrect.",
    };
  }

  // 5. Already submitted ballot.
  if (submitted) {
    return {
      eligible: true,
      canVote: false,
      submitted: true,
      reason: "already_voted",
      label: "Ballot submitted",
      message: "You have already submitted your ballot.",
    };
  }

  // 6. Voting availability based on election lifecycle status.
  switch (election.status) {
    case "open":
      return {
        eligible: true,
        canVote: true,
        submitted: false,
        reason: "eligible_open",
        label: "Eligible to vote",
        message: "Voting is open. You may start or continue your ballot.",
      };
    case "upcoming":
      return {
        eligible: true,
        canVote: false,
        submitted: false,
        reason: "eligible_upcoming",
        label: "Eligible (upcoming)",
        message: "You are eligible to vote. Voting has not started yet.",
      };
    case "paused":
      return {
        eligible: true,
        canVote: false,
        submitted: false,
        reason: "eligible_paused",
        label: "Eligible (paused)",
        message: "Voting is temporarily paused.",
      };
    case "closed":
    case "results_published":
      return {
        eligible: true,
        canVote: false,
        submitted: false,
        reason: "eligible_closed",
        label: "Eligible (closed)",
        message: "Voting for this election has closed.",
      };
    default:
      return {
        eligible: true,
        canVote: false,
        submitted: false,
        reason: "no_election",
        label: "Eligible student",
        message: "There is currently no open election.",
      };
  }
}
