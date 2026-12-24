import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) {
    if (process.env.NODE_ENV !== "production") return NextResponse.next();
    return NextResponse.json({ error: "Admin access is not configured." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization");
  if (authorization?.startsWith("Basic ")) {
    try {
      const credentials = atob(authorization.slice(6));
      const separator = credentials.indexOf(":");
      if (separator >= 0 && credentials.slice(0, separator) === username && credentials.slice(separator + 1) === password) return NextResponse.next();
    } catch {}
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="Art Affair Admin", charset="UTF-8"', "Cache-Control": "no-store" } });
}

export const config = { matcher: ["/dashboard/:path*", "/api/workshops/:path*", "/api/uploads/:path*"] };
