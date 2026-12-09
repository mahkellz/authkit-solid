import type { User, AuthenticationMethod } from "@workos-inc/authkit-js";

export interface Impersonator {
  email: string;
  reason: string | null;
}

export interface State {
  isLoading: boolean;
  user: User | null;
  role: string | null;
  roles: string[] | null;
  organizationId: string | null;
  permissions: string[];
  featureFlags: string[];
  impersonator: Impersonator | null;
  authenticationMethod: AuthenticationMethod | null;
}

/**
 * Returns a fresh copy of the initial state. A new object (and new arrays) is
 * created on every call so that store writes can never alias a shared default.
 */
export function createInitialState(): State {
  return {
    isLoading: true,
    user: null,
    role: null,
    roles: null,
    organizationId: null,
    permissions: [],
    featureFlags: [],
    impersonator: null,
    authenticationMethod: null,
  };
}
