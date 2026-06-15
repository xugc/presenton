import { NextRequest, NextResponse } from "next/server";
import { getFastApiBaseUrl } from "@/lib/fastapi-internal";
import fs from "fs";

export const dynamic = "force-dynamic";

function getDefaultCredentials(): { username: string; password: string } | null {
  const envUser = process.env.AUTH_USERNAME?.trim();
  const envPass = process.env.AUTH_PASSWORD?.trim();
  if (envUser && envPass) {
    return { username: envUser, password: envPass };
  }

  const configPath = process.env.USER_CONFIG_PATH?.trim();
  if (!configPath) return null;

  try {
    const raw = fs.readFileSync(configPath, "utf8");
    const config = JSON.parse(raw) as {
      AUTH_USERNAME?: string;
      AUTH_PASSWORD?: string;
    };
    const cfgUser = config.AUTH_USERNAME?.trim();
    const cfgPass = config.AUTH_PASSWORD?.trim();
    if (cfgUser && cfgPass) {
      return { username: cfgUser, password: cfgPass };
    }
  } catch {
    // best effort
  }

  return null;
}

/**
 * POST /api/embed-auto-login
 *
 * Auto-login for the /embed page.
 * Accepts optional { username, password } in JSON body — overrides env-var defaults.
 * Falls back to AUTH_USERNAME / AUTH_PASSWORD environment variables.
 * Proxies the FastAPI Set-Cookie header back to the browser so the session
 * cookie is stored and all subsequent same-origin API calls work.
 */
export async function POST(req: NextRequest) {
  let bodyUsername: string | undefined;
  let bodyPassword: string | undefined;

  try {
    const body = await req.json();
    bodyUsername = typeof body.username === "string" ? body.username.trim() : undefined;
    bodyPassword = typeof body.password === "string" ? body.password : undefined;
  } catch {
    // no body or non-JSON — fine, we'll use env defaults
  }

  const username = bodyUsername || "";
  const password = bodyPassword || "";

  let resolvedUsername = username;
  let resolvedPassword = password;

  if (!resolvedUsername || !resolvedPassword) {
    const defaults = getDefaultCredentials();
    if (!defaults) {
      return NextResponse.json(
        { error: "No credentials provided and no default credentials configured" },
        { status: 400 }
      );
    }
    if (!resolvedUsername) resolvedUsername = defaults.username;
    if (!resolvedPassword) resolvedPassword = defaults.password;
  }

  const fastApiBase = getFastApiBaseUrl();
  let loginRes: Response;
  try {
    loginRes = await fetch(`${fastApiBase}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: resolvedUsername, password: resolvedPassword }),
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to reach auth service: ${String(err)}` },
      { status: 502 }
    );
  }

  if (!loginRes.ok) {
    const detail = await loginRes.text().catch(() => "Login failed");
    return NextResponse.json({ error: detail }, { status: loginRes.status });
  }

  const data = await loginRes.json().catch(() => ({}));
  const response = NextResponse.json(data);

  // Forward the session cookie from FastAPI to the browser
  const setCookie = loginRes.headers.get("set-cookie");
  if (setCookie) {
    response.headers.set("set-cookie", setCookie);
  }

  return response;
}
