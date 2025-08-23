import { Form, Link, useLoaderData, useRevalidator } from '@remix-run/react';
import CronExpressionParser from 'cron-parser';
import { Power, Play, Plus, Trash2Icon, Pencil, FilePen } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getFeedName,
  getFeeds,
  getGasCap,
  getInterval,
  getPriceDelta,
  getSavedReportBenchmarkPrice,
  getMarketStatusMode,
} from 'server/store';
import { formatUSD } from 'server/utils';
import { formatEther } from 'viem';
import { fetchLatestPrice, fetchStatus } from '~/api';
import { Button, buttonVariants } from '~/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '~/components/ui/tooltip';
import { cn, detectSchemaVersion, getReportPrice } from '~/lib/utils';

export async function loader() {
  const [feeds, interval, priceDelta, gasCap, marketStatusMode] = await Promise.all([
    (async function () {
      const feedsIds = await getFeeds();
      return await Promise.all(
        feedsIds.map(async (feedId) => ({
          feedId,
          name: await getFeedName(feedId),
          savedPrice: await getSavedReportBenchmarkPrice(feedId),
          latestReport: await fetchLatestPrice(feedId),
          status: await fetchStatus(feedId),
        }))
      );
    })(),
    getInterval(),
    getPriceDelta(),
    getGasCap(),
    getMarketStatusMode(),
  ]);
  return { feeds, interval, priceDelta, gasCap, marketStatusMode };
}

