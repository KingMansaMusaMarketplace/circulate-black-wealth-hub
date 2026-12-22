import { Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

/** Shown when the approved sample material could not be fetched; the private screens stay closed. */
export default function FixturesUnavailable() {
  return (
    <div className="theme-clinical clinical-dashboard-readable dark flex min-h-screen items-center justify-center p-6 text-foreground">
      <Card className="w-full max-w-md"><CardContent className="space-y-4 p-6 text-center">
        <Lock className="mx-auto h-8 w-8 text-mansagold" />
        <h1 className="text-xl font-semibold">1325 Clinical EMR / EHR</h1>
        <p className="text-sm text-muted-foreground">The approved sample material could not be loaded. Your viewing remains protected.</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </CardContent></Card>
    </div>
  );
}
