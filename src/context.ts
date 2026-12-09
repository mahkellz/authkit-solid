import { createContext } from "solid-js";
import type { Client } from "./types.js";
import type { State } from "./state.js";

/**
 * The value exposed by `useAuth()`.
 *
 * State fields are backed by a Solid store, so reading them (e.g. `auth.user`)
 * inside JSX, a memo or an effect is fine-grained and reactive. Methods are
 * stable references that always call the current AuthKit client.
 */
export interface AuthContextValue extends Client, Readonly<State> {}

/**
 * `null` marks "no provider" so `useAuth()` can throw a descriptive error.
 * In Solid 2.0 the context object is itself the provider component.
 */
export const AuthKitContext = createContext<AuthContextValue | null>(null);
