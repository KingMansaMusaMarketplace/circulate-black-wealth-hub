import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { AlertTriangle, FlaskConical, Loader2, RotateCcw } from 'lucide-react';

type Seat = 'quick' | 'deep';
interface Candidate { id: string; name: string; releasedOn: string | null; costRatio: number | null; namedReplacement: boolean }
interface Standing { known: boolean; name: string; retiring: boolean; retiresOn: string | null; replacedBy: string | null }
interface SeatInfo { label: string; model: string; previous: string | null; standing: Standing | null; candidates: Candidate[]; baselineReady: boolean | null }
interface Summary {
  compared: number; currentAverage: number | null; candidateAverage: number | null;
  currentPassed: number; candidatePassed: number; unanswered: number; reason: string;
  currentRetiring?: boolean; currentRetiresOn?: string | null; offer?: boolean;
}
interface Trial {
  id: string; seat: Seat; current_model: string; candidate_model: string; source: 'manual' | 'quarterly';
  status: 'queued' | 'baseline' | 'candidate' | 'finished' | 'failed';
  verdict: 'better' | 'same' | 'worse' | 'inconclusive' | null;
  summary: Summary | null; note: string | null; decision: 'switched' | 'declined' | 'undone' | null;
  decided_at: string | null; created_at: string;
}
interface Overview { catalogRead: boolean; seats: Record<Seat, SeatInfo>; trials: Trial[]; names: Record<string, string> }

type Action =
  | { action: 'start'; seat: Seat; candidate: string }
  | { action: 'decide'; trialId: string; decision: 'switch' | 'decline' }
  | { action: 'undo'; seat: Seat };

const SEAT_HELP: Record<Seat, string> = {
  quick: 'Greetings, directions around the site and short factual questions.',
  deep: 'Advice, comparisons and questions about a specific business.',
};
const WORKING = ['queued', 'baseline', 'candidate'];
const STATUS_TEXT: Record<Trial['status'], string> = {
  queued: 'Waiting its turn',
  baseline: 'Step 1 of 2: asking the model in use',
  candidate: 'Step 2 of 2: asking the newer model',
  finished: 'Finished',
  failed: 'Could not finish',
};
const VERDICT_TEXT: Record<NonNullable<Trial['verdict']>, string> = {
  better: 'Scored higher', same: 'Scored about the same', worse: 'Scored lower', inconclusive: 'Not enough to tell',
};
const DECISION_TEXT: Record<NonNullable<Trial['decision']>, string> = {
  switched: 'You switched to it', declined: 'You kept the model in use', undone: 'Switched, then undone',
};
const day = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '');
const costText = (ratio: number | null) => {
  if (ratio === null) return 'Cost not known';
  if (ratio > 1.15) return `About ${ratio}× the cost per answer`;
  if (ratio < 0.87) return `About ${Math.round(ratio * 100)}% of the cost per answer`;
  return 'About the same cost per answer';
};

