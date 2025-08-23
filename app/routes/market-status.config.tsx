import { ActionFunctionArgs, LoaderFunctionArgs, redirect } from '@remix-run/node';
import { Form, useLoaderData } from '@remix-run/react';
import { ArrowLeft } from 'lucide-react';
import { getMarketStatusMode, setMarketStatusMode } from 'server/store';
import { Button, buttonVariants } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { Switch } from '~/components/ui/switch';
import { Link } from '@remix-run/react';

export async function loader({}: LoaderFunctionArgs) {
  const marketStatusMode = await getMarketStatusMode();
  return { marketStatusMode };
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const enabled = formData.get('enabled') === 'true';
  const triggerOnMarketOpen = formData.get('triggerOnMarketOpen') === 'true';
  const triggerOnMarketClose = formData.get('triggerOnMarketClose') === 'true';

  const config = {
    enabled,
    triggerOnMarketOpen,
    triggerOnMarketClose,
  };

  await setMarketStatusMode(JSON.stringify(config));
  
  return redirect('/');
}

export default function MarketStatusConfig() {
  const { marketStatusMode } = useLoaderData<typeof loader>();
  const currentConfig = marketStatusMode ? JSON.parse(marketStatusMode) : null;

  return (
    <div className="container mx-auto py-8 space-y-6">
      <div className="flex items-center space-x-4">
        <Link to="/" className={buttonVariants({ variant: 'ghost', size: 'icon' })}>
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="text-3xl font-bold">Market Status Monitoring Configuration</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Configure Market Status Monitoring</CardTitle>
          <CardDescription>
            Enable market status monitoring to process reports based on market open/close events
            instead of price changes. This mode is exclusive with price delta monitoring.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form method="post" className="space-y-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="enabled">Enable Market Status Monitoring</Label>
                  <p className="text-sm text-muted-foreground">
                    When enabled, the bot will monitor market status changes instead of price changes.
                  </p>
                </div>
                <Switch
                  id="enabled"
                  name="enabled"
                  defaultChecked={currentConfig?.enabled || false}
                  value="true"
                />
              </div>

              <div className="space-y-4 pl-6 border-l-2 border-gray-200">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="triggerOnMarketOpen">Trigger on Market Open</Label>
                    <p className="text-sm text-muted-foreground">
                      Process reports when market status changes to "Open" (status 2).
                    </p>
                  </div>
                  <Switch
                    id="triggerOnMarketOpen"
                    name="triggerOnMarketOpen"
                    defaultChecked={currentConfig?.triggerOnMarketOpen || false}
                    value="true"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="triggerOnMarketClose">Trigger on Market Close</Label>
                    <p className="text-sm text-muted-foreground">
                      Process reports when market status changes to "Closed" (status 1).
                    </p>
                  </div>
                  <Switch
                    id="triggerOnMarketClose"
                    name="triggerOnMarketClose"
                    defaultChecked={currentConfig?.triggerOnMarketClose || false}
                    value="true"
                  />
                </div>
              </div>
            </div>

            <div className="pt-4 border-t">
              <Button type="submit" className="w-full">
                Save Configuration
              </Button>
            </div>
          </Form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How It Works</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <h4 className="font-semibold">Market Status Values:</h4>
            <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
              <li><strong>Status 0:</strong> Unknown/Connecting</li>
              <li><strong>Status 1:</strong> Market Closed</li>
              <li><strong>Status 2:</strong> Market Open</li>
            </ul>
          </div>
          
          <div className="space-y-2">
            <h4 className="font-semibold">V8 Report Schema:</h4>
            <p className="text-sm text-muted-foreground">
              Market status monitoring requires V8 report schema feeds. The bot will automatically
              detect V8 feeds and enable market status monitoring for them.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold">Exclusive Mode:</h4>
            <p className="text-sm text-muted-foreground">
              When market status monitoring is enabled, price delta monitoring is automatically
              disabled to avoid conflicts and ensure clear monitoring behavior.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
} 