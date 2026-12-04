import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 10;
/** bcrypt only hashes the first 72 bytes, so longer input would be silently truncated. */
export const PASSWORD_MAX_BYTES = 72;

const encoder = new TextEncoder();

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine((value) => encoder.encode(value).length <= PASSWORD_MAX_BYTES, {
    message: `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
  })
  .refine((value) => value.trim().length > 0 && new Set(value).size > 1, {
    message: "Password is too simple",
  });
