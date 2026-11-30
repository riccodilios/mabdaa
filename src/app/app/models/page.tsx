import { redirect } from "next/navigation";

/** In-app models explorer removed — chat picker is the source of truth. */
export default function AppModelsPage() {
  redirect("/app/chat");
}
