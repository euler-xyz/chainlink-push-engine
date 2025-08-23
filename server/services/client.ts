import {
  getCurrentChain as getCurrentSolanaChain,
  accountAddress as solanaAccountAddress,
  getBalance as getSolanaBalance,
  verifyReport as solanaVerifyReport,
  executeSolanaProgram,
} from './clientSolana';
import {
  getCurrentChain as getCurrentEvmChain,
  accountAddress as evmAccountAddress,
  getTokenBalance as getEvmBalance,
  getLinkBalance as getEvmLinkBalance,
  verifyReport as evmVerifyReport,
  executeContract as executeEVMContract,
} from './clientEvm';
import {
  getAbi,
  getChainId,
  getCluster,
  getFeedName,
  getFunctionArgs,
  getFunctionName,
  getIdl,
  getInstructionName,
  getInstructionPDA,
  getInstructionArgs,
  getSkipVerify,
  getVm,
  setSavedReport,
  getMarketStatusMode,
  getSavedReportMarketStatus,
  getPriceDelta,
  getSavedReportBenchmarkPrice,
} from 'server/store';
import { zeroAddress } from 'viem';
import { StreamReport } from 'server/types';
import { logger } from './logger';
import { formatUSD, printError } from 'server/utils';
import { getReportPrice } from '~/lib/utils';

export async function getCurrentChain() {
  const vm = await getVm();
  if (vm === 'svm') return { vm, ...(await getCurrentSolanaChain()) };
  return { vm, ...(await getCurrentEvmChain()) };
}

export async function getAddress() {
  const vm = await getVm();
  if (vm === 'svm') return solanaAccountAddress ?? zeroAddress;
  return evmAccountAddress;
}

export async function verifyReport(report: StreamReport) {
  const vm = await getVm();
  if (vm === 'svm') return solanaVerifyReport(report);
  return evmVerifyReport(report);
}

export async function getTokenBalance() {
  const vm = await getVm();
  if (vm === 'svm') return getSolanaBalance();
  return getEvmBalance();
}

export async function getLinkBalance() {
  const vm = await getVm();
  if (vm === 'svm') return;
  return getEvmLinkBalance();
}

export async function getCurrentChainId() {
  const vm = await getVm();
  if (vm === 'svm') return getCluster();
  return getChainId();
}

export async function dataUpdater({ report }: { report: StreamReport }) {
  try {
    const { feedId } = report;
    if (!feedId) {
      logger.warn(`🛑 Invalid report feedId | Aborting`, { report });
      return;
    }

    // Validate monitoring configuration consistency
    await validateMonitoringConfiguration();

    // Check if we should process this report based on monitoring mode
    if (!shouldProcessReport(report)) {
      logger.info(`⏭️ Skipping report - no trigger conditions met`, { feedId });
      return;
    }

    const vm = await getVm();
    if (vm === 'svm') {
      const cluster = await getCluster();
      if (!cluster) {
        logger.warn(
          '🛑 Cluster is missing. Connect to a chain and try again | Aborting'
        );
        return;
      }

      const idl = await getIdl(feedId, cluster);
      if (!idl) {
        logger.warn('🛑 No IDL provided | Aborting');
        return;
      }
      const instructionName = await getInstructionName(feedId, cluster);
      if (!instructionName) {
        logger.warn('🛑 No instruction name provided | Aborting');
        return;
      }
      const instructionPDA = await getInstructionPDA(feedId, cluster);
      if (!instructionPDA) {
        logger.warn(
          `🛑 No PDA for the instruction '${instructionName}' provided | Aborting`
        );
        return;
      }
      const instructionArgs = (await getInstructionArgs(feedId, cluster)).map(
        (arg) => JSON.parse(arg) as { name: string; type: string }
      );
      if (!instructionArgs || instructionArgs.length === 0) {
        logger.warn('⚠️ No args provided');
        return;
      }

      const skipVerify = (await getSkipVerify(feedId, cluster)) === 'true';

      const reportPayload = skipVerify
        ? report
        : await solanaVerifyReport(report);
      if (!reportPayload) {
        logger.warn(`🛑 Verified report is missing | Aborting`);
        return;
      }

      const transaction = await executeSolanaProgram({
        report: reportPayload,
        idl,
        instructionName,
        instructionPDA,
        instructionArgs,
      });
      if (
        !transaction?.meta?.logMessages ||
        transaction?.meta?.logMessages.length === 0
      ) {
        logger.warn('⚠️ No log messages found in transaction details', {
          transaction,
        });
        return;
      }

      for (const log of transaction.meta.logMessages) {
        if (log.includes('success')) {
          logger.info(`ℹ️ Transaction status: success`, {
            transaction,
          });
          await setSavedReport(report);
          
          // Log success consistently
          logger.info(
            `💾 Report processed successfully | ${await getFeedName(report.feedId)}`,
            { report }
          );
          return;
        }
      }
    }
    const chainId = await getChainId();
    if (!chainId) {
      logger.warn(
        `🛑 ChainId is missing. Connect to a chain and try again | Aborting`
      );
      return;
    }

    const functionName = await getFunctionName(feedId, chainId);
    if (!functionName) {
      logger.warn(`🛑 Function name is missing | Aborting`);
      return;
    }
    const abi = await getAbi(feedId, chainId);
    if (!abi) {
      logger.warn(`🛑 Contract ABI is missing | Aborting`);
      return;
    }

    const skipVerify = (await getSkipVerify(feedId, chainId)) === 'true';

    const reportPayload = skipVerify ? report : await evmVerifyReport(report);
    if (!reportPayload) {
      logger.warn(`🛑 Verified report is missing | Aborting`);
      return;
    }

    const transaction = await executeEVMContract({
      report: reportPayload,
      abi: JSON.parse(abi),
      functionName,
      functionArgs: await getFunctionArgs(feedId, chainId),
    });
    if (transaction?.status) {
      logger.info(`ℹ️ Transaction status: ${transaction?.status}`, { transaction });
    }
    if (transaction?.status === 'success') {
      await setSavedReport(report);
      
      // Log success consistently
      logger.info(
        `💾 Report processed successfully | ${await getFeedName(report.feedId)}`,
        { report }
      );
    }
  } catch (error) {
    logger.error(printError(error), error);
    console.error(error);
  }
}

