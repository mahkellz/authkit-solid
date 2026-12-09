import {
  createComponent,
  createEffect,
  createStore,
  type Element,
  type ParentProps,
} from "solid-js";
import {
  createClient,
  getClaims,
  LoginRequiredError,
  type OnRefreshResponse,
} from "@workos-inc/authkit-js";
import { AuthKitContext, type AuthContextValue } from "./context.js";
import type { Client, CreateClientOptions } from "./types.js";
import { createInitialState, type State } from "./state.js";

export type AuthKitProviderProps = ParentProps<
  CreateClientOptions & {
    clientId: string;
  }
>;

type AuthClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Initializes an AuthKit client and provides auth state to its children.
 *
 * Changing `clientId`, `apiHostname`, `https`, `port`, `redirectUri`,
 * `devMode` or `refreshBufferInterval` disposes the current client and
 * initializes a new one. Callback props (`onRefresh`, `onRefreshFailure`,
 * `onRedirectCallback`, `onBeforeAutoRefresh`) are read when they fire, so
 * the latest value is always used without re-initializing.
 */
export function AuthKitProvider(props: AuthKitProviderProps): Element {
  // The active client. Not reactive: methods look it up at call time.
  let client: Client = NOOP_CLIENT;

  const [auth, setAuth] = createStore<AuthContextValue>({
    ...createInitialState(),
    signIn: (opts) => client.signIn(opts),
    signUp: (opts) => client.signUp(opts),
    getUser: () => client.getUser(),
    getAccessToken: (opts) => client.getAccessToken(opts),
    signOut: ((opts?: Parameters<Client["signOut"]>[0]) =>
      client.signOut(opts as never)) as Client["signOut"],
    switchToOrganization: (opts) => client.switchToOrganization(opts),
    getSignInUrl: (opts) => client.getSignInUrl(opts),
    getSignUpUrl: (opts) => client.getSignUpUrl(opts),
  });

  const patchState = (patch: Partial<State>) =>
    setAuth((draft) => {
      Object.assign(draft, patch);
    });

  function handleRefresh(response: OnRefreshResponse) {
    const {
      user,
      accessToken,
      organizationId = null,
      impersonator = null,
      authenticationMethod = null,
    } = response;
    const {
      role = null,
      roles = null,
      permissions = [],
      feature_flags: featureFlags = [],
    } = getClaims(accessToken);

    const next = {
      user,
      organizationId,
      role,
      roles,
      permissions,
      featureFlags,
      impersonator,
      authenticationMethod,
    };

    // Skip the write when nothing meaningful changed, so token refreshes
    // don't notify subscribers of `user`, `permissions`, etc.
    if (!isEquivalentWorkOSSession(auth, next)) {
      patchState(next);
    }

    props.onRefresh?.(response);
  }

  createEffect(
    // Compute phase: track only the options that require a new client.
    () => ({
      clientId: props.clientId,
      apiHostname: props.apiHostname,
      https: props.https,
      port: props.port,
      redirectUri: props.redirectUri,
      devMode: props.devMode,
      refreshBufferInterval: props.refreshBufferInterval,
    }),
    // Apply phase: (re)initialize. Runs on the client only, after mount.
    ({ clientId, ...options }, previous) => {
      if (previous !== undefined) {
        // Options changed: drop back to a loading, signed-out state.
        client = NOOP_CLIENT;
        patchState(createInitialState());
      }

      // createClient() cannot be canceled once started, so a superseded
      // initialization may settle after cleanup. Ignore (and dispose) those
      // stale clients so they cannot clobber the current state.
      let canceled = false;
      let created: AuthClient | undefined;

      createClient(clientId, {
        ...options,
        onRedirectCallback: (params) => props.onRedirectCallback?.(params),
        onRefreshFailure: (args) => props.onRefreshFailure?.(args),
        // Match authkit-js's own default when no callback is supplied.
        onBeforeAutoRefresh: () =>
          props.onBeforeAutoRefresh
            ? props.onBeforeAutoRefresh()
            : !document.hidden,
        onRefresh: (response) => {
          if (!canceled) handleRefresh(response);
        },
      })
        .then((instance) => {
          if (canceled) {
            instance.dispose();
            return;
          }
          created = instance;
          client = {
            getAccessToken: instance.getAccessToken.bind(instance),
            getUser: instance.getUser.bind(instance),
            signIn: instance.signIn.bind(instance),
            signUp: instance.signUp.bind(instance),
            signOut: instance.signOut.bind(instance) as Client["signOut"],
            switchToOrganization: instance.switchToOrganization.bind(instance),
            getSignInUrl: instance.getSignInUrl.bind(instance),
            getSignUpUrl: instance.getSignUpUrl.bind(instance),
          };
          patchState({ isLoading: false, user: instance.getUser() });
        })
        .catch((error) => {
          if (canceled) return;
          // Never leave the app wedged on `isLoading: true` if client
          // initialization rejects (e.g. a crafted callback URL). Surface the
          // error and settle into an unauthenticated state.
          console.error(error);
          patchState({ isLoading: false, user: null });
        });

      return () => {
        canceled = true;
        created?.dispose();
      };
    },
  );

  return createComponent(AuthKitContext, {
    value: auth,
    get children() {
      return props.children;
    },
  });
}

// poor-man's "deep equality" check
function isEquivalentWorkOSSession(
  a: Omit<State, "isLoading">,
  b: Omit<State, "isLoading">,
) {
  return (
    a.user?.updatedAt === b.user?.updatedAt &&
    a.organizationId === b.organizationId &&
    a.role === b.role &&
    sameList(a.roles, b.roles) &&
    sameList(a.permissions, b.permissions) &&
    sameList(a.featureFlags, b.featureFlags) &&
    a.impersonator?.email === b.impersonator?.email &&
    a.impersonator?.reason === b.impersonator?.reason &&
    a.authenticationMethod === b.authenticationMethod
  );
}

function sameList(a: readonly string[] | null, b: readonly string[] | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

const NOOP_CLIENT: Client = {
  signIn: async () => {},
  signUp: async () => {},
  getUser: () => null,
  getAccessToken: () => Promise.reject(new LoginRequiredError()),
  switchToOrganization: () => Promise.resolve(),
  signOut: (async () => {}) as Client["signOut"],
  getSignInUrl: async () => "",
  getSignUpUrl: async () => "",
};
