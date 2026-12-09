import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Copy, Mail, Check, X, RefreshCw, Sparkles, ShieldCheck, AlertTriangle } from 'lucide-react';
import { HubspotConnection, HubspotContactCheck } from './HubspotTracker';

interface ReviewIssue { rule: string; message: string; fixed: boolean }
interface Draft {
  id: string;
  source_type: 'business_signup' | 'contact_enquiry' | 'founding_clinic';
  client_name: string | null;
  client_email: string | null;
  client_message: string | null;
  subject: string | null;
  draft_body: string | null;
  checklist: string[];
  team: string[];
  review: { status: 'checked' | 'needs_eyes'; issues: ReviewIssue[] } | null;
  status: 'preparing' | 'ready' | 'needs_eyes' | 'not_prepared' | 'approved' | 'dismissed';
  note: string | null;
  created_at: string;
  decided_at: string | null;
}

const SOURCE_LABEL: Record<Draft['source_type'], string> = {
  contact_enquiry: 'Website enquiry',
  founding_clinic: 'Founding Clinic sign-up',
  business_signup: 'New business sign-up',
};

type Action =
  | { action: 'prepare_waiting' }
  | { action: 'redo'; draftId: string; reason?: string }
  | { action: 'decide'; draftId: string; decision: 'approved' | 'dismissed'; reason?: string };

