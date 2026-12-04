import {
  accessCode,
  codesEqual,
  isAuthorized,
  isOpenAccess,
  loginCookie,
  logoutCookie,
  revokeRequestSession,
  unauthorized,
} from "@/lib/auth";
import {
  isLoginBlocked,
  loginClientKey,
  registerLoginFailure,
  registerLoginSuccess,
} from "@/lib/rate-limit";

export async function GET(request: Request) {
  return Response.json(
    { ok: isAuthorized(request), needsCode: !isOpenAccess() },
    { headers: { "cache-control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const expected = accessCode();
  if (expected === "") {
    if (!isOpenAccess()) return unauthorized();
    return Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  }

  const key = loginClientKey(request);
  const blocked = isLoginBlocked(key);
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
    const fail = registerLoginFailure(key);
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

  registerLoginSuccess(key);
  return Response.json(
    { ok: true },
    {
      headers: {
        "cache-control": "private, no-store",
        "set-cookie": loginCookie(),
      },
    },
  );
}

export async function DELETE(request: Request) {
  revokeRequestSession(request);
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
