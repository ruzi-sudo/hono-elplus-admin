import { API_MESSAGES, type MessageParams } from "./messages.ts";
import { BIZ_CODE, type ApiFieldError, type ApiLocale, type BizCode } from "./types.ts";

/** Negotiate supported languages by quality; unsupported languages use the service default. */
export function apiLocale(header = "", fallback: ApiLocale = "zh"): ApiLocale {
  const languages = header
    .split(",")
    .map((part, index) => {
      const [tag, ...options] = part.trim().split(";");
      const quality = options.find(option => option.trim().startsWith("q="));
      const q = quality ? Number(quality.trim().slice(2)) : 1;
      return { tag: tag.toLowerCase(), q, index };
    })
    .filter(item => Number.isFinite(item.q) && item.q > 0 && item.q <= 1)
    .toSorted((a, b) => b.q - a.q || a.index - b.index);
  for (const { tag } of languages) {
    if (/^zh(?:-[a-z0-9]{1,8})*$/.test(tag)) return "zh";
    if (/^en(?:-[a-z0-9]{1,8})*$/.test(tag)) return "en";
  }
  return fallback;
}

/** Accept bounded opaque IDs only; invalid upstream IDs must be replaced by the caller. */
export function validRequestId(value: string | undefined): boolean {
  return !!value && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
}

/** Translate a numeric business code; unknown codes fall back to the safe internal-error message. */
export function apiMessage(code: number, locale = "zh", params: MessageParams = {}): string {
  const pair = Object.hasOwn(API_MESSAGES, code)
    ? API_MESSAGES[code as BizCode]
    : API_MESSAGES[BIZ_CODE.INTERNAL_ERROR];
  return pair[locale.startsWith("en") ? 1 : 0].replace(/\{(\w+)\}/g, (placeholder, name) =>
    Object.hasOwn(params, name) ? String(params[name]).slice(0, 128) : placeholder
  );
}

/** Standard API response, independent of a web framework. */
export function apiEnvelope<T = Record<string, never>>(
  code: number,
  requestId: string,
  locale: string,
  params: MessageParams = {},
  data: T = {} as T,
  errors?: ApiFieldError[]
) {
  return {
    code,
    msg: apiMessage(code, locale, params),
    ...(Object.keys(params).length ? { msgParams: params } : {}),
    ...(code !== BIZ_CODE.OK && errors?.length ? { errors } : {}),
    data: code === BIZ_CODE.OK ? data : null,
    requestId
  };
}

/** Merge a cache negotiation dimension without replacing CORS or wildcard variation. */
export function apiVary(existing: string | null): string {
  const fields = (existing ?? "")
    .split(",")
    .map(field => field.trim())
    .filter(Boolean);
  if (!fields.some(field => field === "*" || field.toLowerCase() === "accept-language")) {
    fields.push("Accept-Language");
  }
  return fields.join(", ");
}

/** Convert validator issues into bounded paths and localized generic messages only. */
export function apiFieldErrors(
  issues: readonly { path: readonly PropertyKey[]; code: string }[],
  locale: ApiLocale
): ApiFieldError[] {
  return issues.slice(0, 50).map(issue => ({
    field: issue.path
      .map(part =>
        typeof part === "number" || /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(String(part))
          ? String(part)
          : "_"
      )
      .join(".")
      .slice(0, 256),
    code: issue.code,
    msg: apiMessage(BIZ_CODE.INVALID_PARAMS, locale)
  }));
}
