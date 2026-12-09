import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { AlertTriangle, Check, CircleDashed, Copy, ListChecks, Loader2, MinusCircle, Play, RotateCcw, ShieldCheck, X } from 'lucide-react';

interface Step { title: string; kind: 'lookup' | 'write'; status: 'waiting' | 'done' | 'skipped' }
interface ReviewIssue { rule: string; message: string; fixed: boolean }
interface Project {
  id: string;
  goal: string;
  for_client: boolean;
  title: string | null;
  status: 'planning' | 'running' | 'ready' | 'needs_eyes' | 'approved' | 'dismissed' | 'failed';
  steps: Step[];
  current_step: number;
  step_started_at: string | null;
  deliverable: string | null;
  sources: string[];
  review: { status: 'checked' | 'needs_eyes'; issues: ReviewIssue[] } | null;
  note: string | null;
  created_at: string;
  updated_at: string;
  decided_at: string | null;
}

const WORKING = ['planning', 'running'];
const STALL_MS = 4 * 60 * 1000;

type Action =
  | { action: 'create'; goal: string; forClient: boolean }
  | { action: 'run'; projectId: string }
  | { action: 'retry'; projectId: string }
  | { action: 'decide'; projectId: string; decision: 'approved' | 'dismissed'; reason?: string };

