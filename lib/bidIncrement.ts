import type { AuctionSettings } from "@/types";

/**
 * Returns the bid increment applicable for a given current highest bid.
 * Uses `high_bid_increment` once `currentBid >= bid_increment_threshold` (when threshold > 0).
 */
export function getBidIncrement(
  currentBid: number,
  settings: AuctionSettings | null
): number {
  const baseIncrement = settings?.bid_increment ?? 100;
  const threshold = settings?.bid_increment_threshold ?? 0;
  const highIncrement = settings?.high_bid_increment ?? baseIncrement;

  if (threshold > 0 && currentBid >= threshold) {
    return highIncrement > 0 ? highIncrement : baseIncrement;
  }

  return baseIncrement;
}

/**
 * Computes the minimum allowed next bid given the current auction state and settings.
 */
export function getMinNextBid(
  currentHighestBid: number,
  hasHighestTeam: boolean,
  settings: AuctionSettings | null
): number {
  if (!hasHighestTeam) {
    return currentHighestBid;
  }
  return currentHighestBid + getBidIncrement(currentHighestBid, settings);
}
