const SENSITIVE_KEY_PATTERN = /password|activation|token|secret|service_role|authorization|cookie|email/i;

export function getStudentVotingErrorMessage(rawMessage: string | undefined | null): string {
  const message = (rawMessage ?? "").toLowerCase();

  if (message.includes("already been submitted")) {
    return "You have already submitted your ballot.";
  }
  if (message.includes("account setup is incomplete")) {
    return "Complete your password and email verification setup before voting.";
  }
  if (message.includes("not linked to an authorized student")) {
    return "Your session has expired. Please sign in again.";
  }
  if (message.includes("not accepting draft") || message.includes("not accepting finalized")) {
    return "Voting is not currently open for this election.";
  }
  if (message.includes("paused")) {
    return "Voting is temporarily paused.";
  }
  if (message.includes("not eligible for this election") || message.includes("not eligible to vote")) {
    return "You are not currently eligible to vote in this election. Contact the election administrator if you believe this is incorrect.";
  }
  if (message.includes("maximum of") && message.includes("candidate selection")) {
    return rawMessage!.trim();
  }
  if (message.includes("valid selection is required")) {
    return "Please make a valid selection for every required position before submitting.";
  }
  if (message.includes("invalid candidate selection") || message.includes("disqualified")) {
    return "One of your selected candidates is no longer available. Please review your ballot and try again.";
  }
  if (message.includes("position is inactive")) {
    return "This position is no longer active. Please reload your ballot.";
  }
  if (message.includes("draft ballot not found")) {
    return "We couldn't load your ballot. Please reload the page and try again.";
  }
  if (message.includes("jwt expired") || message.includes("session")) {
    return "Your session has expired. Please sign in again.";
  }

  return "We couldn't update your ballot. Please check the election status and try again.";
}

export function getAdminActionErrorMessage(
  rawMessage: string | undefined | null,
  fallback: string,
): string {
  const raw = (rawMessage ?? "").trim();
  const message = raw.toLowerCase();

  if (!raw) return fallback;

  if (message.includes("permission") || message.includes("only main administrators") || message.includes("access denied")) {
    return "You do not have permission to perform this action.";
  }
  if (message.includes("duplicate key") && message.includes("matriculation")) {
    return "A student with this matriculation number already exists.";
  }
  if (message.includes("duplicate key") && message.includes("student_id_number")) {
    return "That Student ID is already assigned to another student record.";
  }
  if (message.includes("every active position needs an eligible candidate")) {
    return "Add at least one active, non-disqualified candidate to every active position before opening voting.";
  }
  if (message.includes("invalid election state transition")) {
    return "That election status change is not allowed from the current state.";
  }
  if (message.includes("publish and make the election visible")) {
    return "Make the election visible before opening voting.";
  }
  if (message.includes("within the configured election window")) {
    return "Voting can only be opened between the configured start and end dates. Update the election schedule first.";
  }
  if (message.includes("positions are locked")) {
    return "Positions cannot be modified after voting opens.";
  }
  if (message.includes("candidates cannot be added after voting opens")) {
    return "Candidates cannot be added after voting opens.";
  }
  if (message.includes("candidates cannot be deleted after voting opens")) {
    return "Candidates cannot be deleted after voting opens. Disqualify the candidate instead.";
  }
  if (message.includes("only draft or upcoming elections can be deleted")) {
    return "Only draft or upcoming elections can be deleted. Archive this election instead.";
  }
  if (message.includes("ballot activity cannot be deleted")) {
    return "This election already has ballot activity and cannot be deleted. Archive or hide it instead.";
  }
  if (message.includes("already provisioned")) {
    return "This student account has already been provisioned.";
  }
  if (message.includes("eligibility cannot be revoked after a ballot")) {
    return "Eligibility cannot be revoked after the student has submitted a ballot.";
  }
  if (message.includes("future resume date")) {
    return "Select a future resume date and time when pausing voting.";
  }

  // Avoid surfacing raw Postgres/PostgREST internals or stack traces.
  if (
    message.includes("syntax error") ||
    message.includes("relation ") ||
    message.includes("column ") ||
    message.includes("constraint ") ||
    message.includes("pg_") ||
    message.includes("schema") ||
    message.includes("stack") ||
    raw.length > 220
  ) {
    return fallback;
  }

  return raw;
}

export function logServerError(
  scope: string,
  error: unknown,
  context?: Record<string, string | number | boolean | null | undefined>,
) {
  const safeContext: Record<string, string | number | boolean | null | undefined> = {};
  if (context) {
    for (const [key, value] of Object.entries(context)) {
      if (!SENSITIVE_KEY_PATTERN.test(key)) {
        safeContext[key] = value;
      }
    }
  }
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);

  console.error(`[${scope}]`, message, Object.keys(safeContext).length ? safeContext : "");
}
