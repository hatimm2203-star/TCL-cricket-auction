import type { AuctionSettings } from "@/types";

/**
 * Returns the bid increment applicable for a given current highest bid.
 * Supports up to 3 tiers:
 * - Tier 1 (base): `bid_increment` (e.g. +100 up to 1000)
 * - Tier 2 (>= `bid_increment_threshold`): `high_bid_increment` (e.g. +200 up to 2000)
 * - Tier 3 (>= `bid_increment_threshold_2`): `high_bid_increment_2` (e.g. +500 after 2000)
 */
export function getBidIncrement(
  currentBid: number,
  settings: AuctionSettings | null
): number {
  const baseIncrement = settings?.bid_increment ?? 100;
  const threshold1 = settings?.bid_increment_threshold ?? 0;
  const highIncrement1 = settings?.high_bid_increment ?? baseIncrement;
  const threshold2 = settings?.bid_increment_threshold_2 ?? 0;
  const highIncrement2 = settings?.high_bid_increment_2 ?? highIncrement1;

  if (threshold2 > 0 && currentBid >= threshold2) {
    return highIncrement2 > 0 ? highIncrement2 : highIncrement1;
  }

  if (threshold1 > 0 && currentBid >= threshold1) {
    return highIncrement1 > 0 ? highIncrement1 : baseIncrement;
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
