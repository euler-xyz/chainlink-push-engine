import { logger } from './logger.js';
import { ReportV3, ReportV4, ReportV8 } from '../types.js';
import crypto from 'crypto';

// Chainlink Data Streams REST API endpoints
const DATASTREAMS_BASE_URL = process.env.DATASTREAMS_HOSTNAME || 'https://api.testnet-dataengine.chain.link';

// Authentication credentials from environment variables
const API_KEY = process.env.DATASTREAMS_CLIENT_ID;
const API_SECRET = process.env.DATASTREAMS_CLIENT_SECRET;

export interface ChainlinkFeedData {
  feedId: string;
  report: ReportV3 | ReportV4 | ReportV8 | null;
  error?: string;
}

/**
 * Generate Chainlink Data Streams API authentication headers
 * Based on official documentation: https://docs.chain.link/data-streams/reference/data-streams-api/authentication
 */
function generateAuthHeaders(feedId: string): { [key: string]: string } {
  if (!API_KEY || !API_SECRET) {
    throw new Error('DATASTREAMS_CLIENT_ID and DATASTREAMS_CLIENT_SECRET environment variables are required');
  }

  // Generate timestamp in milliseconds (as required by documentation)
  const timestamp = Date.now().toString();
  
  // API parameters
  const method = 'GET';
  const basePath = '/api/v1/reports/latest';
  const fullPath = `${basePath}?feedID=${feedId}`;
  
  // Calculate body hash for empty string (GET request)
  const bodyHash = crypto.createHash('sha256').update('').digest('hex');
  
  // Create string to sign: "METHOD FULL_PATH BODY_HASH API_KEY TIMESTAMP"
  const stringToSign = `${method} ${fullPath} ${bodyHash} ${API_KEY} ${timestamp}`;
  
  // Generate HMAC-SHA256 signature
  const signature = crypto.createHmac('sha256', API_SECRET).update(stringToSign).digest('hex');
  
  return {
    'Authorization': API_KEY,
    'X-Authorization-Timestamp': timestamp,
    'X-Authorization-Signature-SHA256': signature,
    'Content-Type': 'application/json',
  };
}

/**
 * Fetch current market data for a specific feed from Chainlink's REST API
 * Supports V3, V4, and V8 report schemas
 */
