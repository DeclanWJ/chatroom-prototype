import { z } from 'zod';

const username = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[a-zA-Z0-9_]+$/);

export const registerSchema = z.object({
  username,
  password: z.string().min(12).max(128),
});
export const loginSchema = z.object({
  username,
  password: z.string().min(1).max(128),
});

export type Credentials = z.infer<typeof registerSchema>;
