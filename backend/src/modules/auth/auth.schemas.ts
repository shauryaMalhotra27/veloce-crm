import { z } from 'zod';

export const RegisterSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  organizationName: z.string().trim().min(2).max(120),
});

export const LoginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

export const SwitchOrgSchema = z.object({
  organizationId: z.string().uuid(),
});

export const ForgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export type RegisterDto = z.infer<typeof RegisterSchema>;
export type LoginDto = z.infer<typeof LoginSchema>;
export type SwitchOrgDto = z.infer<typeof SwitchOrgSchema>;
export type ForgotPasswordDto = z.infer<typeof ForgotPasswordSchema>;
