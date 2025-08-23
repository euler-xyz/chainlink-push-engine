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
    
    const fullReport = reportData.fullReport || '0x';
    
    if (!fullReport || fullReport === '0x') {
      logger.warn(`⚠️ No fullReport data available for feed ${feedId}`);
      return { feedId, report: null, error: 'No report data available' };
    }
    
    const report = {
      feedId: feedId as `0x${string}`,
      rawReport: fullReport,
    } as any;
    
    logger.info(`✅ Successfully fetched current data for feed ${feedId}`);
    return { feedId, report };

  } catch (error) {
    logger.error(`❌ Error fetching feed data for ${feedId}:`, error);
    return { feedId, report: null, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}
