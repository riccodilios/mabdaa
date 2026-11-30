import { SignUp } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/env";
import Link from "next/link";
import { brand } from "@/lib/brand";
import { redirect } from "next/navigation";
import { ClerkAuthShell } from "@/components/auth/clerk-auth-shell";
import { mabdaaClerkAppearance } from "@/lib/clerk/appearance";

export default async function SignUpPage() {
  if (!isClerkConfigured()) {
    return (
      <ClerkAuthShell>
        <div className="text-center">
          <h1
            className="text-xl font-semibold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            {brand.name} Sign up
          </h1>
          <p className="mt-3 text-sm text-[var(--mabdaa-text-muted)]">
            Clerk is not configured. Add Clerk keys to enable registration.
          </p>
          <Link href="/app/chat" className="mt-4 inline-block text-[var(--mabdaa-accent)]">
            Continue to workspace
          </Link>
        </div>
      </ClerkAuthShell>
    );
  }

  const { userId } = await auth();
  if (userId) redirect("/app/chat");

  return (
    <ClerkAuthShell>
      <SignUp
        fallbackRedirectUrl="/app/chat"
        forceRedirectUrl="/app/chat"
        signInUrl="/sign-in"
        appearance={mabdaaClerkAppearance}
      />
    </ClerkAuthShell>
  );
}
