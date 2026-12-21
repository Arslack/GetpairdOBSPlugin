import * as z from 'zod';
import { msg } from './i18n/index.js';

/**
 * Dock accounts (PLAN.md §20, M10). An administrator does everything; an operator runs the
 * show (Direct page, Source login and test) without changing the settings.
 */
export const USER_ROLES = ['admin', 'operator'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const userRoleSchema = z.enum(USER_ROLES);

export const USER_NAME_MAX_LENGTH = 32;
export const PASSWORD_MIN_LENGTH = 8;

export const userNameSchema = z
  .string()
  .trim()
  .min(1, { error: () => msg.users.nameRequired })
  .max(USER_NAME_MAX_LENGTH, { error: () => msg.users.nameTooLong(USER_NAME_MAX_LENGTH) });

/** A new password chosen in the dock; at login any string is checked as-is. */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, { error: () => msg.users.passwordTooShort(PASSWORD_MIN_LENGTH) });

/** An account as the API shows it: never its password. */
export interface UserView {
  id: string;
  name: string;
  role: UserRole;
}

/** `GET /api/me`, and the `account` WebSocket message of the dock. */
export interface SessionInfo {
  /** At least one account exists: the dock asks for a login. */
  accounts: boolean;
  /** Account of the session; `null`: no session, or no account (open dock). */
  user: UserView | null;
  /** What the session may do: its account's role, `admin` for an open dock, `null` without a session. */
  role: UserRole | null;
}

/** `POST /api/login` and `POST /api/setup`. */
export interface LoginResult {
  token: string;
  user: UserView;
}

export const loginSchema = z.object({ name: z.string(), password: z.string() });

/** `POST /api/setup` (first administrator) and `POST /api/users`. */
export const userInputSchema = z.object({
  name: userNameSchema,
  role: userRoleSchema.default('operator'),
  password: passwordSchema,
});
export type UserInput = z.input<typeof userInputSchema>;

/** `PUT /api/users/:id`: the keys given are changed. */
export const userPatchSchema = z.object({
  name: userNameSchema.optional(),
  role: userRoleSchema.optional(),
  password: passwordSchema.optional(),
});
export type UserPatch = z.input<typeof userPatchSchema>;

/** `PUT /api/me/password`. */
export const passwordChangeSchema = z.object({ current: z.string(), password: passwordSchema });