const ClientDrafts: React.FC = () => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  // Asking why a draft was not used: the team learns from the answer.
  const [asking, setAsking] = React.useState<{ id: string; kind: 'redo' | 'dismissed' } | null>(null);
  const [reason, setReason] = React.useState('');
  const startAsking = (id: string, kind: 'redo' | 'dismissed') => { setAsking({ id, kind }); setReason(''); };

  const { data: drafts, isLoading, error } = useQuery({
    queryKey: ['kayla-client-drafts'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('kayla_client_drafts')
        .select('id, source_type, client_name, client_email, client_message, subject, draft_body, checklist, team, review, status, note, created_at, decided_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Draft[];
    },
  });

  const run = async (key: string, body: Action, done: (r: any) => string) => {
    setBusy(key);
    try {
      const { data, error } = await supabase.functions.invoke('kayla-client-intake', { body });
      if (error) throw error;
      toast.success(done(data));
      await queryClient.invalidateQueries({ queryKey: ['kayla-client-drafts'] });
    } catch (_e) {
      toast.error('That did not go through. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const copy = async (d: Draft) => {
    try {
      await navigator.clipboard.writeText(`Subject: ${d.subject ?? ''}\n\n${d.draft_body ?? ''}`);
      toast.success('Draft copied.');
    } catch {
      toast.error('Could not copy. Select the text and copy it by hand.');
    }
  };

  const mailto = (d: Draft) =>
    `mailto:${encodeURIComponent(d.client_email ?? '')}?subject=${encodeURIComponent(d.subject ?? '')}&body=${encodeURIComponent(d.draft_body ?? '')}`;

  const open = (drafts ?? []).filter((d) => ['ready', 'needs_eyes', 'not_prepared', 'preparing'].includes(d.status));
  const decided = (drafts ?? []).filter((d) => ['approved', 'dismissed'].includes(d.status)).slice(0, 15);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Client Drafts</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            When someone signs up or writes in, Kayla's team prepares a reply and your next steps.
            Nothing is sent to a client from here — you send each one yourself.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy === 'waiting'}
          onClick={() => run('waiting', { action: 'prepare_waiting' }, (r) =>
            r?.prepared ? `${r.prepared} draft${r.prepared === 1 ? '' : 's'} prepared${r.remaining ? `, ${r.remaining} still waiting — choose it again` : ''}.` : 'Nothing was waiting.')}
        >
          <Sparkles className={`mr-2 h-4 w-4 ${busy === 'waiting' ? 'animate-pulse' : ''}`} />
          {busy === 'waiting' ? 'Preparing…' : 'Prepare drafts for waiting enquiries'}
        </Button>
      </div>

      <HubspotConnection />

      {isLoading && <p className="text-muted-foreground">Loading drafts…</p>}
      {error && <p className="text-destructive">The drafts could not be loaded.</p>}
      {!isLoading && !error && open.length === 0 && (
        <Card><CardContent className="py-8 text-center text-muted-foreground">No drafts are waiting for you.</CardContent></Card>
      )}

      {open.map((d) => (
        <Card key={d.id}>
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{SOURCE_LABEL[d.source_type]}</Badge>
              {d.review?.status === 'checked' && (
                <Badge variant="outline" className="gap-1"><ShieldCheck className="h-3 w-3" /> Checked</Badge>
              )}
              {(d.status === 'needs_eyes' || d.review?.status === 'needs_eyes') && (
                <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> Needs your eyes</Badge>
              )}
              <span className="text-xs text-muted-foreground">{new Date(d.created_at).toLocaleString()}</span>
            </div>
            <CardTitle className="text-lg">
              {d.client_name || 'Name not given'}
              {d.client_email && <span className="ml-2 text-sm font-normal text-muted-foreground">{d.client_email}</span>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {d.client_email && <HubspotContactCheck draftId={d.id} />}
            {d.client_message && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What they sent</p>
                <p className="whitespace-pre-wrap rounded-md border border-border bg-muted p-3 text-sm text-foreground">{d.client_message}</p>
              </div>
            )}
            {d.note && <p className="text-sm text-muted-foreground">{d.note}</p>}
            {d.draft_body && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Prepared reply</p>
                <div className="rounded-md border border-border bg-card p-3">
                  <p className="mb-2 text-sm font-semibold text-foreground">Subject: {d.subject}</p>
                  <p className="whitespace-pre-wrap text-sm text-foreground">{d.draft_body}</p>
                </div>
              </div>
            )}
            {d.review && d.review.issues.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quality check</p>
                <ul className="space-y-1 text-sm">
                  {d.review.issues.map((i, idx) => (
                    <li key={idx} className="text-foreground">
                      <span className="font-medium">{i.fixed ? 'Corrected: ' : 'Please look at: '}</span>{i.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {d.checklist?.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your next steps</p>
                <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
                  {d.checklist.map((c, idx) => <li key={idx}>{c}</li>)}
                </ol>
              </div>
            )}
            {d.team?.length > 0 && (
              <p className="text-xs text-muted-foreground">Team on this: {d.team.join(' → ')}</p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {d.draft_body && (
                <>
                  <Button size="sm" variant="outline" onClick={() => copy(d)}><Copy className="mr-2 h-4 w-4" />Copy draft</Button>
                  {d.client_email && (
                    <Button size="sm" variant="outline" asChild>
                      <a href={mailto(d)}><Mail className="mr-2 h-4 w-4" />Open in my email</a>
                    </Button>
                  )}
                </>
              )}
              <Button size="sm" disabled={busy === d.id}
                onClick={() => run(d.id, { action: 'decide', draftId: d.id, decision: 'approved' }, () => 'Marked as sent.')}>
                <Check className="mr-2 h-4 w-4" />I've sent it
              </Button>
              <Button size="sm" variant="ghost" disabled={busy === d.id}
                onClick={() => (d.draft_body ? startAsking(d.id, 'redo') : run(d.id, { action: 'redo', draftId: d.id }, () => 'Draft prepared again.'))}>
                <RefreshCw className="mr-2 h-4 w-4" />Prepare again
              </Button>
              <Button size="sm" variant="ghost" disabled={busy === d.id}
                onClick={() => (d.draft_body ? startAsking(d.id, 'dismissed') : run(d.id, { action: 'decide', draftId: d.id, decision: 'dismissed' }, () => 'Draft dismissed.'))}>
                <X className="mr-2 h-4 w-4" />Dismiss
              </Button>
            </div>
            {asking?.id === d.id && (
              <div className="space-y-2 rounded-md border border-border bg-muted p-3">
                <label htmlFor={`reason-${d.id}`} className="block text-sm font-medium text-foreground">
                  What was wrong with this draft? <span className="font-normal text-muted-foreground">(optional — the team learns from your answer)</span>
                </label>
                <Textarea
                  id={`reason-${d.id}`}
                  value={reason}
                  maxLength={300}
                  rows={2}
                  placeholder="For example: too long, wrong tone, missed their question"
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" disabled={busy === d.id}
                    onClick={async () => {
                      const why = reason.trim() || undefined;
                      const kind = asking.kind;
                      setAsking(null);
                      await run(d.id,
                        kind === 'redo'
                          ? { action: 'redo', draftId: d.id, reason: why }
                          : { action: 'decide', draftId: d.id, decision: 'dismissed', reason: why },
                        () => (kind === 'redo' ? 'Draft prepared again.' : 'Draft dismissed.'));
                    }}>
                    {asking.kind === 'redo' ? 'Prepare again' : 'Dismiss draft'}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>Cancel</Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {decided.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-lg">Recently handled</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-sm">
              {decided.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-foreground">{d.client_name || 'Name not given'} · {SOURCE_LABEL[d.source_type]}</span>
                  <span className="text-muted-foreground">
                    {d.status === 'approved' ? 'Sent' : 'Dismissed'}{d.decided_at ? ` · ${new Date(d.decided_at).toLocaleDateString()}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default ClientDrafts;
