import { redirect } from "next/navigation";

export default function DevelopersKeysRedirectPage() {
  redirect("/app/settings/keys");
}
