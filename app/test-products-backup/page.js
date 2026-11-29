"use client";

import { useState } from "react";

export default function TestProductsBackupPage() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Enter the existing TEST_WRITER_TOKEN. It stays in this page and is not saved.");
  const [count, setCount] = useState(null);

  async function downloadBackup() {
    if (!token.trim()) {
      setStatus("Enter the TEST_WRITER_TOKEN first.");
      return;
    }
    setBusy(true);
    setStatus("Requesting read-only TEST Firestore export…");
    setCount(null);
    try {
      const response = await fetch("/api/test-products-backup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token.trim(),
        },
        body: JSON.stringify({ action: "export-products" }),
        cache: "no-store",
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Export failed (HTTP " + response.status + ").");
      }
      const payload = await response.json();
      if (!payload || payload.ok !== true || payload.project !== "oodlesnet-test" ||
          payload.collection !== "products" || !Array.isArray(payload.documents) ||
          payload.count !== payload.documents.length) {
        throw new Error("Export response failed integrity checks. No file was downloaded.");
      }
      const ids = payload.documents.map((doc) => doc && doc.id);
      if (ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== ids.length) {
        throw new Error("Export contains missing or duplicate document IDs.");
      }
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
      setStatus("Backup downloaded and validated. TEST Firestore was read only; no records were changed.");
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
        <p style={{ lineHeight: 1.6, color: "#b8c8da" }}>Read-only export of the TEST products collection. This page is locked to the oodlesnet-test project by the server endpoint.</p>
        <label htmlFor="test-token" style={{ display: "block", margin: "22px 0 8px" }}>Existing TEST_WRITER_TOKEN</label>
        <input id="test-token" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Paste token here" style={{ boxSizing: "border-box", width: "100%", padding: 14, borderRadius: 10, border: "1px solid #526b85", background: "#f2f6fc", color: "#101820", fontSize: 16 }} />
        <button type="button" onClick={downloadBackup} disabled={busy || !token.trim()} style={{ width: "100%", marginTop: 16, padding: 15, border: 0, borderRadius: 10, background: busy ? "#526b85" : "#16b8a6", color: "#04131b", fontWeight: 700, fontSize: 16 }}>
          {busy ? "Exporting…" : "Download TEST products backup"}
        </button>
        <p role="status" style={{ marginTop: 18, lineHeight: 1.6, overflowWrap: "anywhere" }}>{status}</p>
        {count !== null && <p style={{ color: "#5ee6b8", fontWeight: 700 }}>Validated documents: {count}</p>}
        <p style={{ marginTop: 24, fontSize: 13, color: "#91a6bc", lineHeight: 1.5 }}>Security: the token is held only in this page's memory, is not written to local storage, and is sent only to this site's authenticated TEST export endpoint. Never paste it into ChatGPT.</p>
      </section>
    </main>
  );
}
