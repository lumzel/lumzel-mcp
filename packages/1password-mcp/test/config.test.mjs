import test from "node:test";
import assert from "node:assert/strict";
import { classifyError, isSessionExpiredError, parseConfig } from "../dist/config.js";

test("parseConfig reads env and CLI overrides", () => {
  const fromEnv = parseConfig([], {
    OP_ACCOUNT_NAME: "保险库",
    OP_INTEGRATION_NAME: "Lumzel",
  });
  assert.equal(fromEnv.accountName, "保险库");
  assert.equal(fromEnv.integrationName, "Lumzel");
  assert.equal(fromEnv.checkMode, false);

  const fromArgs = parseConfig(
    ["--check", "--account", "Personal", "--integration-name=CustomApp"],
    { OP_ACCOUNT_NAME: "Ignored" },
  );
  assert.equal(fromArgs.accountName, "Personal");
  assert.equal(fromArgs.integrationName, "CustomApp");
  assert.equal(fromArgs.checkMode, true);
});

test("classifyError categorizes common 1Password desktop errors", () => {
  const notFound = classifyError(new Error("Error { msg: Account not found }"), "foo");
  assert.equal(notFound.code, "account_not_found");
  assert.match(notFound.message, /"foo"/);

  const disabled = classifyError(new Error("failed to connect to desktop app"));
  assert.equal(disabled.code, "sdk_integration_disabled");

  const expired = new Error("desktop session expired");
  expired.name = "DesktopSessionExpiredError";
  assert.equal(isSessionExpiredError(expired), true);
  assert.equal(classifyError(expired).code, "session_expired");

  const denied = classifyError(new Error("you do not have the right permissions"));
  assert.equal(denied.code, "permission_denied");
});
