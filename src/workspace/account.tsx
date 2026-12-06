"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button";
import { Icon } from "../playground/icons";
import type { AccessScope, Credential, User } from "../server/contracts";
import { request } from "./api";
import { Dialog } from "./dialog";

export function AuthForm({ onSignIn }: { onSignIn: (user: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setProblem("");
    setBusy(true);
    try {
      onSignIn(await request(mode, data));
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <main className="auth-main">
    <section className="auth-card stack">
      <span className="brand-mark"><Icon name="book" size={21} /></span>
      <h1>{mode === "login" ? "Sign in to your workspace" : "Create your workspace"}</h1>
      <p>Organize and revisit your interactive lessons.</p>
      <form onSubmit={submit} className="stack">
        {mode === "register" && <label className="control">Display name
          <input name="displayName" type="text" autoComplete="name" required maxLength={120} />
        </label>}
        <label className="control">Email
          <input name="email" type="email" autoComplete="username" required maxLength={254} />
        </label>
        <label className="control">Password
          <input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"}
            required minLength={12} maxLength={128} />
        </label>
        {mode === "register" && <small>Use at least 12 characters.</small>}
        {problem && <p className="form-error" role="alert">{problem}</p>}
        <Button type="submit" disabled={busy}>{mode === "login" ? "Sign in" : "Create account"}</Button>
      </form>
      <Button variant="ghost" disabled={busy} onClick={() => {
        setProblem("");
        setMode(mode === "login" ? "register" : "login");
      }}>{mode === "login" ? "Create an account" : "Back to sign in"}</Button>
    </section>
  </main>;
}

export function Settings({ user, close, signOut }: { user: User; close: () => void; signOut: () => Promise<void> }) {
  const [credentials, setCredentials] = useState<Credential[]>([]);
  const [token, setToken] = useState("");
  const [scopes, setScopes] = useState<AccessScope[]>(["read", "write"]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [url, setUrl] = useState("");
  async function refresh() {
    setCredentials(await request("credentials"));
  }
  useEffect(() => {
    setUrl(location.origin + "/api/mcp");
    void refresh().catch((error: Error) => setProblem(error.message));
  }, []);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setProblem("");
    try { await work(); } catch (error) { setProblem((error as Error).message); }
    finally { setBusy(false); }
  }

  return <Dialog title="Account settings" close={close}>
    <div className="stack">
      <section className="stack"><h3>{user.displayName}</h3><p>{user.email}</p>
        <Button variant="outline" disabled={busy} onClick={() => void run(signOut)}>Sign out</Button>
      </section>
      <hr />
      <section className="stack">
        <h3>MCP credentials</h3>
        <p>Create a scoped credential, then set it as <code>LESSON_LAB_MCP_TOKEN</code> in the MCP client’s environment.</p>
        <pre className="settings-code">{`[mcp_servers.lesson_lab]\nurl = "${url}"\nbearer_token_env_var = "LESSON_LAB_MCP_TOKEN"`}</pre>
        {credentials.length > 0 && <ul className="credentials-list">{credentials.map((credential) => <li key={credential.id}>
          <div><strong>{credential.name}</strong><small>{credential.scopes.join(", ")} · {credential.revokedAt ?
            "Revoked" : `Expires ${new Date(credential.expiresAt).toLocaleDateString()}`}</small></div>
          {!credential.revokedAt && <Button variant="outline" disabled={busy} onClick={() => {
            if (window.confirm(`Revoke “${credential.name}”?`)) void run(async () => {
              await request("revoke-credential", { id: credential.id });
              setToken("");
              await refresh();
            });
          }}>Revoke</Button>}
        </li>)}</ul>}
        <form className="stack" onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          void run(async () => {
            const result = await request("create-credential", {
              name: data.get("name"), expiresInDays: Number(data.get("expiresInDays")), scopes,
            });
            setToken(result.token);
            form.reset();
            await refresh();
          });
        }}>
          <label className="control">Credential name<input type="text" name="name" required maxLength={120} /></label>
          <label className="control">Expires in days<input type="number" name="expiresInDays" min="1" max="365" defaultValue="30" required /></label>
          <fieldset><legend>Permissions</legend>
            {(["read", "write", "delete"] as const).map((scope) => <label className="option" key={scope}>
              <input type="checkbox" checked={scopes.includes(scope)} onChange={(event) =>
                setScopes(event.currentTarget.checked ? [...scopes, scope] : scopes.filter((value) => value !== scope))} /> {scope}
            </label>)}
          </fieldset>
          <Button type="submit" disabled={busy || !scopes.length}>Create credential</Button>
        </form>
        {token && <div className="credential-result stack">
          <label className="control">Credential shown once<input type="text" readOnly value={token} onFocus={(event) => event.currentTarget.select()} /></label>
          <Button variant="outline" onClick={() => void navigator.clipboard?.writeText(token)
            .then(() => setStatus("Credential copied."), () => setStatus("Select the credential to copy it manually."))}>Copy credential</Button>
          <p role="status">{status}</p>
        </div>}
      </section>
      {problem && <p className="form-error" role="alert">{problem}</p>}
    </div>
  </Dialog>;
}
