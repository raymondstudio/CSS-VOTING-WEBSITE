type AuthErrorDetails = {
  status?: number;
  code?: string;
  name?: string;
  message?: string;
};

function getSafeCode(error: AuthErrorDetails) {
  return error.code && /^[a-z0-9_]{1,64}$/i.test(error.code)
    ? error.code.toLowerCase()
    : undefined;
}

export function getSafeAuthErrorDetails(error: AuthErrorDetails) {
  const code = getSafeCode(error);
  const name = error.name && /^[a-z0-9_]{1,64}$/i.test(error.name)
    ? error.name
    : undefined;
  return {
    ...(typeof error.status === "number" ? { status: error.status } : {}),
    ...(code ? { code } : {}),
    ...(name ? { name } : {}),
  };
}

export function getPasswordUpdateErrorMessage(error: AuthErrorDetails) {
  const code = getSafeCode(error);
  switch (code) {
    case "weak_password":
      return "Choose a stronger password and try again.";
    case "same_password":
      return "Choose a password different from your current password.";
    case "session_not_found":
    case "refresh_token_not_found":
      return "Your sign-in has expired. Sign in again with your latest password and retry.";
    default:
      if (code) {
        return `The password service rejected this change (${code}). Contact an administrator with this error code.`;
      }
      if (typeof error.status === "number") {
        return `The password service could not complete this change (HTTP ${error.status}). Contact an administrator with this error code.`;
      }
      return error.name === "AuthRetryableFetchError"
        ? "The password service could not be reached. Check your connection and try again."
        : "The password service could not complete this change. Contact an administrator and try again.";
  }
}

export function getEmailUpdateErrorMessage(error: AuthErrorDetails) {
  const code = getSafeCode(error);
  switch (code) {
    case "email_exists":
    case "user_already_exists":
      return "That email address is already associated with an account. Use a different personal email address.";
    case "email_address_invalid":
      return "Enter a valid personal email address.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Too many verification attempts. Wait a while before requesting another code.";
    case "session_not_found":
    case "refresh_token_not_found":
      return "Your sign-in has expired. Sign in again and request a new verification code.";
    default:
      if (code) {
        return `The email service rejected this request (${code}). Contact an administrator with this error code.`;
      }
      if (typeof error.status === "number") {
        return `The email service could not complete this request (HTTP ${error.status}). Contact an administrator with this error code.`;
      }
      return error.name === "AuthRetryableFetchError"
        ? "The email service could not be reached. Check your connection and try again."
        : "A verification code could not be sent. Check the email and try again.";
  }
}
