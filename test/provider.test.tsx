import { createEffect, createSignal, flush } from "solid-js";
import { render } from "@solidjs/web";
import type { OnRefreshResponse, User } from "@workos-inc/authkit-js";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

type CreateClientOpts = {
  onRefresh?: (r: OnRefreshResponse) => void;
  onRedirectCallback?: (p: unknown) => void;
  onBeforeAutoRefresh?: () => boolean;
  [k: string]: unknown;
};

// ---- authkit-js mock --------------------------------------------------------
const calls: Array<{
  clientId: string;
  options: CreateClientOpts;
  resolve: (c: FakeClient) => void;
  reject: (e: unknown) => void;
}> = [];

class FakeClient {
  disposed = false;
  constructor(
    public clientId: string,
    public user: User | null,
  ) {}
  getUser = vi.fn(() => this.user);
  getAccessToken = vi.fn(async () => `token-for-${this.clientId}`);
  signIn = vi.fn(async () => {});
  signUp = vi.fn(async () => {});
  signOut = vi.fn(() => {});
  switchToOrganization = vi.fn(async () => {});
  getSignInUrl = vi.fn(async () => "https://signin");
  getSignUpUrl = vi.fn(async () => "https://signup");
  dispose = vi.fn(() => {
    this.disposed = true;
  });
}

vi.mock("@workos-inc/authkit-js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@workos-inc/authkit-js")>();
  return {
    ...actual,
    createClient: (clientId: string, options: CreateClientOpts) =>
      new Promise((resolve, reject) => {
        calls.push({ clientId, options, resolve, reject });
      }),
  };
});

// Imported after the mock is registered.
const { AuthKitProvider, useAuth, LoginRequiredError } =
  await import("../src/index");

// ---- helpers ----------------------------------------------------------------
const user = (id: string, updatedAt = "2026-01-01"): User =>
  ({
    object: "user",
    id,
    email: `${id}@example.com`,
    emailVerified: true,
    profilePictureUrl: null,
    firstName: null,
    lastName: null,
    lastSignInAt: null,
    createdAt: "2026-01-01",
    updatedAt,
    externalId: null,
    metadata: {},
  }) as unknown as User;

const b64 = (o: object) =>
  btoa(JSON.stringify(o))
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
const jwt = (claims: object) =>
  `${b64({ alg: "none", typ: "JWT" })}.${b64(claims)}.sig`;

const refresh = (
  u: User,
  claims: object,
  extra: Partial<OnRefreshResponse> = {},
) =>
  ({
    user: u,
    accessToken: jwt({ sid: "s", ...claims }),
    refreshToken: "r",
    ...extra,
  }) as OnRefreshResponse;

const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flush();
};

let container: HTMLDivElement;
let dispose: (() => void) | undefined;

beforeEach(() => {
  calls.length = 0;
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  container.remove();
  vi.restoreAllMocks();
});

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(auth.isLoading)}</span>
      <span data-testid="email">{auth.user?.email ?? "none"}</span>
      <span data-testid="role">{auth.role ?? "none"}</span>
      <span data-testid="perms">{auth.permissions.join(",")}</span>
      <span data-testid="org">{auth.organizationId ?? "none"}</span>
    </div>
  );
}

const text = (id: string) =>
  container.querySelector(`[data-testid="${id}"]`)!.textContent;

// ---- tests ------------------------------------------------------------------
describe("useAuth", () => {
  it("throws outside an AuthKitProvider", () => {
    expect(() => {
      dispose = render(() => <Probe />, container);
    }).toThrow("useAuth must be used within an AuthKitProvider");
  });
});

