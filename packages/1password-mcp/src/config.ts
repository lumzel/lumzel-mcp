export interface ServerConfig {
  accountName: string;
  integrationName: string;
  integrationVersion: string;
  checkMode: boolean;
}

export type AuthErrorCode =
  | "missing_account_name"
  | "account_not_found"
  | "sdk_integration_disabled"
  | "session_expired"
  | "permission_denied"
  | "unknown";

export interface ClassifiedError {
  code: AuthErrorCode;
  message: string;
  raw: string;
}

export function parseConfig(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  let accountName = (env.OP_ACCOUNT_NAME ?? "").trim();
  let integrationName = (env.OP_INTEGRATION_NAME ?? "Lumzel").trim() || "Lumzel";
  const integrationVersion = (env.OP_INTEGRATION_VERSION ?? "0.1.0").trim() || "0.1.0";
  let checkMode = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--check") {
      checkMode = true;
    } else if (arg === "--account" && i + 1 < argv.length) {
      accountName = argv[++i].trim();
    } else if (arg.startsWith("--account=")) {
      accountName = arg.slice("--account=".length).trim();
    } else if (arg === "--integration-name" && i + 1 < argv.length) {
      integrationName = argv[++i].trim() || integrationName;
    } else if (arg.startsWith("--integration-name=")) {
      integrationName = arg.slice("--integration-name=".length).trim() || integrationName;
    }
  }

  return {
    accountName,
    integrationName,
    integrationVersion,
    checkMode,
  };
}

export function isSessionExpiredError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name ?? "") : "";
  const message = err instanceof Error ? err.message : String(err);
  return (
    name === "DesktopSessionExpiredError" ||
    name === "AuthExpiredError" ||
    /session.*expired|auth.*expired|desktop session/i.test(message)
  );
}

export function classifyError(err: unknown, accountName?: string): ClassifiedError {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes("account not found")) {
    const hintName = accountName ? `"${accountName}"` : "the configured account";
    return {
      code: "account_not_found",
      message: `1Password account ${hintName} was not found in the desktop app. Check the exact account name shown at the top-left of 1Password.`,
      raw,
    };
  }

  if (
    lower.includes("integrate with") ||
    lower.includes("desktop app") ||
    lower.includes("connection refused") ||
    lower.includes("failed to connect") ||
    lower.includes("not running") ||
    lower.includes("sdk integration")
  ) {
    return {
      code: "sdk_integration_disabled",
      message:
        "Could not connect to the 1Password desktop app. Open 1Password and enable Settings → Developer → Integrate with 1Password SDKs.",
      raw,
    };
  }

  if (isSessionExpiredError(err)) {
    return {
      code: "session_expired",
      message:
        "1Password desktop session expired or locked. Unlock 1Password and confirm the biometric prompt.",
      raw,
    };
  }

  if (
    lower.includes("permission") ||
    lower.includes("operation not permitted") ||
    lower.includes("denied") ||
    lower.includes("canceled") ||
    lower.includes("cancelled")
  ) {
    return {
      code: "permission_denied",
      message:
        "1Password authorization was denied or lacks permission for this vault/item. Please approve the prompt in 1Password.",
      raw,
    };
  }

  return {
    code: "unknown",
    message: raw || "Unknown 1Password SDK error.",
    raw,
  };
}
