import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { DEMO_COOKIE, isLibraryMode, PUBLIC_PATHS, SUPABASE_ANON_KEY, SUPABASE_URL } from "./lib/config";
import { demoSecret, verifyCard } from "./lib/auth/demo-card";

/** Gate: every page except the membership desk requires a card. */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
  let response = NextResponse.next({ request });
  let signedIn = false;

  if (isLibraryMode) {
    const sb = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    const { data } = await sb.auth.getUser();
    signedIn = Boolean(data.user);
  } else {
    signedIn = Boolean(await verifyCard(request.cookies.get(DEMO_COOKIE)?.value, demoSecret()));
  }

  if (!signedIn && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/card";
    url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico|txt)$).*)"],
};
