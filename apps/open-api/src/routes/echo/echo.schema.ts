import { z } from "@hono/zod-openapi";

const CONTROL_CHAR_REGEX = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const METADATA_KEY_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;
const FORBIDDEN_METADATA_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

const MetadataValueSchema = z.union([
  z
    .string()
    .max(128)
    .refine((val) => !CONTROL_CHAR_REGEX.test(val), {
      message: "Metadata string value must not contain control characters",
    }),
  z.number().finite(),
  z.boolean(),
]);

export const EchoRequestBodySchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((val) => !CONTROL_CHAR_REGEX.test(val), {
        message: "Message must not contain control characters",
      })
      .openapi({
        description: "待回执验证的业务消息（1-500 字符）",
        example: "Hello Open API",
      }),
    metadata: z
      .record(z.string(), MetadataValueSchema)
      .optional()
      .superRefine((record, ctx) => {
        if (!record) return;
        const keys = Object.keys(record);
        if (keys.length > 10) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Metadata must contain at most 10 entries",
          });
          return;
        }
        for (const key of keys) {
          if (
            FORBIDDEN_METADATA_KEYS.has(key) ||
            !METADATA_KEY_REGEX.test(key)
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [key],
              message: `Invalid metadata key: ${key}`,
            });
          }
        }
      })
      .openapi({
        description: "可选扩展键值元数据（最多 10 项）",
        example: { env: "staging", retries: 0 },
      }),
  })
  .strict()
  .openapi("EchoRequestBody");

export const EchoDataSchema = z
  .object({
    requestId: z.string().openapi({
      description: "服务端链路追踪请求 ID",
      example: "9f1c2e3a-4b5d-6e7f-8a9b-0c1d2e3f4a5b",
    }),
    appKey: z.string().openapi({
      description: "通过验签的调用方应用标识",
      example: "demo_partner_app",
    }),
    message: z.string().openapi({
      description: "服务端接收并规范化后的消息正文",
      example: "Hello Open API",
    }),
    metadataKeys: z.array(z.string()).openapi({
      description: "接收到的扩展元数据键名列表（字典序）",
      example: ["env", "retries"],
    }),
    bodySha256: z.string().openapi({
      description: "服务端校验通过的原始请求体 SHA-256 摘要",
      example:
        "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    }),
    receivedAt: z.string().openapi({
      description: "服务端接收时间（UTC ISO 8601）",
      example: "2026-12-25T02:30:05.000Z",
    }),
  })
  .openapi("OpenApiEchoData");

export const EchoResponseSchema = z
  .object({
    data: EchoDataSchema,
  })
  .openapi("OpenApiEchoResponse");
