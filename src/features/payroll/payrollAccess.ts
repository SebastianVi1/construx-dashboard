import { canPerform, type MyAccess } from '../permissions/can'

/** The Payroll page lists everyone's bank details: company-wide VIEW_PAYROLL_DATA only (ADR 0016). */
export function seesPayroll(access: MyAccess | null): boolean {
  return canPerform(access, 'VIEW_PAYROLL_DATA')
}

/** Adding, changing and removing details needs MANAGE_PAYROLL_DATA; viewing alone is read only. */
export function managesPayroll(access: MyAccess | null): boolean {
  return canPerform(access, 'MANAGE_PAYROLL_DATA')
}
