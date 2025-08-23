import { clsx, type ClassValue } from 'clsx';
import { StreamReport } from 'server/types';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function detectSchemaVersion(feedId: string) {
  // Remove the '0x' prefix if present
  if (feedId.startsWith('0x')) {
    feedId = feedId.slice(2);
  }

  // Extract the first two bytes (4 hex characters)
  const firstTwoBytesHex = feedId.slice(0, 4);

  // Convert hex to a number and return with 'v' prefix
  return `v${parseInt(firstTwoBytesHex, 16)}`;
}

export const getReportPrice = (report?: StreamReport) => {
  if (!report) return BigInt(0);
  
  // Check if it's a V8 report (has midPrice field)
  if ('midPrice' in report && report.midPrice !== undefined) {
    return report.midPrice;
  }
  
  // Check if it's a V3/V4 report (has price field)
  if ('price' in report && report.price !== undefined) {
    return report.price;
  }
  
  return BigInt(0);
};
