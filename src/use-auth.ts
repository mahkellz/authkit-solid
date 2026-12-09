import { useContext } from "solid-js";
import { AuthKitContext, type AuthContextValue } from "./context.js";

/**
 * Access AuthKit state and methods from inside an `<AuthKitProvider>`.
 *
 * Keep the returned object intact and read properties where you use them
 * (`auth.user`, `auth.isLoading`) — destructuring state fields reads them once
 * and loses reactivity. Methods (`signIn`, `signOut`, ...) are stable and safe
 * to destructure.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthKitContext);

  if (!context) {
    throw new Error("useAuth must be used within an AuthKitProvider");
  }

  return context;
}
