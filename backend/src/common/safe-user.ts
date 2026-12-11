/**
 * Fields of a User that are safe to embed in API responses.
 * Never return a raw User row: it contains the password hash.
 */
export const SAFE_EMPLOYEE_FIELDS = {
  id: true,
  name: true,
  email: true,
  role: true,
  designation: true,
  departmentId: true,
} as const;

/** Full profile fields for user-management responses (no secrets). */
export const SAFE_USER_PROFILE_FIELDS = {
  ...SAFE_EMPLOYEE_FIELDS,
  avatar: true,
  status: true,
  costCenterId: true,
  joiningDate: true,
  activatedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;
