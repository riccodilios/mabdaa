import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const isPublicRoute = createRouteMatcher([
  "/",
  "/models(.*)",
  "/pricing(.*)", // redirects home — keep public
  "/developers(.*)",
  "/docs(.*)",
  "/about(.*)",
  "/privacy(.*)",
  "/terms(.*)",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/api/health(.*)",
  "/api/models(.*)", // catalogue + sync; auth for sync handled in route
  "/api/chat(.*)", // session or MABDAA_DEV_API_KEY handled in route
  "/api/v1(.*)", // API key / session / dev token handled in route handlers
  "/v1(.*)", // public OpenAI-compatible alias; auth is inside the handlers
]);

const isClerkEnabled = Boolean(
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    process.env.CLERK_SECRET_KEY,
);

function passthroughMiddleware(_req: NextRequest) {
  void _req;
  return NextResponse.next();
}

export default isClerkEnabled
  ? clerkMiddleware(async (auth, req) => {
      if (!isPublicRoute(req)) {
        await auth.protect();
      }
    })
  : passthroughMiddleware;

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