const ModelCheck: React.FC = () => {
  const queryClient = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [baselineMessage, setBaselineMessage] = React.useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['kayla-model-check'],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('kayla-model-check', { body: { action: 'overview' } });
      if (error) throw error;
      return data as Overview;
    },
    // Watch only while a test is in progress.
    refetchInterval: (query) => ((query.state.data as Overview | undefined)?.trials.some((t) => WORKING.includes(t.status)) ? 20000 : false),
  });

  const call = async (key: string, body: Action, done: string) => {
    setBusy(key);
    setBaselineMessage(null);
    try {
      const { data, error } = await supabase.functions.invoke('kayla-model-check', { body });
      if (error) {
        let message = 'That did not go through. Nothing was changed.';
        try { const detail = await (error as any).context?.json?.(); if (typeof detail?.error === 'string') message = detail.error; } catch { /* keep default */ }
        toast.error(message);
        return;
      }
      if (data?.code === 'baseline_required') {
        setBaselineMessage(data.message);
        await queryClient.invalidateQueries({ queryKey: ['kayla-model-check'] });
        return;
      }
      if (data?.error) { toast.error(typeof data.error === 'string' ? data.error : 'That did not go through.'); return; }
      if (data?.ok !== true) { toast.error('The action could not be confirmed. Nothing was changed.'); return; }
      toast.success(done);
      await queryClient.invalidateQueries({ queryKey: ['kayla-model-check'] });
    } catch {
      toast.error('That did not go through. Nothing was changed.');
    } finally {
      setBusy(null);
    }
  };

  const name = (id: string) => data?.names?.[id] ?? id;
  const working = (data?.trials ?? []).some((t) => WORKING.includes(t.status));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground"><FlaskConical className="h-6 w-6" /> New-Model Check</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Four times a year the team tries the newest AI model on the same test questions Kayla already answers, and shows
          you both scores side by side. Nothing changes unless you choose to switch, and you can undo a switch.
        </p>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {error && <p className="text-sm text-destructive">This page could not be loaded. Please refresh.</p>}
      {baselineMessage && (
        <div role="status" className="rounded-md border border-border p-3 text-sm text-foreground">
          <p>{baselineMessage}</p>
          <Link className="underline" to="/admin/kayla-scoreboard">Open Kayla scoreboard</Link>
        </div>
      )}

      {data && (
        <>
          {!data.catalogRead && (
            <p className="flex items-start gap-2 rounded-md border border-border p-3 text-sm text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              The list of available AI models could not be read just now, so newer models and retirement dates are not shown. Please refresh in a minute.
            </p>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {(['quick', 'deep'] as Seat[]).map((seat) => {
              const s = data.seats[seat];
              return (
                <Card key={seat}>
                  <CardHeader>
                    <CardTitle className="text-lg">{s.label}</CardTitle>
                    <p className="text-sm text-muted-foreground">{SEAT_HELP[seat]}</p>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">In use now</p>
                      <p className="font-medium text-foreground">{s.standing?.name ?? name(s.model)}</p>
                      {s.standing?.retiring && (
                        <p className="mt-1 flex items-start gap-2 text-sm text-destructive">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>
                            Its maker is retiring this model{s.standing.retiresOn ? ` on ${day(s.standing.retiresOn)}` : ''}
                            {s.standing.replacedBy ? ` and names ${name(s.standing.replacedBy)} as the replacement` : ''}. Test the replacement and switch before then.
                          </span>
                        </p>
                      )}
                      {s.standing && !s.standing.known && (
                        <p className="mt-1 text-sm text-destructive">This model is no longer in the list of available models. Test and switch to a current one.</p>
                      )}
                      {s.previous && (
                        <Button variant="outline" size="sm" className="mt-2" disabled={busy === `undo-${seat}`}
                          onClick={() => call(`undo-${seat}`, { action: 'undo', seat }, 'Went back to the earlier model. It takes effect within five minutes.')}>
                          <RotateCcw className="mr-2 h-4 w-4" />Go back to {name(s.previous)}
                        </Button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {s.baselineReady !== true && (
                        <div className="rounded-md border border-border p-3 text-sm text-foreground">
                          <p>{s.baselineReady === false
                            ? 'Run the full test on the Kayla scoreboard with the model in use before comparing newer models.'
                            : 'Test readiness could not be checked. Refresh before starting a comparison.'}</p>
                          <Link className="underline" to="/admin/kayla-scoreboard">Open Kayla scoreboard</Link>
                        </div>
                      )}
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Newer models you can test</p>
                      {s.candidates.length === 0 && (
                        <p className="text-sm text-muted-foreground">{data.catalogRead ? 'Nothing newer to test right now.' : 'Not available right now.'}</p>
                      )}
                      {s.candidates.map((c) => (
                        <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3">
                          <div>
                            <p className="text-sm font-medium text-foreground">
                              {c.name} {c.namedReplacement && <Badge variant="secondary" className="ml-1">Named replacement</Badge>}
                            </p>
                            <p className="text-xs text-muted-foreground">{c.releasedOn ? `Released ${day(c.releasedOn)} · ` : ''}{costText(c.costRatio)}</p>
                          </div>
                          <Button size="sm" variant="outline" disabled={busy !== null || s.baselineReady !== true}
                            onClick={() => call(`start-${seat}-${c.id}`, { action: 'start', seat, candidate: c.id }, 'Test started. It takes about 10 to 20 minutes; you can leave this page.')}>
                            Test it
                          </Button>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                Tests {working && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="A test is running" />}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.trials.length === 0 && <p className="text-sm text-muted-foreground">No model has been tested yet.</p>}
              {data.trials.map((t) => {
                const s = t.summary;
                const waiting = t.status === 'finished' && !t.decision;
                return (
                  <div key={t.id} className="space-y-2 rounded-md border border-border p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-foreground">{name(t.candidate_model)}</p>
                      <Badge variant="outline">{data.seats[t.seat]?.label ?? t.seat}</Badge>
                      <Badge variant={t.verdict === 'better' ? 'default' : 'secondary'}>
                        {t.status === 'finished' && t.verdict ? VERDICT_TEXT[t.verdict] : STATUS_TEXT[t.status]}
                      </Badge>
                      {t.decision && <Badge variant="outline">{DECISION_TEXT[t.decision]}</Badge>}
                      <span className="text-xs text-muted-foreground">
                        {t.source === 'quarterly' ? 'Quarterly check' : 'Started by you'} · {day(t.created_at)}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">Compared with {name(t.current_model)}</p>

                    {t.status === 'failed' && <p className="text-sm text-destructive">{t.note ?? 'The test could not finish.'} You can start it again above.</p>}

                    {t.status === 'finished' && s && (
                      <>
                        {s.compared > 0 && (
                          <div className="grid max-w-md grid-cols-3 gap-2 text-sm">
                            <span />
                            <span className="text-muted-foreground">In use</span>
                            <span className="text-muted-foreground">Newer</span>
                            <span className="text-muted-foreground">Average score</span>
                            <span className="text-foreground">{s.currentAverage ?? '—'}</span>
                            <span className="text-foreground">{s.candidateAverage ?? '—'}</span>
                            <span className="text-muted-foreground">Passed (85+)</span>
                            <span className="text-foreground">{s.currentPassed} of {s.compared}</span>
                            <span className="text-foreground">{s.candidatePassed} of {s.compared}</span>
                          </div>
                        )}
                        <p className="text-sm text-foreground">{s.reason}</p>
                        {t.verdict === 'same' && s.offer && (
                          <p className="text-sm text-foreground">
                            A switch is offered even though the scores are equal, because the model in use is being retired
                            {s.currentRetiresOn ? ` on ${day(s.currentRetiresOn)}` : ''}.
                          </p>
                        )}
                        {waiting && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {s.offer && (
                              <Button size="sm" disabled={busy === `switch-${t.id}`}
                                onClick={() => call(`switch-${t.id}`, { action: 'decide', trialId: t.id, decision: 'switch' }, 'Switched. Kayla uses the newer model within five minutes.')}>
                                Switch to {name(t.candidate_model)}
                              </Button>
                            )}
                            <Button size="sm" variant="outline" disabled={busy === `decline-${t.id}`}
                              onClick={() => call(`decline-${t.id}`, { action: 'decide', trialId: t.id, decision: 'decline' }, 'Kept the model in use.')}>
                              {s.offer ? 'Keep the model in use' : 'Noted'}
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <p className="max-w-2xl text-xs text-muted-foreground">
            What this covers: Kayla's everyday and deeper answers in chat, the shopping assistant and the public demo. Each test asks up to 24
            questions once with each model, so small differences are treated as the same. Not covered: the premium brain used for money, legal
            and strategy questions, Kayla's voice, and the 1325 Clinical product guide — those keep their own models. After any switch, run
            the full test on the Kayla scoreboard once.
          </p>
        </>
      )}
    </div>
  );
};

export default ModelCheck;
