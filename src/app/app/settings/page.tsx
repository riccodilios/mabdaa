import { requireSession } from "@/lib/auth/session";
import { SettingsPanel } from "@/components/app/settings-panel";

export default async function SettingsPage() {
  const session = await requireSession();

  return (
    <SettingsPanel
      email={session?.user?.email ?? null}
      plan={session?.user?.plan ?? "free"}
    />
  );
}
