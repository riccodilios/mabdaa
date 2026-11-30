import { redirect } from "next/navigation";

export default function DevelopersUsageRedirectPage() {
  redirect("/app/settings/usage");
}