const TeamProjects: React.FC = () => {
  const queryClient = useQueryClient();
  const [goal, setGoal] = React.useState('');
  const [forClient, setForClient] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);
  const [reason, setReason] = React.useState('');

  const { data: projects, isLoading, error } = useQuery({
    queryKey: ['kayla-projects'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('kayla_projects')
        .select('id, goal, for_client, title, status, steps, current_step, step_started_at, deliverable, sources, review, note, created_at, updated_at, decided_at')
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;
      return (data ?? []) as Project[];
    },
    // Watch progress only while something is being worked on.
    refetchInterval: (query) => ((query.state.data as Project[] | undefined)?.some((p) => WORKING.includes(p.status)) ? 5000 : false),
  });

  const call = async (key: string, body: Action, done: string): Promise<boolean> => {
    setBusy(key);
    try {
      const { data, error } = await supabase.functions.invoke('kayla-projects', { body });
      if (error) {
        // The function explains limits (such as the daily cap) in its reply.
        let message = 'That did not go through. Please try again.';
        try { const detail = await (error as any).context?.json?.(); if (typeof detail?.error === 'string') message = detail.error; } catch { /* keep default */ }
        toast.error(message);
        return false;
      }
      if (data?.error) { toast.error(typeof data.error === 'string' ? data.error : 'Please check what you typed.'); return false; }
      toast.success(done);
      await queryClient.invalidateQueries({ queryKey: ['kayla-projects'] });
      return true;
    } catch {
      toast.error('That did not go through. Please try again.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  const start = async () => {
    const text = goal.trim();
    if (text.length < 20) { toast.error('Please describe the job in a sentence or two.'); return; }
    if (await call('create', { action: 'create', goal: text, forClient }, 'The team has started. You can leave this page; the work continues.')) {
      setGoal(''); setForClient(false);
    }
  };

  const copy = async (p: Project) => {
    const sources = p.sources?.length ? `\n\nSources\n${p.sources.join('\n')}` : '';
    try { await navigator.clipboard.writeText(`${p.deliverable ?? ''}${sources}`); toast.success('Copied.'); }
    catch { toast.error('Could not copy. Select the text and copy it by hand.'); }
  };

  const stepIcon = (p: Project, s: Step, i: number) => {
    if (s.status === 'done') return <Check className="h-4 w-4 text-primary" aria-label="Done" />;
    if (s.status === 'skipped') return <MinusCircle className="h-4 w-4 text-destructive" aria-label="Could not be completed" />;
    if (p.status === 'running' && i === p.current_step) return <Loader2 className="h-4 w-4 animate-spin text-foreground" aria-label="Working" />;
    return <CircleDashed className="h-4 w-4 text-muted-foreground" aria-label="Waiting" />;
  };

  const open = (projects ?? []).filter((p) => !['approved', 'dismissed'].includes(p.status));
  const decided = (projects ?? []).filter((p) => ['approved', 'dismissed'].includes(p.status)).slice(0, 15);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground"><ListChecks className="h-6 w-6" /> Team Projects</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Hand Kayla's team one larger job. It plans the steps, does them, checks the result against your rules and leaves it
          here for you. Nothing is sent, published or charged by the team — you decide what happens with the result.
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-lg">Start a project</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="project-goal">What do you need?</Label>
            <Textarea id="project-goal" value={goal} rows={4} maxLength={1500}
              placeholder="For example: Prepare a one-page summary of what 1325.AI offers a school district, with three questions to ask at the first meeting."
              onChange={(e) => setGoal(e.target.value)} />
            <p className="text-xs text-muted-foreground">Do not include patient information or passwords. Up to 5 projects a day.</p>
          </div>
          <div className="flex items-start gap-2">
            <Checkbox id="project-client" checked={forClient} onCheckedChange={(v) => setForClient(v === true)} />
            <Label htmlFor="project-client" className="text-sm font-normal leading-snug">
              The result will go to someone outside the company (stricter rules: no prices or promises unless the Company Library states them)
            </Label>
          </div>
          <Button disabled={busy === 'create'} onClick={start}>
            <Play className="mr-2 h-4 w-4" />{busy === 'create' ? 'Starting…' : 'Start the project'}
          </Button>
        </CardContent>
      </Card>

      {isLoading && <p className="text-muted-foreground">Loading projects…</p>}
      {error && <p className="text-destructive">The projects could not be loaded.</p>}

      {open.map((p) => {
        const working = WORKING.includes(p.status);
        const stalled = working && Date.now() - new Date(p.updated_at).getTime() > STALL_MS;
        return (
          <Card key={p.id}>
            <CardHeader className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {working && <Badge variant="secondary" className="gap-1"><Loader2 className="h-3 w-3 animate-spin" /> {p.status === 'planning' ? 'Planning' : 'Working'}</Badge>}
                {p.status === 'ready' && <Badge variant="outline" className="gap-1"><ShieldCheck className="h-3 w-3" /> Checked</Badge>}
                {p.status === 'needs_eyes' && <Badge variant="destructive" className="gap-1"><AlertTriangle className="h-3 w-3" /> Needs your eyes</Badge>}
                {p.status === 'failed' && <Badge variant="destructive">Stopped</Badge>}
                {p.for_client && <Badge variant="outline">For someone outside the company</Badge>}
                <span className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleString()}</span>
              </div>
              <CardTitle className="text-lg">{p.title || 'New project'}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What you asked for</p>
                <p className="whitespace-pre-wrap rounded-md border border-border bg-muted p-3 text-sm text-foreground">{p.goal}</p>
              </div>
              {p.steps?.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">The plan</p>
                  <ol className="space-y-1 text-sm text-foreground">
                    {p.steps.map((s, i) => (
                      <li key={i} className="flex items-center gap-2">
                        {stepIcon(p, s, i)}
                        <span>{i + 1}. {s.title}{s.kind === 'lookup' ? ' (web lookup)' : ''}</span>
                      </li>
                    ))}
                    <li className="flex items-center gap-2">
                      {p.deliverable ? <Check className="h-4 w-4 text-primary" aria-label="Done" />
                        : p.status === 'running' && p.current_step >= p.steps.length ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Working" />
                        : <CircleDashed className="h-4 w-4 text-muted-foreground" aria-label="Waiting" />}
                      <span>{p.steps.length + 1}. Put it together and check it against your rules</span>
                    </li>
                  </ol>
                </div>
              )}
              {p.note && <p className="text-sm text-muted-foreground">{p.note}</p>}
              {p.deliverable && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Finished work</p>
                  <p className="whitespace-pre-wrap rounded-md border border-border bg-card p-3 text-sm text-foreground">{p.deliverable}</p>
                </div>
              )}
              {p.sources?.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sources the team looked up</p>
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {p.sources.map((u) => <li key={u}><a href={u} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{u}</a></li>)}
                  </ul>
                </div>
              )}
              {p.review && p.review.issues.length > 0 && (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quality check</p>
                  <ul className="space-y-1 text-sm">
                    {p.review.issues.map((i, idx) => (
                      <li key={idx} className="text-foreground"><span className="font-medium">{i.fixed ? 'Corrected: ' : 'Please look at: '}</span>{i.message}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {p.deliverable && <Button size="sm" variant="outline" onClick={() => copy(p)}><Copy className="mr-2 h-4 w-4" />Copy</Button>}
                {['ready', 'needs_eyes'].includes(p.status) && (
                  <Button size="sm" disabled={busy === p.id}
                    onClick={() => call(p.id, { action: 'decide', projectId: p.id, decision: 'approved' }, 'Marked as used.')}>
                    <Check className="mr-2 h-4 w-4" />I've used it
                  </Button>
                )}
                {stalled && (
                  <Button size="sm" variant="outline" disabled={busy === p.id}
                    onClick={() => call(p.id, { action: 'run', projectId: p.id }, 'The team is continuing.')}>
                    <Play className="mr-2 h-4 w-4" />Continue
                  </Button>
                )}
                {p.status === 'failed' && (
                  <Button size="sm" variant="outline" disabled={busy === p.id}
                    onClick={() => call(p.id, { action: 'retry', projectId: p.id }, 'The team is trying again.')}>
                    <RotateCcw className="mr-2 h-4 w-4" />Try again
                  </Button>
                )}
                <Button size="sm" variant="ghost" disabled={busy === p.id}
                  onClick={() => { setAsking(p.id); setReason(''); }}>
                  <X className="mr-2 h-4 w-4" />Dismiss
                </Button>
              </div>
              {asking === p.id && (
                <div className="space-y-2 rounded-md border border-border bg-muted p-3">
                  <Label htmlFor={`project-reason-${p.id}`}>
                    What was wrong? <span className="font-normal text-muted-foreground">(optional — the team learns from your answer)</span>
                  </Label>
                  <Textarea id={`project-reason-${p.id}`} value={reason} maxLength={300} rows={2} onChange={(e) => setReason(e.target.value)} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busy === p.id}
                      onClick={async () => {
                        setAsking(null);
                        await call(p.id, { action: 'decide', projectId: p.id, decision: 'dismissed', reason: reason.trim() || undefined }, 'Project dismissed.');
                      }}>
                      Dismiss project
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>Cancel</Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {!isLoading && !error && open.length === 0 && (
        <Card><CardContent className="py-8 text-center text-muted-foreground">No projects are in progress or waiting for you.</CardContent></Card>
      )}

      {decided.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-lg">Recently handled</CardTitle></CardHeader>
          <CardContent>
            <ul className="divide-y divide-border text-sm">
              {decided.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-foreground">{p.title || 'Project'}</span>
                  <span className="text-muted-foreground">
                    {p.status === 'approved' ? 'Used' : 'Dismissed'}{p.decided_at ? ` · ${new Date(p.decided_at).toLocaleDateString()}` : ''}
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

export default TeamProjects;
