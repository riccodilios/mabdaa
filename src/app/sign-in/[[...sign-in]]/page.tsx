import { SignIn } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/env";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { redirect } from "next/navigation";

export default async function SignInPage() {
  if (!isClerkConfigured()) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <h1
          className="text-2xl font-semibold"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {brand.name} Sign in
        </h1>
        <p className="max-w-md text-center text-sm text-[var(--mabdaa-text-muted)]">
          Clerk is not configured. Add NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and
          CLERK_SECRET_KEY to enable authentication.
        </p>
        <Link href="/app" className="text-[var(--mabdaa-accent)]">
          Continue to workspace (dev)
        </Link>
      </div>
    );
  }

  const { userId } = await auth();
  if (userId) redirect("/app");

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <SignIn
        fallbackRedirectUrl="/app"
        forceRedirectUrl="/app"
        signUpUrl="/sign-up"
      />
    </div>
  );
}
