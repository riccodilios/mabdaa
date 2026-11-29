import { SignUp } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/env";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { redirect } from "next/navigation";

export default async function SignUpPage() {
  if (!isClerkConfigured()) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <h1
          className="text-2xl font-semibold"
          style={{ fontFamily: "var(--font-display)" }}
        >
          {brand.name} Sign up
        </h1>
        <p className="max-w-md text-center text-sm text-[var(--mabdaa-text-muted)]">
          Clerk is not configured. Add Clerk keys to enable registration.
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
      <SignUp
        fallbackRedirectUrl="/app"
        forceRedirectUrl="/app"
        signInUrl="/sign-in"
      />
    </div>
  );
}
