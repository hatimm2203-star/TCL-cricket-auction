import { redirect } from "next/navigation";

export default function LegacySpectatorRedirect() {
  redirect("/auction/spectator");
}
