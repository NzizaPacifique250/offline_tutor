import { NextResponse, type NextRequest } from "next/server";

// Pages validate their session against the API. The proxy only skips private
// rendering for visitors without a session cookie.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("clevo_session") && request.nextUrl.pathname !== "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|images/).*)"],
};
