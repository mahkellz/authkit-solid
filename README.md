# AuthKit SolidJS

Add authentication to your **SolidJS 2.0** app with WorkOS AuthKit. Handles sign-in, sign-up, token refresh, and session management via a hosted OAuth flow.

This is a port of [`@workos-inc/authkit-react`](https://github.com/workos/authkit-react) with the same API surface (`AuthKitProvider`, `useAuth`), adapted to Solid's fine-grained reactivity.

## Installation

```bash
npm install @workos-inc/authkit-solid solid-js@^2 @solidjs/web@^2
```

Requires `solid-js` 2.x. Configure TypeScript with `"jsxImportSource": "@solidjs/web"`.

## Quick Start

### 1. Configure the WorkOS Dashboard

- Add a **Redirect URI** (e.g. `http://localhost:5173`) on your application's **Redirects** tab. This is where WorkOS sends users after they authenticate.
- Add your app's origin (e.g. `http://localhost:5173`) to the allowed origins list on the **Authentication** page of the [WorkOS Dashboard](https://dashboard.workos.com).

### 2. Wrap your app in `AuthKitProvider`

```tsx
import { render } from "@solidjs/web";
import { AuthKitProvider } from "@workos-inc/authkit-solid";

render(
  () => (
    <AuthKitProvider clientId="client_01ABC123DEF456">
      <App />
    </AuthKitProvider>
  ),
  document.getElementById("root")!,
);
```

### 3. Add a `/login` route

Some authentication flows start outside your app — for example, when an admin impersonates a user from the WorkOS Dashboard, or a third party triggers login via your **Initiate login URI**. Register a `/login` URL (e.g. `http://localhost:5173/login`) as the Initiate login URI on your application's **Redirects** tab, then start the OAuth flow from it:

```tsx
import { onSettled } from "solid-js";
import { useAuth } from "@workos-inc/authkit-solid";

function LoginRoute() {
  const { signIn } = useAuth();
  onSettled(() => {
    signIn();
  });
  return <div>Redirecting...</div>;
}
```

### 4. Use `useAuth`

```tsx
import { Show, For } from "solid-js";
import { useAuth } from "@workos-inc/authkit-solid";

function App() {
  const auth = useAuth();

  async function callApi() {
    const token = await auth.getAccessToken();
    await fetch("/api/me", { headers: { Authorization: `Bearer ${token}` } });
  }

  return (
    <Show when={!auth.isLoading} fallback={<div>Loading...</div>}>
      <Show
        when={auth.user}
        fallback={
          <>
            <button onClick={() => auth.signIn()}>Sign in</button>
            <button onClick={() => auth.signUp()}>Sign up</button>
          </>
        }
      >
        {(user) => (
          <div>
            <p>Hello, {user().firstName ?? user().email}</p>
            <ul>
              <For each={auth.permissions}>{(p) => <li>{p}</li>}</For>
            </ul>
            <button onClick={callApi}>Call API</button>
            <button onClick={() => auth.signOut()}>Sign out</button>
          </div>
        )}
      </Show>
    </Show>
  );
}
```

## Reactivity: don't destructure state

`useAuth()` returns a Solid store. Read state where you use it (`auth.user`, `auth.isLoading`) — in JSX, a `createMemo`, or an effect's compute function — so it stays reactive.

```tsx
const auth = useAuth();
<p>{auth.user?.email}</p>; // ✅ updates when the user changes

const { user } = useAuth(); // ❌ reads once; never updates
```

Methods (`signIn`, `signUp`, `signOut`, `getAccessToken`, `getUser`, `switchToOrganization`, `getSignInUrl`, `getSignUpUrl`) are stable references that always call the current client, so destructuring them is fine.

To react to auth changes in code, use a two-phase effect:

```tsx
createEffect(
  () => auth.organizationId,
  (orgId) => {
    analytics.setGroup(orgId);
  },
);
```

## API

### `<AuthKitProvider>`

| Prop                    | Type                                    | Description                                                                                                                  |
| ----------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `clientId`              | `string`                                | **Required.** Your WorkOS client ID.                                                                                         |
| `apiHostname`           | `string`                                | Custom auth domain. Defaults to `api.workos.com`.                                                                            |
| `https`                 | `boolean`                               | Use HTTPS. Defaults to `true`.                                                                                               |
| `port`                  | `number`                                | Custom port.                                                                                                                 |
| `redirectUri`           | `string`                                | Where to redirect after authentication. Defaults to `window.location.origin`.                                                |
| `devMode`               | `boolean`                               | Store the refresh token in local storage instead of a cookie. Defaults to `true` on `localhost` / `127.0.0.1`.               |
| `refreshBufferInterval` | `number`                                | Seconds before access-token expiry to refresh.                                                                               |
| `onRedirectCallback`    | `(params: RedirectParams) => void`      | Called after the OAuth redirect completes. `params.state` is untrusted user input; validate before navigating to `returnTo`. |
| `onRefresh`             | `(response: OnRefreshResponse) => void` | Called after each successful session refresh.                                                                                |
| `onRefreshFailure`      | `({ signIn }) => void`                  | Called when a refresh fails.                                                                                                 |
| `onBeforeAutoRefresh`   | `() => boolean`                         | Return `false` to skip a scheduled auto-refresh. Defaults to refreshing only while the tab is visible.                       |

Changing `clientId`, `apiHostname`, `https`, `port`, `redirectUri`, `devMode` or `refreshBufferInterval` disposes the current client and initializes a new one (state resets to loading). Callback props are read when they fire, so swapping them never re-initializes.

### `useAuth()`

Must be called inside `<AuthKitProvider>`; throws otherwise.

| Field                    | Type                                                 |
| ------------------------ | ---------------------------------------------------- |
| `isLoading`              | `boolean` — `true` until the client has initialized  |
| `user`                   | `User \| null`                                       |
| `organizationId`         | `string \| null`                                     |
| `role` / `roles`         | `string \| null` / `string[] \| null`                |
| `permissions`            | `string[]`                                           |
| `featureFlags`           | `string[]`                                           |
| `impersonator`           | `{ email: string; reason: string \| null } \| null`  |
| `authenticationMethod`   | `AuthenticationMethod \| null`                       |
| `signIn(opts?)`          | Redirect to hosted sign-in                           |
| `signUp(opts?)`          | Redirect to hosted sign-up                           |
| `signOut(opts?)`         | End the session (`{ returnTo?, navigate? }`)         |
| `getAccessToken(opts?)`  | `Promise<string>`; rejects with `LoginRequiredError` |
| `getUser()`              | `User \| null`                                       |
| `switchToOrganization()` | `({ organizationId, signInOpts? }) => Promise<void>` |
| `getSignInUrl(opts?)`    | `Promise<string>`                                    |
| `getSignUpUrl(opts?)`    | `Promise<string>`                                    |

Also re-exported from `@workos-inc/authkit-js`: `getClaims`, `AuthKitError`, `LoginRequiredError`, and the `User`, `AuthenticationMethod`, `AuthenticationResponse`, `JWTPayload`, `OnRefreshResponse` types.

## Server-side rendering

The provider is SSR-safe: the client is only created in the browser (inside an effect), so on the server `isLoading` is `true` and `user` is `null`. Render a loading state and let the client take over after hydration.

## Differences from `authkit-react`

- State is a Solid store, so consumers update fine-grained instead of re-rendering; see the reactivity note above.
- Superseded or unmounted clients are `dispose()`d, which stops their background refresh timers.
- `onBeforeAutoRefresh` is forwarded to authkit-js.
- `devMode` changes re-initialize the client, along with the other connection options.
- Callback props always use their latest value.
- No `setTimeout` deferral on init (that existed for React Strict Mode double-mounting, which Solid doesn't have).

## Development

```bash
npm install
npm test        # vitest + jsdom, compiled with @solidjs/vite-plugin
npm run build   # tsup (ESM + CJS) and tsc declarations
```

## License

MIT
