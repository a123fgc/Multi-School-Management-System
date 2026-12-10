import { z } from 'zod';

const email = z.string()
  .trim()
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());

const loginPassword = z.string().min(1).max(1024);
const resetToken = z.string().length(64).regex(/^[a-f0-9]{64}$/i).transform((value) => value.toLowerCase());
const newPassword = z.string()
  .min(12)
  .max(72)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Password must be no more than 72 UTF-8 bytes.',
  });
const refreshToken = z.string().min(20).max(4096);

export const loginSchema = z.object({
  email,
  password: loginPassword,
}).strict();

export const refreshSchema = z.object({ refreshToken }).strict();
export const logoutSchema = refreshSchema;

export const changePasswordSchema = z.object({
  currentPassword: loginPassword,
  newPassword,
}).strict();

export const resetPasswordSchema = z.object({
  token: resetToken,
  newPassword,
}).strict();

export const userIdParamsSchema = z.object({
  userId: z.string().uuid(),
}).strict();

export const schoolIdParamsSchema = z.object({
  schoolId: z.string().uuid(),
}).strict();
