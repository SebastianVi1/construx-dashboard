import { z } from 'zod'
import { TEXT_LIMITS } from '../../components/form'

export type ValidationMessages = {
  nameRequired: string
  nameMax: string
  emailRequired: string
  emailInvalid: string
  passwordRequired: string
  passwordMin: string
  passwordMax: string
  passwordUppercase: string
  passwordNumber: string
  passwordMismatch: string
}

const uppercase = /[A-Z]/
const number = /[0-9]/

export type LoginInput = { email: string; password: string }
export type RegistrationInput = { name: string; email: string; password: string }

export function makeLoginSchema(messages: ValidationMessages) {
  return z.object({
    email: z.string().trim().min(1, messages.emailRequired).max(TEXT_LIMITS.email, messages.emailInvalid).email(messages.emailInvalid),
    password: z.string().min(1, messages.passwordRequired)
      .regex(uppercase, messages.passwordUppercase)
      .regex(number, messages.passwordNumber),
  })
}

export function makeRegistrationSchema(messages: ValidationMessages) {
  return z
    .object({
      name: z.string().trim().min(1, messages.nameRequired).max(TEXT_LIMITS.personName, messages.nameMax),
      email: z.string().trim().min(1, messages.emailRequired).max(TEXT_LIMITS.email, messages.emailInvalid).email(messages.emailInvalid),
      password: z.string().min(12, messages.passwordMin).max(72, messages.passwordMax)
        .regex(uppercase, messages.passwordUppercase)
        .regex(number, messages.passwordNumber),
      confirmPassword: z.string(),
    })
    .refine((values) => values.confirmPassword === values.password, {
      message: messages.passwordMismatch,
      path: ['confirmPassword'],
    })
}

export function makeForgotPasswordSchema(messages: ValidationMessages) {
  return z.object({
    email: z.string().trim().min(1, messages.emailRequired).max(TEXT_LIMITS.email, messages.emailInvalid).email(messages.emailInvalid),
  })
}

export function makeResetPasswordSchema(messages: ValidationMessages) {
  return z
    .object({
      newPassword: z.string().min(12, messages.passwordMin).max(72, messages.passwordMax)
        .regex(uppercase, messages.passwordUppercase)
        .regex(number, messages.passwordNumber),
      confirmPassword: z.string(),
    })
    .refine((values) => values.confirmPassword === values.newPassword, {
      message: messages.passwordMismatch,
      path: ['confirmPassword'],
    })
}

export const problemSchema = z.object({
  title: z.string().optional(),
  detail: z.string().optional(),
  status: z.number().int().optional(),
})

export const userSchema = z.object({
  id: z.union([z.string(), z.number()]),
  email: z.string().email(),
  platformAdmin: z.boolean().optional(),
})

export type CurrentUser = z.infer<typeof userSchema>