/**
 * Validate configuration consistency between monitoring modes
 */
async function validateMonitoringConfiguration(): Promise<void> {
  const marketStatusMode = await getMarketStatusMode();
  const priceDelta = await getPriceDelta();
  
  if (marketStatusMode && JSON.parse(marketStatusMode).enabled) {
    // Market status mode is enabled
    if (priceDelta && Number(priceDelta) > 0) {
      logger.warn(
        `⚠️ Configuration inconsistency detected: Market status mode is enabled but priceDeltaPercentage is ${priceDelta}%. ` +
        `The bot will use market status monitoring and ignore price delta. ` +
        `Consider setting priceDeltaPercentage to 0 or removing it to avoid confusion.`
      );
    }
  } else {
    // Market status mode is disabled or not configured
    if (!priceDelta || Number(priceDelta) === 0) {
      logger.warn(
        `⚠️ Configuration inconsistency detected: Market status mode is disabled but priceDeltaPercentage is ${priceDelta || 'not set'}. ` +
        `The bot will process ALL reports without filtering. ` +
        `Consider setting priceDeltaPercentage > 0 for efficient monitoring or enabling market status mode.`
      );
    }
  }
}

/**
 * Determine if a report should be processed based on monitoring mode
 */
async function shouldProcessReport(report: StreamReport): Promise<boolean> {
  const marketStatusMode = await getMarketStatusMode();
  
  if (marketStatusMode && JSON.parse(marketStatusMode).enabled) {
    // Market status mode enabled - use market status logic
    return shouldProcessMarketStatus(report);
  }
  
  // Default: always use price delta mode (existing behavior)
  return shouldProcessPriceDelta(report);
}

/**
 * Check if report should be processed based on market status
 */
async function shouldProcessMarketStatus(report: StreamReport): Promise<boolean> {
  const marketStatusMode = await getMarketStatusMode();
  if (!marketStatusMode) return false;
  
  const config = JSON.parse(marketStatusMode);
  
  if ('marketStatus' in report && report.marketStatus !== undefined) {
    const currentStatus = Number(report.marketStatus);
    const lastStatusNum = await getSavedReportMarketStatus(report.feedId);
    
    // Check if status changed (or if this is the first time)
    if (lastStatusNum === null || currentStatus !== lastStatusNum) {
      // Check specific status triggers
      if (config.triggerOnMarketOpen && currentStatus === 2) {
        return true;
      }
      
      if (config.triggerOnMarketClose && currentStatus === 1) {
        return true;
      }
    }
  }
  
  return false;
}

/**
 * Check if report should be processed based on price delta
 */
async function shouldProcessPriceDelta(report: StreamReport): Promise<boolean> {
  // Get price delta from config
  const priceDelta = await getPriceDelta();
  if (!priceDelta) return true;
  
  const delta = Number(priceDelta);
  if (delta <= 0) return true;
  
  // Get last saved price
  const lastPrice = await getSavedReportBenchmarkPrice(report.feedId);
  if (!lastPrice) return true; // First report, always process
  
  const currentPrice = getReportPrice(report);
  if (currentPrice === 0n) return false;
  
  const priceChange = Math.abs(Number(currentPrice - lastPrice) / Number(lastPrice));
  return priceChange >= delta;
}