export default function Index() {
  const { feeds, interval, priceDelta, gasCap, marketStatusMode } =
    useLoaderData<typeof loader>();

  const revalidator = useRevalidator();
  const [nextThree, setNextThree] = useState<string[]>([]);

  // Parse market status mode configuration
  const marketStatusConfig = marketStatusMode ? JSON.parse(marketStatusMode) : null;
  const isMarketStatusMode = marketStatusConfig?.enabled || false;

  useEffect(() => {
    const intervalId = setInterval(() => {
      if (revalidator.state === 'idle') {
        revalidator.revalidate();
        if (!interval) {
          setNextThree([]);
          return;
        }
        try {
          const parsedInterval = CronExpressionParser.parse(interval);
          setNextThree(parsedInterval.take(3).map((date) => date.toString()));
        } catch (err) {
          setNextThree([]);
        }
      }
    }, 5000);
    return () => {
      clearInterval(intervalId);
    };
  }, [interval, revalidator]);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Data streams</CardTitle>
          <CardDescription>
            The feeds you are subscribed to. Check{' '}
            <a
              href="https://docs.chain.link/data-streams/crypto-streams"
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: 'link' }), 'p-0 h-auto')}
            >
              Chainlink Data Streams documentation
            </a>{' '}
            for a list of supported streams.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table className="border-separate border-spacing-y-2">
            <TableHeader>
              <TableRow>
                <TableHead>Stream</TableHead>
                <TableHead>Feed ID</TableHead>
                <TableHead>Report Schema</TableHead>
                <TableHead>Contract</TableHead>
                <TableHead>Saved Price</TableHead>
                <TableHead>Last Reported</TableHead>
                <TableHead>Market Status</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Remove</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {feeds.map((feed, i) => (
                <TableRow
                  key={i}
                  className="rounded-md ring-1 ring-inset ring-gray-300 bg-background [&_td:last-child]:rounded-r-md [&_td:first-child]:rounded-l-md"
                >
                  <TableCell>{feed.name}</TableCell>
                  <TableCell>{feed.feedId}</TableCell>
                  <TableCell>
                    <span className="inline-flex items-center rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700 ring-1 ring-gray-600/20 ring-inset">
                      {detectSchemaVersion(feed.feedId)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Link
                      to={`/contract/${feed.feedId}`}
                      className={cn(
                        buttonVariants({ variant: 'ghost', size: 'icon' }),
                        'hover:text-primary hover:ring-1 hover:ring-primary'
                      )}
                    >
                      <FilePen className="size-6" />
                    </Link>
                  </TableCell>
                  <TableCell>
                    {formatUSD(BigInt(feed.savedPrice ?? 0))}
                  </TableCell>
                  <TableCell>
                    {formatUSD(BigInt(feed.latestReport ?? 0))}
                  </TableCell>
                  <TableCell>
                    <MarketStatusIndicator feedId={feed.feedId} />
                  </TableCell>
                  <TableCell>
                    <Status status={feed.status} />
                  </TableCell>
                  <TableCell>
                    <Form
                      method="post"
                      action="feed/delete"
                      onSubmit={(event) => {
                        const response = confirm(`Delete stream ${feed.name}?`);
                        if (!response) {
                          event.preventDefault();
                        }
                      }}
                    >
                      <Button
                        type="submit"
                        size="icon"
                        variant="ghost"
                        name="feedId"
                        value={feed.feedId}
                        className="hover:text-red-500 hover:ring-1 hover:ring-red-500"
                      >
                        <Trash2Icon className="size-6" />
                      </Button>
                    </Form>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
        <CardFooter>
          <div className="flex gap-4 flex-wrap">
            <Form
              method="post"
              action="schedule/start"
              onSubmit={(event) => {
                const response = confirm(`Start all data streams`);
                if (!response) {
                  event.preventDefault();
                }
              }}
            >
              <Button
                type="submit"
                className="bg-green-600 hover:bg-green-600/90"
              >
                <Play /> Start
              </Button>
            </Form>
            <Form
              method="post"
              action="schedule/stop"
              onSubmit={(event) => {
                const response = confirm(`Stop all data streams`);
                if (!response) {
                  event.preventDefault();
                }
              }}
            >
              <Button type="submit" className="bg-red-600 hover:bg-red-600/90">
                <Power /> Stop
              </Button>
            </Form>
            <Link
              to="/feed/new"
              className={cn(buttonVariants({ variant: 'default' }), 'w-fit')}
            >
              <Plus />
              Add new data stream
            </Link>
          </div>
        </CardFooter>
      </Card>
      <div className="grid md:grid-cols-2 gap-10">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl font-semibold">Schedule</CardTitle>
            <CardDescription>
              Set the interval to check for price changes and write it on-chain.
              It is represented as a cron expression with granularity in
              seconds.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p>
              Pattern: <strong>{interval}</strong>
            </p>
            {nextThree.length > 0 && (
              <div className="text-muted-foreground italic">
                <p className="font-semibold">Next three execution dates:</p>
                {nextThree.map((n, i) => (
                  <p key={i}>{n}</p>
                ))}
              </div>
            )}
          </CardContent>
          <CardFooter>
            <Link
              to="/schedule/new"
              className={cn(buttonVariants({ variant: 'default' }), 'w-fit')}
            >
              <Pencil />
              Set new pattern
            </Link>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Verifier Contracts</CardTitle>
            <CardDescription>
              The addresses of the contracts responsible for reports
              verification.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Link
              to="/verifiers"
              className={cn(buttonVariants({ variant: 'default' }), 'w-fit')}
            >
              <Pencil /> Verifier addresses
            </Link>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Price delta percentage</CardTitle>
            <CardDescription>
              Set the price deviation threshold. Only changes that meet or
              exceed the specified percentage difference will be recorded
              on-chain. This applies in both directions. For example, if you set
              the threshold to 5%, only changes equal to or more than +5% or -5%
              will be considered valid deviations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p>
              <strong>{`${priceDelta ?? 0}%`}</strong>
            </p>
            <Form
              method="post"
              action="price/delta"
              id="delta-form"
              className="space-y-4"
            >
              <div>
                <Label htmlFor="priceDelta">New price delta</Label>
                <Input
                  name="priceDelta"
                  type="number"
                  step="0.0001"
                  min="0"
                  placeholder="0.0001%"
                />
              </div>
              <Button type="submit">Submit</Button>
            </Form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Market Status Monitoring</CardTitle>
            <CardDescription>
              Configure market status monitoring mode. When enabled, the bot will
              process reports based on market status changes (open/close) instead
              of price changes. This mode is exclusive with price delta monitoring.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center space-x-2">
                <div className="w-4 h-4 rounded-full bg-gray-200 flex items-center justify-center">
                  {isMarketStatusMode ? (
                    <div className="w-2 h-2 rounded-full bg-green-500"></div>
                  ) : (
                    <div className="w-2 h-2 rounded-full bg-gray-400"></div>
                  )}
                </div>
                <span className="text-sm font-medium">
                  {isMarketStatusMode ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              
              {isMarketStatusMode && marketStatusConfig && (
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>• Triggers on market open: {marketStatusConfig.triggerOnMarketOpen ? 'Yes' : 'No'}</p>
                  <p>• Triggers on market close: {marketStatusConfig.triggerOnMarketClose ? 'Yes' : 'No'}</p>
                </div>
              )}
              
              <p className="text-xs text-muted-foreground">
                {isMarketStatusMode 
                  ? 'Currently monitoring market status changes. Price delta monitoring is disabled.'
                  : 'Currently using price delta monitoring. Market status monitoring is disabled.'
                }
              </p>
            </div>
          </CardContent>
          <CardFooter>
            <Link
              to="/market-status/config"
              className={cn(buttonVariants({ variant: 'outline' }), 'w-fit')}
            >
              <Pencil /> Configure Market Status Mode
            </Link>
          </CardFooter>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Gas cap</CardTitle>
            <CardDescription>
              Set the maximum amount of gas you are willing to spend on a
              transaction. If the estimated gas is greater, the transaction will
              be canceled. The value is set in WEI (the smallest unit on the
              chain).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p>
              <strong>{`${formatEther(
                BigInt(gasCap ?? 0)
              )} ETH (${gasCap} WEI)`}</strong>
            </p>
            <Form
              method="post"
              action="gas/cap"
              id="gas-cap-form"
              className="space-y-4"
            >
              <div>
                <Label htmlFor="gasCap">New gas cap WEI</Label>
                <Input name="gasCap" type="number" min="0" />
              </div>
              <Button type="submit">Submit</Button>
            </Form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function MarketStatusIndicator({ feedId }: { feedId: string }) {
  const schemaVersion = detectSchemaVersion(feedId);
  
  if (schemaVersion === 'v8') {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>
            <span className="inline-flex items-center rounded-md bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-blue-600/20 ring-inset">
              V8
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <p>V8 Report Schema - Supports market status monitoring</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger>
          <span className="inline-flex items-center rounded-md bg-gray-100 px-2 py-1 text-xs font-medium text-gray-700 ring-1 ring-gray-600/20 ring-inset">
            {schemaVersion}
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p>{schemaVersion} Report Schema - Traditional price monitoring</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function Status({ status }: { status?: number | string }) {
  if (status === 0)
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>
            <span className="inline-flex items-center rounded-md bg-yellow-100 px-2 py-1 text-xs font-medium text-yellow-700 ring-1 ring-yellow-600/20 ring-inset">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-yellow-500 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-yellow-500"></span>
              </span>
              <span className="ml-1">Connecting</span>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <p>Connecting</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );

  if (status === 1)
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>
            <span className="inline-flex items-center rounded-md bg-green-100 px-2 py-1 text-xs font-medium text-green-700 ring-1 ring-green-600/20 ring-inset">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-green-500"></span>
              </span>
              <span className="ml-1">Running</span>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <p>Running</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );

  if (status === 2)
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger>
            <span className="inline-flex items-center rounded-md bg-orange-100 px-2 py-1 text-xs font-medium text-orange-700 ring-1 ring-orange-600/20 ring-inset">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-orange-500 opacity-75"></span>
                <span className="relative inline-flex h-2 w-2 rounded-full bg-orange-500"></span>
              </span>
              <span className="ml-1">Stopping</span>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            <p>Stopping</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger>
          <span className="inline-flex items-center rounded-md bg-red-100 px-2 py-1 text-xs font-medium text-red-700 ring-1 ring-red-600/20 ring-inset">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75"></span>
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500"></span>
            </span>
            <span className="ml-1">Stopped</span>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p>Stopped</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
