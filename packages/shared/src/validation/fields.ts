import { z } from "zod";

/** Minimum length for passwords. */
export const PASSWORD_MIN_LENGTH = 6;
/** Maximum length for passwords. */
export const PASSWORD_MAX_LENGTH = 128;
/** Username rule for authentication and user forms. */
export const UsernameSchema = z.string().min(2).max(64);
/** bcrypt only hashes the first 72 UTF-8 bytes; new credentials must fit in full. */
export const PASSWORD_MAX_BYTES = 72;
/** Existing credentials are verified as entered, independently of the new-password policy. */
export const ExistingPasswordSchema = z.string().min(1);
/** Shared write policy for registration, user creation and password replacement. */
export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH)
  .refine(password => new TextEncoder().encode(password).byteLength <= PASSWORD_MAX_BYTES, {
    message: "Password must not exceed 72 UTF-8 bytes"
  });
/** Email format and storage length accepted by user forms. */
export const EmailSchema = z.string().email().max(128);
