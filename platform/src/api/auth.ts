import type { Database } from "bun:sqlite";
import {
  authenticateBearerToken,
  issueToken,
  loginUser,
  registerUser,
  revokeToken,
} from "../auth/service.ts";
import { AuthError } from "../models/user.ts";

async function readJsonObject(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new AuthError("INVALID_INPUT", "Request body must be valid JSON", 400);
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new AuthError("INVALID_INPUT", "Request body must be a JSON object", 400);
  }
  return body as Record<string, unknown>;
}

function jsonResponse(payload: unknown, status: number = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function handleAuthRoutes(
  db: Database,
  req: Request,
  url: URL,
  now: () => number,
): Promise<Response | null> {
  // POST /auth/register
  if (req.method === "POST" && url.pathname === "/auth/register") {
    const body = await readJsonObject(req);
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const user = await registerUser(db, { email, password });
    return jsonResponse({ user }, 201);
  }

  // POST /auth/login
  if (req.method === "POST" && url.pathname === "/auth/login") {
    const body = await readJsonObject(req);
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const result = await loginUser(db, { email, password }, now());
    return jsonResponse(result, 200);
  }

  // GET /auth/me — identity comes strictly from Authorization header (ISO-01)
  if (req.method === "GET" && url.pathname === "/auth/me") {
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    return jsonResponse({ auth }, 200);
  }

  // POST /auth/tokens — issue a programmatic API key for the authenticated user
  if (req.method === "POST" && url.pathname === "/auth/tokens") {
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    const body = await readJsonObject(req);
    const name = typeof body.name === "string" ? body.name : "";
    const ttlMs =
      body.ttlMs === undefined || body.ttlMs === null
        ? null
        : typeof body.ttlMs === "number"
          ? body.ttlMs
          : Number.NaN;

    // Deliberately ignore any client-supplied userId in body or headers (ISO-01)
    const token = issueToken(
      db,
      { userId: auth.userId, kind: "api_key", name, ttlMs },
      now(),
    );
    return jsonResponse({ token }, 201);
  }

  // DELETE /auth/tokens/:id — revoke caller's own token
  const revokeMatch = url.pathname.match(/^\/auth\/tokens\/([^/]+)$/);
  if (req.method === "DELETE" && revokeMatch) {
    const auth = authenticateBearerToken(db, req.headers.get("authorization"), now());
    const tokenId = decodeURIComponent(revokeMatch[1] ?? "");
    revokeToken(db, auth.userId, tokenId, now());
    return jsonResponse({ revoked: true, tokenId }, 200);
  }

  return null;
}
