/** Classify known database/network availability codes through bounded cause chains. */
export function isDependencyUnavailable(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 4) return false;
  const { code, cause } = error as { code?: string; cause?: unknown };
  return (
    [
      "ECONNREFUSED",
      "ECONNRESET",
      "ETIMEDOUT",
      "ENOTFOUND",
      "EAI_AGAIN",
      "PROTOCOL_CONNECTION_LOST",
      "ER_CON_COUNT_ERROR",
      "ER_ACCESS_DENIED_ERROR",
      "ER_BAD_DB_ERROR"
    ].includes(code ?? "") || isDependencyUnavailable(cause, depth + 1)
  );
}
