"use client";

import { useState } from "react";

const TEST_FIREBASE_API_KEY = process.env.NEXT_PUBLIC_TEST_FIREBASE_API_KEY || "";

export default function TestProductsBackupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [idToken, setIdToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [count, setCount] = useState(null);
  const [patch, setPatch] = useState(null);
  const [patchName, setPatchName] = useState("");
  const [preflight, setPreflight] = useState(null);

  async function signIn(event) {
    event.preventDefault();
    if (!TEST_FIREBASE_API_KEY) {
      setStatus("TEST Firebase Web API key is not configured in this deployment. No credentials were sent.");
      return;
    }
    setBusy(true);
    setStatus("Signing in to TEST Firebase…");
    try {
      const response = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=" + encodeURIComponent(TEST_FIREBASE_API_KEY), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, returnSecureToken: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.idToken) {
        const code = data.error?.message || "";
        const messages = {
          EMAIL_NOT_FOUND: "This email is not registered in TEST Firebase.",
          INVALID_PASSWORD: "The password is incorrect.",
          INVALID_LOGIN_CREDENTIALS: "Email or password is incorrect for TEST Firebase.",
          USER_DISABLED: "This TEST account is disabled.",
          TOO_MANY_ATTEMPTS_TRY_LATER: "Too many attempts. Wait and try again.",
          OPERATION_NOT_ALLOWED: "Enable Email/Password sign-in in TEST Firebase Authentication.",
          API_KEY_INVALID: "The TEST Firebase Web API key is invalid.",
          API_KEY_HTTP_REFERRER_BLOCKED: "The TEST API key blocks this preview domain. Do not change the production API key.",
          CONFIGURATION_NOT_FOUND: "Firebase Authentication is not configured for TEST.",
        };
        throw new Error(messages[code] || code || "TEST Firebase sign-in failed.");
      }
      setIdToken(data.idToken);
      setPassword("");
      setStatus("Signed in. You can now download the TEST products backup.");
    } catch (error) {
      setStatus(error.message || "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function selectPatch(event) {
    const file = event.target.files?.[0];
    setPatch(null);
    setPreflight(null);
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.project !== "oodlesnet-test" || parsed.collection !== "products" ||
          parsed.operation !== "merge-specs-only" || parsed.expectedProductCount !== 66 ||
          !Number.isInteger(parsed.patchCount) || parsed.patchCount < 1 || parsed.patchCount > 66 || !Array.isArray(parsed.documents) || parsed.documents.length !== parsed.patchCount) {
        throw new Error("Invalid TEST specifications patch. It must contain 1–66 unique product updates.");
      }
      setPatch(parsed);
      setPatchName(file.name);
      setStatus("Patch file loaded. Run the dry-run preflight before applying.");
    } catch (error) {
      setStatus(error.message || "Could not read patch JSON.");
    }
  }

  async function runPatch(action) {
    if (!idToken || !patch) return;
    if (action === "apply" && !window.confirm("Apply " + patch.documents.length + " specifications-only updates to TEST Firestore? Other product fields will not be targeted.")) return;
    setBusy(true);
    setStatus(action === "dry-run" ? "Checking all 66 TEST products; no writes will occur…" : "Applying specifications-only updates to TEST Firestore…");
    try {
      const response = await fetch("/api/test-specifications-import", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + idToken },
        body: JSON.stringify({ action, patch, confirmApply: action === "apply" }),
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error(result.error || "Specifications operation failed.");
      setPreflight(result);
      setStatus(action === "dry-run"
        ? "Dry-run passed. No Firestore records were changed. Review the result, then confirm apply if ready."
        : "Specifications patch applied and verified on TEST Firestore.");
    } catch (error) {
      setStatus(error.message || "Specifications operation failed.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadBackup() {
    if (!idToken) return;
    setBusy(true);
    setStatus("Exporting TEST products (read-only)…");
    setCount(null);
    try {
      const response = await fetch("/api/test-products-backup", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + idToken },
        body: JSON.stringify({ action: "export-products" }),
        cache: "no-store",
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Export failed (HTTP " + response.status + ").");
      }
      const payload = await response.json();
      if (!payload || payload.ok !== true || payload.project !== "oodlesnet-test" || payload.collection !== "products" || !Array.isArray(payload.documents) || payload.count !== payload.documents.length) {
        throw new Error("Export response failed integrity checks.");
      }
      const ids = payload.documents.map((doc) => doc && doc.id);
      if (ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length) throw new Error("Export contains missing or duplicate document IDs.");
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "oodlesnet-test-products-backup.json";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setCount(payload.count);
      setStatus("Backup downloaded and validated. TEST Firestore was read only.");
    } catch (error) {
      setStatus(error?.message || "Backup download failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ minHeight: "100vh", background: "#07111f", color: "#e8f2ff", padding: "28px 18px", fontFamily: "Arial, sans-serif" }}>
      <section style={{ maxWidth: 620, margin: "0 auto", border: "1px solid #24415d", borderRadius: 18, padding: 22, background: "#0c1b2c" }}>
        <p style={{ color: "#36d6c5", fontWeight: 700, letterSpacing: 1 }}>OODLESNET · TEST ENVIRONMENT</p>
        <h1 style={{ fontSize: 28, margin: "12px 0" }}>TEST Firestore backup</h1>
        <p style={{ lineHeight: 1.6, color: "#b8c8da" }}>Sign in with your TEST Firebase email and password. Access is restricted to TEST admin UIDs.</p>
        {!idToken ? (
          <form onSubmit={signIn} style={{ display: "grid", gap: 12 }}>
            <label>Email<input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} style={{ display: "block", boxSizing: "border-box", width: "100%", padding: 14, marginTop: 6, borderRadius: 9 }} /></label>
            <label htmlFor="test-backup-password">Password</label><input id="test-backup-password" name="test-backup-password" required type="password" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={password} onChange={(event) => setPassword(event.target.value)} onFocus={() => setStatus("Type your TEST Firebase password here. Password-manager autofill is disabled for this field.")} style={{ display: "block", boxSizing: "border-box", width: "100%", minHeight: 58, padding: 14, marginTop: 6, borderRadius: 9, background: "#ffffff", color: "#111827", fontSize: 18, opacity: 1, WebkitTextFillColor: "#111827" }} />
            <button disabled={busy} type="submit" style={{ padding: 15, border: 0, borderRadius: 10, background: "#2563eb", color: "white", fontWeight: 700 }}>{busy ? "Signing in…" : "Sign in"}</button>
          </form>
        ) : (
          <section>
            <p>Authentication successful. Password cleared.</p>
            <h2 style={{ marginTop: 22 }}>1. Backup</h2>
            <button type="button" disabled={busy} onClick={downloadBackup} style={{ width: "100%", padding: 15, border: 0, borderRadius: 10, background: "#16b8a6", color: "#04131b", fontWeight: 700 }}>{busy ? "Working…" : "Download TEST products backup"}</button>
            <h2 style={{ marginTop: 26 }}>2. Specifications-only patch</h2>
            <p style={{ color: "#b8c8da", lineHeight: 1.5 }}>Select the reviewed JSON patch (1–66 products). The dry-run checks every included document ID and name against all 66 TEST products before any write.</p>
            <input type="file" accept=".json,application/json" onChange={selectPatch} disabled={busy} style={{ display: "block", width: "100%", margin: "12px 0", color: "#e8f2ff" }} />
            {patch && <p style={{ color: "#5ee6b8" }}>Loaded: {patchName} · {patch.documents.length} specifications updates</p>}
            <button type="button" disabled={busy || !patch} onClick={() => runPatch("dry-run")} style={{ width: "100%", padding: 14, border: "1px solid #42c9bd", borderRadius: 10, background: "transparent", color: "#8cece1", fontWeight: 700 }}>Run dry-run preflight</button>
            {preflight?.mode === "dry-run" && <div style={{ marginTop: 12, padding: 12, border: "1px solid #287d68", borderRadius: 10 }}>
              <strong>Preflight passed</strong>
              <p>TEST products: {preflight.liveProductCount} · Patches: {preflight.patchesValidated}</p>
              <p>IDs matched: {String(preflight.allDocumentIdsMatched)} · Names matched: {String(preflight.allProductNamesMatched)}</p>
              <p>Only specs targeted; other fields preserved.</p>
            </div>}
            <button type="button" disabled={busy || !patch || preflight?.mode !== "dry-run"} onClick={() => runPatch("apply")} style={{ width: "100%", marginTop: 12, padding: 15, border: 0, borderRadius: 10, background: busy ? "#526b85" : "#d97706", color: "#111827", fontWeight: 800 }}>Confirm and apply to TEST</button>
            {preflight?.mode === "applied" && <p style={{ color: "#5ee6b8" }}>Updated: {preflight.updated} · Verified: {preflight.verified}</p>}
            <button type="button" disabled={busy} onClick={() => { setIdToken(""); setEmail(""); setPatch(null); setPreflight(null); setStatus("Signed out."); }} style={{ marginTop: 18, padding: 10 }}>Sign out</button>
          </section>
        )}
        <p role="status" style={{ marginTop: 18, lineHeight: 1.6, overflowWrap: "anywhere" }}>{status}</p>
        {count !== null && <p style={{ color: "#5ee6b8", fontWeight: 700 }}>Validated documents: {count}</p>}
        <p style={{ marginTop: 24, fontSize: 13, color: "#91a6bc", lineHeight: 1.5 }}>Your password is sent directly to Firebase Authentication and cleared after sign-in. The ID token stays in page memory and is sent only to authenticated TEST endpoints. The specifications importer is TEST-only and targets only the specs field. Never share credentials in chat.</p>
      </section>
    </main>
  );
}
