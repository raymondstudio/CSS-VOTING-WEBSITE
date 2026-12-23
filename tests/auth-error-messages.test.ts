import assert from "node:assert/strict";
import test from "node:test";
import {
  getEmailUpdateErrorMessage,
  getPasswordUpdateErrorMessage,
  getSafeAuthErrorDetails,
} from "../lib/auth-error-messages";

test("maps common password setup failures to actionable, credential-safe messages", () => {
  assert.match(getPasswordUpdateErrorMessage({ code: "weak_password" }), /stronger password/);
  assert.match(getPasswordUpdateErrorMessage({ code: "same_password" }), /different from your current password/);
  assert.match(getPasswordUpdateErrorMessage({ code: "session_not_found" }), /sign-in has expired/);
  assert.match(getPasswordUpdateErrorMessage({ status: 422 }), /HTTP 422/);
  assert.match(getPasswordUpdateErrorMessage({ name: "AuthRetryableFetchError" }), /could not be reached/);
});

test("maps email update failures without exposing the submitted address", () => {
  const message = getEmailUpdateErrorMessage({
    code: "email_exists",
    message: "private@example.com already exists",
  });
  assert.match(message, /already associated with an account/);
  assert.doesNotMatch(message, /private@example\.com/);
  assert.match(getEmailUpdateErrorMessage({ code: "over_email_send_rate_limit" }), /Wait a while/);
});

test("logs only a safe Auth status and code", () => {
  assert.deepEqual(
    getSafeAuthErrorDetails({
      status: 422,
      code: "email_exists",
      name: "AuthApiError",
      message: "private@example.com already exists",
    }),
    { status: 422, code: "email_exists", name: "AuthApiError" },
  );
  assert.deepEqual(getSafeAuthErrorDetails({ status: 500, code: "unsafe code!" }), { status: 500 });
});