export async function fetchCurrentFeedData(feedId: string): Promise<ChainlinkFeedData> {
  try {
    logger.info(`🔍 Fetching current data for feed ${feedId} via REST API`);
    
    // Check if authentication credentials are available
    if (!API_KEY || !API_SECRET) {
      logger.error(`❌ Missing authentication credentials for feed ${feedId}`);
      return { 
        feedId, 
        report: null, 
        error: 'Missing DATASTREAMS_CLIENT_ID or DATASTREAMS_CLIENT_SECRET environment variables' 
      };
    }
    
    // Generate authentication headers
    const authHeaders = generateAuthHeaders(feedId);
    
    // Try to get the latest report from the feed
    const response = await fetch(`${DATASTREAMS_BASE_URL}/api/v1/reports/latest?feedID=${feedId}`, {
      method: 'GET',
      headers: authHeaders,
    });

    if (!response.ok) {
      if (response.status === 401) {
        logger.error(`❌ Authentication failed for feed ${feedId} - check API credentials`);
        return { feedId, report: null, error: 'Authentication failed - invalid API key/secret' };
      } else if (response.status === 403) {
        logger.error(`❌ Access forbidden for feed ${feedId} - check API permissions`);
        return { feedId, report: null, error: 'Access forbidden - insufficient permissions' };
      } else if (response.status === 404) {
        logger.warn(`⚠️ No reports found for feed ${feedId} - feed may be inactive`);
        return { feedId, report: null, error: 'No reports available' };
      }
      
      const errorText = await response.text();
      logger.error(`❌ Failed to fetch feed data for ${feedId}: ${response.status} ${errorText}`);
      return { feedId, report: null, error: `HTTP ${response.status}: ${errorText}` };
    }

    const data = await response.json();
    
    // Extract the report object from the response
    const reportData = data.report;
    if (!reportData) {
      logger.error(`❌ No report data in API response for feed ${feedId}`);
      return { feedId, report: null, error: 'No report data in API response' };
    }
    
    // Parse the report based on its structure
    const report = parseReportFromAPI(reportData, feedId);
    
    if (report) {
      logger.info(`✅ Successfully fetched current data for feed ${feedId}`);
      return { feedId, report };
    } else {
      logger.warn(`⚠️ Could not parse report data for feed ${feedId}`);
      return { feedId, report: null, error: 'Invalid report format' };
    }

  } catch (error) {
    logger.error(`❌ Error fetching feed data for ${feedId}:`, error);
    return { feedId, report: null, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Parse report data from Chainlink API response
 * Handles V3, V4, and V8 report schemas dynamically
 */
function parseReportFromAPI(apiData: any, feedId: string): ReportV3 | ReportV4 | ReportV8 | null {
  try {
    // Check if this is a V8 report (RWA assets)
    if (apiData.reportVersion === 8 || apiData.midPrice !== undefined) {
      const v8Report: ReportV8 = {
        reportVersion: apiData.reportVersion || 8,
        verifiedReport: apiData.verifiedReport || '0x',
        feedId: feedId as `0x${string}`,
        validFromTimestamp: apiData.validFromTimestamp || Math.floor(Date.now() / 1000),
        observationsTimestamp: apiData.observationsTimestamp || Math.floor(Date.now() / 1000),
        nativeFee: BigInt(apiData.nativeFee || 0),
        linkFee: BigInt(apiData.linkFee || 0),
        expiresAt: apiData.expiresAt || Math.floor(Date.now() / 1000) + 3600,
        lastUpdateTimestamp: BigInt(apiData.lastUpdateTimestamp || Math.floor(Date.now() / 1000)),
        midPrice: BigInt(apiData.midPrice || 0),
        marketStatus: apiData.marketStatus || 1, // Default to closed if not specified
        rawReport: apiData.rawReport || '0x',
        parameterPayload: apiData.parameterPayload || '0x',
      };
      return v8Report;
    }
    
    // Check if this is a V4 report
    if (apiData.reportVersion === 4 || apiData.marketStatus !== undefined) {
      const v4Report: ReportV4 = {
        reportVersion: apiData.reportVersion || 4,
        verifiedReport: apiData.verifiedReport || '0x',
        feedId: feedId as `0x${string}`,
        validFromTimestamp: apiData.validFromTimestamp || Math.floor(Date.now() / 1000),
        observationsTimestamp: apiData.observationsTimestamp || Math.floor(Date.now() / 1000),
        nativeFee: BigInt(apiData.nativeFee || 0),
        linkFee: BigInt(apiData.linkFee || 0),
        expiresAt: apiData.expiresAt || Math.floor(Date.now() / 1000) + 3600,
        price: BigInt(apiData.price || 0),
        marketStatus: apiData.marketStatus || 1,
        rawReport: apiData.rawReport || '0x',
        parameterPayload: apiData.parameterPayload || '0x',
      };
      return v4Report;
    }
    
    // Check if this is a V3 report (crypto assets)
    if (apiData.reportVersion === 3 || apiData.price !== undefined) {
      const v3Report: ReportV3 = {
        reportVersion: apiData.reportVersion || 3,
        verifiedReport: apiData.verifiedReport || '0x',
        feedId: feedId as `0x${string}`,
        validFromTimestamp: apiData.validFromTimestamp || Math.floor(Date.now() / 1000),
        observationsTimestamp: apiData.observationsTimestamp || Math.floor(Date.now() / 1000),
        nativeFee: BigInt(apiData.nativeFee || 0),
        linkFee: BigInt(apiData.linkFee || 0),
        expiresAt: apiData.expiresAt || Math.floor(Date.now() / 1000) + 3600,
        price: BigInt(apiData.price || 0),
        bid: BigInt(apiData.bid || 0),
        ask: BigInt(apiData.ask || 0),
        rawReport: apiData.rawReport || '0x',
        parameterPayload: apiData.parameterPayload || '0x',
      };
      return v3Report;
    }
    
    // If we can't determine the type, try to create a generic report
    logger.warn(`⚠️ Unknown report format for feed ${feedId}, attempting generic parsing`);
    
    const genericReport: any = {
      reportVersion: apiData.reportVersion || 8,
      verifiedReport: apiData.verifiedReport || '0x',
      feedId: feedId as `0x${string}`,
      validFromTimestamp: apiData.validFromTimestamp || Math.floor(Date.now() / 1000),
      observationsTimestamp: apiData.observationsTimestamp || Math.floor(Date.now() / 1000),
      nativeFee: BigInt(apiData.nativeFee || 0),
      linkFee: BigInt(apiData.linkFee || 0),
      expiresAt: apiData.expiresAt || Math.floor(Date.now() / 1000) + 3600,
      rawReport: apiData.fullReport || '0x', // Use fullReport as rawReport (same as WebSocket)
      parameterPayload: apiData.parameterPayload || '0x',
    };
    
    // Add type-specific fields if available
    if (apiData.midPrice !== undefined) {
      genericReport.midPrice = BigInt(apiData.midPrice || 0);
      genericReport.marketStatus = apiData.marketStatus || 1;
      genericReport.lastUpdateTimestamp = BigInt(apiData.lastUpdateTimestamp || Math.floor(Date.now() / 1000));
    } else if (apiData.price !== undefined) {
      genericReport.price = BigInt(apiData.price || 0);
      if (apiData.marketStatus !== undefined) {
        genericReport.marketStatus = apiData.marketStatus;
      }
    }
    
    return genericReport;
    
  } catch (error) {
    logger.error(`❌ Error parsing report data for feed ${feedId}:`, error);
    return null;
  }
}

/**
 * Get market status description for logging
 */
export function getMarketStatusDescription(marketStatus: number): string {
  switch (marketStatus) {
    case 0: return 'unknown';
    case 1: return 'closed';
    case 2: return 'open';
    default: return `unknown (${marketStatus})`;
  }
}

/**
 * Check if a feed is active and has recent data
 */
export async function isFeedActive(feedId: string): Promise<boolean> {
  try {
    const feedData = await fetchCurrentFeedData(feedId);
    if (!feedData.report) return false;
    
    const now = Math.floor(Date.now() / 1000);
    const reportAge = now - Number(feedData.report.validFromTimestamp);
    
    // Consider feed active if report is less than 1 hour old
    return reportAge < 3600;
  } catch {
    return false;
  }
} 