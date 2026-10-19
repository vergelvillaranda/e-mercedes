import { z } from "zod";
export const loginSchema = z.object({
  email: z.email().max(254).trim(),
  // Never trim or normalize passwords.
  password: z.string().min(1).max(1024),
});
export type LoginState = { error?: string; fieldErrors?: { email?: string; password?: string } };
