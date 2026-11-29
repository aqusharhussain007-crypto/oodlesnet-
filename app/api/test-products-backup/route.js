import { NextResponse } from "next/server";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, getFirestore } from "firebase-admin/firestore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TEST_PROJECT_ID = "oodlesnet-test";
const MAX_EXPORT_DOCUMENTS = 500;

function response(body, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

function getDb() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (projectId !== TEST_PROJECT_ID) {
    throw new Error("Backup endpoint is locked to oodlesnet-test.");
  }
  if (!clientEmail || !privateKey) {
    throw new Error("Test Firebase Admin credentials are not configured.");
  }

  const app =
    getApps().find((item) => item.name === "oodlesnet-test-products-backup") ??
    initializeApp(
      {
        credential: cert({ projectId, clientEmail, privateKey }),
        projectId,
      },
      "oodlesnet-test-products-backup",
    );

  return getFirestore(app);
}

function serialize(value) {
  if (value && typeof value.toDate === "function") return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(serialize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, serialize(item)]),
    );
  }
  return value;
}

export async function GET() {
  return response({
    ok: true,
    service: "oodlesnet-test-products-backup",
    projectLocked: TEST_PROJECT_ID,
    mode: "read-only",
    writesEnabled: false,
    authenticationRequired: true,
  });
}

export async function POST(request) {
  let app;
  try { app = getAdminApp(); }
  catch (error) { return response({ ok: false, error: error.message }, 503); }

  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return response({ ok: false, error: "Firebase ID token required." }, 401);
  const allowlist = (process.env.TEST_WRITER_ADMIN_UIDS || "").split(",").map((uid) => uid.trim()).filter(Boolean);
  if (!allowlist.length) return response({ ok: false, error: "TEST_WRITER_ADMIN_UIDS is not configured." }, 503);

  let decoded;
  try { decoded = await getAuth(app).verifyIdToken(header.slice(7), true); }
  catch { return response({ ok: false, error: "Firebase ID token is invalid or expired." }, 401); }
  if (!allowlist.includes(decoded.uid)) return response({ ok: false, error: "Administrator access is required." }, 403);

  let body;
  try { body = await request.json(); }
  catch { return response({ ok: false, error: "Request body must be valid JSON." }, 400); }
  if (body?.action !== "export-products") return response({ ok: false, error: "Supported action: export-products." }, 400);

  try {
    const snapshot = await getFirestore(app).collection("products").orderBy(FieldPath.documentId()).get();
    if (snapshot.size > MAX_EXPORT_DOCUMENTS) return response({ ok: false, error: `Export exceeds the ${MAX_EXPORT_DOCUMENTS}-document safety limit.`, count: snapshot.size }, 413);
    const documents = snapshot.docs.map((doc) => ({ id: doc.id, data: serialize(doc.data()) }));
    const payload = { ok: true, project: TEST_PROJECT_ID, collection: "products", count: documents.length, exportedAt: new Date().toISOString(), readOnly: true, documents };
    return new Response(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="oodlesnet-test-products-backup.json"', "Cache-Control": "no-store, max-age=0" },
    });
  } catch {
    return response({ ok: false, error: "TEST Firestore products export failed." }, 500);
  }
}
