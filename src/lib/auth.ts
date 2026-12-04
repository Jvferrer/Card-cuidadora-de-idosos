import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "financeiro_ok";

export function accessCode(): string {
  return process.env.FINANCEIRO_ACCESS_CODE?.trim() ?? "";
}

export function isOpenAccess(): boolean {
  return accessCode() === "" && process.env.NODE_ENV !== "production";
}

export function tokenFor(code: string): string {
  return createHmac("sha256", code).update("finance-bivisoni-session").digest("hex");
}

function readCookie(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`));
  return match ? match.slice(COOKIE.length + 1) : null;
}

export function isAuthorized(request: Request): boolean {
  const code = accessCode();
  if (code === "") return isOpenAccess();
  const got = readCookie(request);
  if (!got) return false;
  const expected = tokenFor(code);
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookieFlags(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax${secure}`;
}

export function loginCookie(code: string): string {
  return `${COOKIE}=${tokenFor(code)}; ${cookieFlags()}; Max-Age=31536000`;
}

export function logoutCookie(): string {
  return `${COOKIE}=; ${cookieFlags()}; Max-Age=0`;
}

export function unauthorized(): Response {
  return Response.json(
    { error: "unauthorized" },
    { status: 401, headers: { "cache-control": "private, no-store" } },
  );
}

export function codesEqual(got: string, expected: string): boolean {
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
