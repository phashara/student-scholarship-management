import { HttpsError } from 'firebase-functions/v2/https';

export type Role = 'admin' | 'donation_admin' | 'scholarship_admin';
export type RoleChanges = Partial<Record<Role, boolean>>;
const roles: readonly Role[] = ['admin', 'donation_admin', 'scholarship_admin'];

export function parseRoleChanges(value: unknown): RoleChanges {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new HttpsError('invalid-argument', 'รูปแบบการเปลี่ยนสิทธิ์ไม่ถูกต้อง');
  }
  const entries = Object.entries(value);
  if (!entries.length || entries.some(([key, flag]) => !roles.includes(key as Role) || typeof flag !== 'boolean')) {
    throw new HttpsError('invalid-argument', 'ระบุเฉพาะสิทธิ์ที่ระบบรองรับและค่า true หรือ false');
  }
  return Object.fromEntries(entries) as RoleChanges;
}

export function mergeRoleClaims(current: Record<string, unknown>, changes: RoleChanges): Record<string, unknown> {
  const merged = { ...current };
  for (const role of roles) {
    if (changes[role] === true) merged[role] = true;
    else if (changes[role] === false) delete merged[role];
  }
  return merged;
}

export function removedRoles(current: Record<string, unknown>, changes: RoleChanges): Role[] {
  return roles.filter(role => current[role] === true && changes[role] === false);
}

export function isBootstrapEmailAllowed(email: string, configuredEmails: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized.length > 0 && configuredEmails.split(',').some(entry => entry.trim().toLowerCase() === normalized);
}
