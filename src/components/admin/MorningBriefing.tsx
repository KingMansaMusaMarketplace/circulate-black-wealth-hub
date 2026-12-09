import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { RefreshCw, ArrowRight, CheckCircle2, AlertTriangle } from 'lucide-react';

interface Item { key: string; title: string; detail: string; href: string }
interface Briefing {
  generatedAt: string;
  dateLabel: string;
  happened: { label: string; value: number }[];
  attention: Item[];
  topThree: Item[];
  prepared: Item[];
  unknown: string[];
  review?: { status: 'checked' | 'needs_eyes'; issues: { message: string; fixed: boolean }[]; rulesRun: number };
  calendar?: { count: number; firstStart: string | null };
  phoneAlert?: 'sent' | 'failed' | 'not_connected';
}

const ALERT_STATUS: Record<string, string> = {
  sent: 'Phone alert sent',
  failed: 'Phone alert did not go out',
  not_connected: 'Phone alert not connected',
};

const calendarText = (c: { count: number; firstStart: string | null }) => {
  if (c.count === 0) return 'On your calendar today: no meetings.';
  const n = `${c.count} ${c.count === 1 ? 'meeting' : 'meetings'}`;
  return c.firstStart ? `On your calendar today: ${n}; the first starts at ${c.firstStart} Chicago time.` : `On your calendar today: ${n}.`;
};

const EMAIL_STATUS: Record<string, string> = {
  sent: 'Emailed',
  failed: 'Email did not go out',
  not_sent: 'Not emailed',
  skipped: 'Not emailed',
};

const ItemCard: React.FC<{ item: Item; index?: number }> = ({ item, index }) => (
  <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <p className="font-semibold text-foreground">{index ? `${index}. ` : ''}{item.title}</p>
      <p className="text-sm text-muted-foreground">{item.detail}</p>
    </div>
    <Button asChild size="sm" className="shrink-0">
      <Link to={item.href}>Open <ArrowRight className="ml-1 h-4 w-4" /></Link>
    </Button>
  </div>
);

const MorningBriefing: React.FC = () => {
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = React.useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['morning-briefing'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('daily_ops_digests')
        .select('digest_date, briefing, email_status, email_sent_to')
        .not('briefing', 'is', null)
        .order('digest_date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as { digest_date: string; briefing: Briefing; email_status: string; email_sent_to: string } | null;
    },
  });

  const refresh = async () => {
    setRefreshing(true);
    try {
      // send:false — recount for this page only; never emails.
      const { error } = await supabase.functions.invoke('daily-ops-digest', { body: { send: false } });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['morning-briefing'] });
      toast.success('Briefing updated. No email was sent.');
    } catch (_e) {
      toast.error('Could not update the briefing. Please try again.');
    } finally {
      setRefreshing(false);
    }
  };

  const [alerting, setAlerting] = React.useState(false);
  const sendAlert = async () => {
    setAlerting(true);
    try {
      // alertOnly — sends the short Slack alert; never emails.
      const { data: res, error } = await supabase.functions.invoke('daily-ops-digest', { body: { alertOnly: true } });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['morning-briefing'] });
      if (res?.phoneAlert === 'sent') toast.success('Sent to your Slack. No email was sent.');
      else if (res?.phoneAlert === 'not_connected') toast.error('Slack is not connected, so no alert was sent.');
      else toast.error('Slack did not accept the alert. Nothing was sent.');
    } catch (_e) {
      toast.error('The alert could not be sent. Please try again.');
    } finally {
      setAlerting(false);
    }
  };

  const b = data?.briefing;
  const rest = b ? b.attention.slice(3) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Kayla's Morning Briefing</h1>
          <p className="text-sm text-muted-foreground">
            {b ? b.dateLabel : 'Prepared every morning at 6:00 AM Chicago time.'}
            {b && ` · Updated ${new Date(b.generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {b?.review && (
            <Badge variant={b.review.status === 'checked' ? 'outline' : 'destructive'}>
              {b.review.status === 'checked' ? `Checked · ${b.review.rulesRun} rules` : 'Needs your eyes'}
            </Badge>
          )}
          {data && <Badge variant="outline">{EMAIL_STATUS[data.email_status] ?? 'Not emailed'}</Badge>}
          {b?.phoneAlert && <Badge variant={b.phoneAlert === 'sent' ? 'outline' : 'destructive'}>{ALERT_STATUS[b.phoneAlert]}</Badge>}
          <Button variant="outline" size="sm" onClick={sendAlert} disabled={alerting || !b}>
            {alerting ? 'Sending…' : 'Send to my phone'}
          </Button>
          <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
            <RefreshCw className={`mr-2 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Updating…' : 'Update now'}
          </Button>
        </div>
      </div>

      {isLoading && <p className="text-muted-foreground">Loading the briefing…</p>}
      {error && <p className="text-destructive">The briefing could not be loaded.</p>}
      {!isLoading && !error && !b && (
        <Card><CardContent className="py-8 text-center text-muted-foreground">
          No briefing has been prepared yet. Choose “Update now” to prepare one.
        </CardContent></Card>
      )}

      {b && (
        <>
          {b.calendar && (
            <p className="rounded-md border border-border bg-card p-3 text-sm text-foreground">{calendarText(b.calendar)}</p>
          )}
          {b.review && b.review.issues.some((i) => !i.fixed) && (
            <Card><CardContent className="py-4 text-sm text-foreground">
              <p className="mb-1 font-semibold">The quality check flagged this briefing</p>
              <ul className="list-disc pl-5">{b.review.issues.filter((i) => !i.fixed).map((i, idx) => <li key={idx}>{i.message}</li>)}</ul>
            </CardContent></Card>
          )}
          <Card>
            <CardHeader><CardTitle className="text-lg">What needs you today</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {b.attention.length === 0 && (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-primary" /> Nothing is waiting on you right now.
                </p>
              )}
              {b.topThree.map((item, i) => <ItemCard key={item.key} item={item} index={i + 1} />)}
              {rest.length > 0 && (
                <div className="pt-2">
                  <p className="mb-2 text-sm font-medium text-foreground">Also waiting</p>
                  <ul className="space-y-1 text-sm">
                    {rest.map((item) => (
                      <li key={item.key}>
                        <Link to={item.href} className="text-primary underline-offset-4 hover:underline">{item.title}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">What the team prepared</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {b.prepared.length === 0 && <p className="text-muted-foreground">No drafts are waiting for your approval.</p>}
              {b.prepared.map((item) => <ItemCard key={item.key} item={item} />)}
              <p className="text-xs text-muted-foreground">
                Nothing is sent, approved, charged or deleted on your behalf. Every item waits for you.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">What happened in the last 24 hours</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {b.happened.map((h) => (
                  <div key={h.label} className="flex items-center justify-between border-b border-border py-2">
                    <dt className="text-sm text-muted-foreground">{h.label}</dt>
                    <dd className="text-base font-semibold text-foreground">{h.value.toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
              {b.unknown.length > 0 && (
                <p className="mt-4 flex items-start gap-2 rounded-md border border-border bg-muted p-3 text-sm text-foreground">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span><strong>Could not check:</strong> {b.unknown.join('; ')}. These are unknown, not zero.</span>
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

export default MorningBriefing;
