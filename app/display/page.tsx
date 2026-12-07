import { redirect } from "next/navigation";

export default function LegacyDisplayRedirect() {
  redirect("/auction/display");
}
