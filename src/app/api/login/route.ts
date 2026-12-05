import {
  accessCode,
  codesEqual,
  isAuthorized,
  isOpenAccess,
  issueLoginCookie,
  logoutCookie,
  revokeRequestSession,
  unauthorized,
} from "@/lib/auth";
import { clientIp, isLoginBlocked, registerLoginFailure, registerLoginSuccess } from "@/lib/rate-limit";

export async function GET(request: Request) {
  return Response.json(
    { ok: await isAuthorized(request), needsCode: !isOpenAccess() },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const expected = accessCode();
  if (expected === "") {
    if (!isOpenAccess()) return unauthorized();
    return Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  }

  const ip = clientIp(request);
  const blocked = await isLoginBlocked(ip);
  if (blocked.blocked) {
    return Response.json(
      { error: "too_many_attempts", retryAfterSec: blocked.retryAfterSec },
      {
        status: 429,
        headers: {
          "cache-control": "private, no-store",
          "retry-after": String(blocked.retryAfterSec),
        },
      },
    );
  }

  const body = (await request.json().catch(() => null)) as { code?: string } | null;
  const got = String(body?.code ?? "").trim();
  if (!codesEqual(got, expected)) {
    const fail = await registerLoginFailure(ip);
    if (fail.blocked) {
      return Response.json(
        { error: "too_many_attempts", retryAfterSec: fail.retryAfterSec },
        {
          status: 429,
          headers: {
            "cache-control": "private, no-store",
            "retry-after": String(fail.retryAfterSec),
          },
        },
      );
    }
    return unauthorized();
  }

  await registerLoginSuccess(ip);
  return Response.json(
    { ok: true },
    {
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": await issueLoginCookie(),
      },
    },
  );
}

export async function DELETE(request: Request) {
  await revokeRequestSession(request);
  return Response.json(
    { ok: true, needsCode: !isOpenAccess() },
    {
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": logoutCookie(),
      },
    },
  );
}
