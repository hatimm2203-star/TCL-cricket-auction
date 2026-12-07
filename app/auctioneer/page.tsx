import { redirect } from "next/navigation";

export default function LegacyAuctioneerRedirect() {
  redirect("/auction/auctioneer");
}