describe("AuthKitProvider", () => {
  it("starts loading, then exposes the user once the client is ready", async () => {
    dispose = render(
      () => (
        <AuthKitProvider clientId="client_1" apiHostname="auth.example.com">
          <Probe />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();

    expect(text("loading")).toBe("true");
    expect(calls).toHaveLength(1);
    expect(calls[0].clientId).toBe("client_1");
    expect(calls[0].options.apiHostname).toBe("auth.example.com");

    calls[0].resolve(new FakeClient("client_1", user("u1")));
    await settle();

    expect(text("loading")).toBe("false");
    expect(text("email")).toBe("u1@example.com");
  });

  it("settles to signed-out when initialization fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    dispose = render(
      () => (
        <AuthKitProvider clientId="client_1">
          <Probe />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();
    calls[0].reject(new Error("boom"));
    await settle();

    expect(text("loading")).toBe("false");
    expect(text("email")).toBe("none");
    expect(err).toHaveBeenCalled();
  });

  it("applies claims on refresh and skips writes for equivalent sessions", async () => {
    const onRefresh = vi.fn();
    let userRuns = 0;
    function Watcher() {
      const auth = useAuth();
      createEffect(
        () => auth.user,
        () => {
          userRuns++;
        },
      );
      return null;
    }

    dispose = render(
      () => (
        <AuthKitProvider clientId="client_1" onRefresh={onRefresh}>
          <Probe />
          <Watcher />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();
    calls[0].resolve(new FakeClient("client_1", user("u1")));
    await settle();
    const baseline = userRuns;

    const r1 = refresh(
      user("u1", "2026-02-02"),
      { role: "admin", permissions: ["read", "write"] },
      { organizationId: "org_1" },
    );
    calls[0].options.onRefresh!(r1);
    await settle();

    expect(text("role")).toBe("admin");
    expect(text("perms")).toBe("read,write");
    expect(text("org")).toBe("org_1");
    expect(onRefresh).toHaveBeenCalledWith(r1);
    expect(userRuns).toBe(baseline + 1);

    // Same session data, new token: no store write, but callback still fires.
    const r2 = refresh(
      user("u1", "2026-02-02"),
      { role: "admin", permissions: ["read", "write"] },
      { organizationId: "org_1" },
    );
    calls[0].options.onRefresh!(r2);
    await settle();
    expect(userRuns).toBe(baseline + 1);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it("delegates methods to the active client", async () => {
    let auth!: ReturnType<typeof useAuth>;
    function Grab() {
      auth = useAuth();
      return null;
    }
    dispose = render(
      () => (
        <AuthKitProvider clientId="client_1">
          <Grab />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();

    // Before the client is ready.
    await expect(auth.getAccessToken()).rejects.toBeInstanceOf(
      LoginRequiredError,
    );
    expect(auth.getUser()).toBeNull();

    const fake = new FakeClient("client_1", user("u1"));
    calls[0].resolve(fake);
    await settle();

    // Destructured methods keep working (they are stable references).
    const { signIn, getAccessToken, signOut } = auth;
    await signIn({ state: { returnTo: "/x" } });
    expect(fake.signIn).toHaveBeenCalledWith({ state: { returnTo: "/x" } });
    expect(await getAccessToken()).toBe("token-for-client_1");
    signOut({ returnTo: "/" });
    expect(fake.signOut).toHaveBeenCalledWith({ returnTo: "/" });
  });

  it("re-initializes when clientId changes and ignores stale clients", async () => {
    const [clientId, setClientId] = createSignal("client_1");
    dispose = render(
      () => (
        <AuthKitProvider clientId={clientId()}>
          <Probe />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();
    const first = new FakeClient("client_1", user("u1"));
    calls[0].resolve(first);
    await settle();
    expect(text("email")).toBe("u1@example.com");

    setClientId("client_2");
    await settle();
    expect(first.dispose).toHaveBeenCalled();
    expect(text("loading")).toBe("true");
    expect(text("email")).toBe("none");
    expect(calls).toHaveLength(2);

    // Switch again before client_2 resolves; client_2 is now stale.
    setClientId("client_3");
    await settle();
    const stale = new FakeClient("client_2", user("u2"));
    calls[1].resolve(stale);
    await settle();
    expect(stale.dispose).toHaveBeenCalled();
    expect(text("loading")).toBe("true");

    calls[2].resolve(new FakeClient("client_3", user("u3")));
    await settle();
    expect(text("email")).toBe("u3@example.com");
  });

  it("does not re-initialize when only callback props change", async () => {
    const [cb, setCb] = createSignal<
      ((r: OnRefreshResponse) => void) | undefined
    >(undefined);
    dispose = render(
      () => (
        <AuthKitProvider clientId="client_1" onRefresh={cb()}>
          <Probe />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();
    calls[0].resolve(new FakeClient("client_1", user("u1")));
    await settle();

    const latest = vi.fn();
    setCb(() => latest);
    await settle();
    expect(calls).toHaveLength(1);

    calls[0].options.onRefresh!(refresh(user("u1"), {}));
    expect(latest).toHaveBeenCalled();
  });

  it("disposes the client on unmount", async () => {
    dispose = render(
      () => (
        <AuthKitProvider clientId="client_1">
          <Probe />
        </AuthKitProvider>
      ),
      container,
    );
    await settle();
    const fake = new FakeClient("client_1", user("u1"));
    calls[0].resolve(fake);
    await settle();

    dispose();
    dispose = undefined;
    expect(fake.dispose).toHaveBeenCalled();
  });
});
