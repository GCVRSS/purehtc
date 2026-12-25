import { NextResponse, type NextRequest } from "next/server";

/** Atalho para quem não entrou. A permissão de verdade é conferida pela API. */
export function proxy(request: NextRequest) {
  if (!request.cookies.has("pure_session")) {
    return NextResponse.redirect(new URL("/entrar", request.url));
  }
}

export const config = { matcher: ["/app/:path*", "/admin/:path*"] };
