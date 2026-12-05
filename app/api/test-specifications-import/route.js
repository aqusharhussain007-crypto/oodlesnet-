import { NextResponse } from "next/server";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, getFirestore, FieldValue } from "firebase-admin/firestore";
import { createHash } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PROJECT = "oodlesnet-test";
const EXPECTED_TOTAL = 66;
const MAX_PATCHES = EXPECTED_TOTAL;
const MAX_BODY_BYTES = 1_000_000;

function fail(message, status = 400, extra = {}) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status, headers: { "Cache-Control": "no-store" } });
}

function getApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = String(process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  if (projectId !== PROJECT) throw new Error("Specifications importer is locked to oodlesnet-test.");
  if (!clientEmail || !privateKey) throw new Error("TEST Firebase Admin credentials are not configured.");
  const name = "oodlesnet-test-specs-importer";
  return getApps().find((item) => item.name === name) ?? initializeApp({
    credential: cert({ projectId: PROJECT, clientEmail, privateKey }), projectId: PROJECT,
  }, name);
}

async function requireAdmin(request, app) {
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return { error: fail("Firebase ID token required.", 401) };
  const allowed = (process.env.TEST_WRITER_ADMIN_UIDS || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!allowed.length) return { error: fail("TEST admin UID allowlist is not configured.", 503) };
  let decoded;
  try { decoded = await getAuth(app).verifyIdToken(header.slice(7), true); }
  catch { return { error: fail("Firebase ID token is invalid or expired.", 401) }; }
  if (!allowed.includes(decoded.uid)) return { error: fail("TEST administrator access is required.", 403) };
  return { uid: decoded.uid };
}

function validPatchFile(file) {
  if (!file || file.project !== PROJECT || file.collection !== "products" ||
      file.operation !== "merge-specs-only" || file.expectedProductCount !== EXPECTED_TOTAL ||
      !Number.isInteger(file.patchCount) || file.patchCount < 1 || file.patchCount > MAX_PATCHES ||
      file.preserveAllOtherFields !== true || !Array.isArray(file.documents) ||
      file.documents.length !== file.patchCount) {
    return "Patch file header or document count is invalid.";
  }
  const ids = new Set();
  for (const item of file.documents) {
    if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id)) return "Patch contains a missing or duplicate document ID.";
    ids.add(item.id);
    if (typeof item.name !== "string" || !item.name.trim()) return "Every patch requires the expected product name.";
    if (!item.specs || typeof item.specs !== "object" || Array.isArray(item.specs) || !Object.keys(item.specs).length) return "Every patch requires a non-empty specs object.";
  }
  return null;
}

export async function GET() {
  return NextResponse.json({
    ok: true, service: "oodlesnet-test-specifications-importer",
    projectLocked: PROJECT, collection: "products",
    expectedProductCount: EXPECTED_TOTAL, maxPatchCount: MAX_PATCHES,
    mode: "dry-run by default", updateScope: ["specs"],
    productionWrites: false,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY_BYTES) return fail("Patch file exceeds the 1 MB limit.", 413);
  let body;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) return fail("Patch file exceeds the 1 MB limit.", 413);
    body = JSON.parse(raw);
  } catch { return fail("Request must contain valid JSON.", 400); }

  const validationError = validPatchFile(body?.patch);
  if (validationError) return fail(validationError);

  let app;
  try { app = getApp(); }
  catch (error) { return fail(error.message || "TEST Firebase configuration error.", 503); }
  const auth = await requireAdmin(request, app);
  if (auth.error) return auth.error;

  const db = getFirestore(app);
  try {
    const snapshot = await db.collection("products").orderBy(FieldPath.documentId()).get();
    if (snapshot.size !== EXPECTED_TOTAL) return fail("TEST product count does not match the expected 66. No changes were made.", 409, { actualCount: snapshot.size });
    const currentById = new Map(snapshot.docs.map((doc) => [doc.id, doc]));
    const mismatches = [];
    for (const item of body.patch.documents) {
      const current = currentById.get(item.id);
      if (!current) { mismatches.push({ id: item.id, issue: "missing-document" }); continue; }
      if ((current.data().name || "") !== item.name) mismatches.push({ id: item.id, issue: "product-name-mismatch", expected: item.name, actual: current.data().name || "" });
    }
    if (mismatches.length) return fail("Preflight failed. No changes were made.", 409, { mismatches });
    const patchHash = createHash("sha256").update(JSON.stringify(body.patch)).digest("hex");
    if (body.action !== "dry-run" && body.action !== "apply") return fail("Action must be dry-run or apply.");
    if (body.action === "apply" && body.confirmApply !== true) return fail("Explicit confirmApply=true is required.", 400);
    if (body.action === "dry-run") {
      return NextResponse.json({
        ok: true, mode: "dry-run", targetProject: PROJECT, collection: "products",
        liveProductCount: snapshot.size, patchesValidated: body.patch.documents.length,
        allDocumentIdsMatched: true, allProductNamesMatched: true,
        updateScope: ["specs"], otherFieldsPreserved: true,
        patchSha256: patchHash, message: "Preflight passed. No Firestore writes were performed.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const batch = db.batch();
    for (const item of body.patch.documents) {
      batch.update(currentById.get(item.id).ref, { specs: item.specs });
    }
    batch.set(db.collection("product_writer_audit").doc(), {
      actorUid: auth.uid, operation: "specs_only_batch_update",
      collection: "products", targetProject: PROJECT,
      requested: body.patch.documents.length, patchSha256: patchHash,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    const verifySnapshot = await db.collection("products").orderBy(FieldPath.documentId()).get();
    const verificationFailures = [];
    for (const item of body.patch.documents) {
      const saved = verifySnapshot.docs.find((doc) => doc.id === item.id)?.data();
      if (!saved || JSON.stringify(saved.specs) !== JSON.stringify(item.specs)) verificationFailures.push(item.id);
    }
    return NextResponse.json({
      ok: verificationFailures.length === 0, mode: "applied",
      targetProject: PROJECT, collection: "products",
      updated: body.patch.documents.length, verified: body.patch.documents.length - verificationFailures.length,
      verificationFailures, updateScope: ["specs"],
      otherFieldsWereNotTargeted: true, patchSha256: patchHash,
    }, { status: verificationFailures.length ? 207 : 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    return fail("TEST Firestore specifications operation failed. Check database and audit state before retrying.", 500);
  }
}
