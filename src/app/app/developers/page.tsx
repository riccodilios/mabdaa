import { redirect } from "next/navigation";

export default function DevelopersRedirectPage() {
  redirect("/app/settings/keys");
}
