import { redirect } from "next/navigation";

export default function UsageRedirectPage() {
  redirect("/app/settings/usage");
}
