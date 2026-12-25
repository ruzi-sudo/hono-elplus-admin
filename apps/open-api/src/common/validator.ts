import { zValidator as zv } from "@hono/zod-validator";
import type { Context, ValidationTargets } from "hono";
import type * as z from "zod";

export interface ZodIssueLike {
  code: string;
  path: readonly PropertyKey[];
  message: string;
}

const DEFAULT_ZOD_PREFIXES = [
  "Invalid input: ",
  "Too small: ",
  "Too big: ",
  "Invalid ",
  "Unrecognized key",
  "Expected ",
  "String must ",
  "Number must ",
  "Array must ",
  "BigInt must ",
  "Set must ",
  "Not multiple of ",
  "Input not instance of ",
];

const DEFAULT_ZOD_EXACT_MESSAGES = new Set(["Required", "Invalid"]);

export function formatIssuePath(path: readonly PropertyKey[]): string {
  return path
    .map((segment) =>
      typeof segment === "symbol"
        ? (segment.description ?? "")
        : String(segment),
    )
    .filter(Boolean)
    .join(".");
}

function isCustomIssueMessage(issue: ZodIssueLike): boolean {
  if (issue.code === "custom") {
    return true;
  }
  if (DEFAULT_ZOD_EXACT_MESSAGES.has(issue.message)) {
    return false;
  }
  return !DEFAULT_ZOD_PREFIXES.some((prefix) =>
    issue.message.startsWith(prefix),
  );
}

export function formatZodIssue(issue: ZodIssueLike): string {
  const field = formatIssuePath(issue.path);

  if (!field || isCustomIssueMessage(issue)) {
    return issue.message;
  }

  if (issue.message.startsWith("Invalid input: ")) {
    const rest = issue.message.slice("Invalid input: ".length);
    return `Invalid input: the field ${field} ${rest}`;
  }

  if (issue.message.startsWith("Expected ")) {
    const rest = `expected ${issue.message.slice("Expected ".length)}`;
    return `Invalid input: the field ${field} ${rest}`;
  }

  return `Invalid input: the field ${field} (${issue.message})`;
}

export function formatZodError(error: { issues: readonly ZodIssueLike[] }) {
  const firstIssue = error.issues[0];
  const message = firstIssue
    ? formatZodIssue(firstIssue)
    : "Invalid request parameters";

  return {
    code: 422,
    message,
  };
}

export function validatorParamsHook(
  result: {
    success: boolean;
    target?: string;
    error?: { issues: readonly ZodIssueLike[] };
  },
  c: Context,
) {
  if (!result.success) {
    return c.json(
      result.error
        ? formatZodError(result.error)
        : { code: 422, message: "Invalid request parameters" },
      422,
    );
  }
}

export const zValidator = <
  T extends z.ZodTypeAny,
  Target extends keyof ValidationTargets,
>(
  target: Target,
  schema: T,
) => {
  return zv(target, schema, (result, c: Context) => {
    if (!result.success) {
      return c.json(formatZodError(result.error), 422);
    }
  });
};
