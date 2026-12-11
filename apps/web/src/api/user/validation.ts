import { z } from "zod";

const ResponseEnvelopeSchema = z.object({
  code: z.number().int(),
  msg: z.string(),
  data: z.unknown(),
  requestId: z.string().optional(),
  messageKey: z.string().optional(),
  msgParams: z.record(z.string(), z.union([z.string(), z.number()])).optional()
});

/** Validate authentication responses before credentials reach session state. */
export function parseAuthResponse<T>(value: unknown, schema: z.ZodType<T>) {
  const envelope = ResponseEnvelopeSchema.safeParse(value);
  if (!envelope.success) throw new Error("Invalid authentication response");
  if (envelope.data.code !== 0) throw envelope.data;
  const data = schema.safeParse(envelope.data.data);
  // Never expose the raw response or Zod issues: credentials may be present.
  if (!data.success) throw new Error("Invalid authentication response");
  return {
    ...envelope.data,
    code: envelope.data.code,
    msg: envelope.data.msg,
    // These authentication schemas have only required fields. Zod 3 loses that
    // distinction in consumers with strictNullChecks disabled; parsing above proves it.
    data: data.data as Required<T>
  };
}
