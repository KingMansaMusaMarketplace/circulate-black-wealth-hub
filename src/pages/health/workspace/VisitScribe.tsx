import { useEffect, useRef, useState } from 'react';
import { Ear, Loader2, Square, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { clinicalRequestHeaders } from '../clinical-request';
import { DICTATION_MIN_SECONDS, DICTATION_SAMPLE_RATE, dictationErrorMessage, downsample, encodeWav, isNoSpeechResponse, wavSeconds } from '@/lib/clinical/dictation';
import { NOTE_SECTIONS, type NoteSectionKey } from '@/lib/clinical/pilot-visit-notes';
import {
  SCRIBE_CONSENT, SCRIBE_MAX_SECONDS, SCRIBE_PIECE_SECONDS, SCRIBE_REMINDER, chosenLines, draftLineCount, joinPieces, lineId, scribeErrorMessage, transcriptProblem,
  type ScribeDraft,
} from '@/lib/clinical/scribe';

type Recorder = { stream: MediaStream; context: AudioContext; source: MediaStreamAudioSourceNode; node: ScriptProcessorNode; chunks: Float32Array[]; rate: number };
type Props = {
  clinicId: string; patientId: string; disabled?: boolean;
  onBusyChange?: (busy: boolean) => void; onError: (message: string) => void;
  onApply: (reason: string, lines: Record<NoteSectionKey, string[]>) => void;
};
type Review = { draft: ScribeDraft; dropped: number; transcript: string; missedPieces: number };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;

/** Rehearsal visit scribe for one draft note. Made-up test patients only; nothing is kept until the clinician adds lines. */
export default function VisitScribe({ clinicId, patientId, disabled, onBusyChange, onError, onApply }: Props) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'finishing'>('idle');
  const [agreed, setAgreed] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [review, setReview] = useState<Review | null>(null);
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const rec = useRef<Recorder | null>(null);
  const timer = useRef<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const pieces = useRef<string[]>([]);
  const missed = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const alive = useRef(true);
  const latest = useRef({ onBusyChange, onError });
  latest.current = { onBusyChange, onError };

  const release = () => {
    if (timer.current !== null) { window.clearInterval(timer.current); timer.current = null; }
    const r = rec.current; rec.current = null;
    if (!r) return null;
    r.node.onaudioprocess = null;
    try { r.source.disconnect(); r.node.disconnect(); } catch { /* already disconnected */ }
    r.stream.getTracks().forEach((t) => t.stop());
    void r.context.close().catch(() => undefined);
    return r;
  };
  const setBusy = (next: typeof state) => { if (!alive.current) return; setState(next); latest.current.onBusyChange?.(next !== 'idle'); };
  const discard = () => { release(); abort.current?.abort(); abort.current = null; pieces.current = []; missed.current = 0; queue.current = Promise.resolve(); };

  useEffect(() => {
    alive.current = true;
    // Leaving the tab, closing the note or signing out throws the whole recording away.
    const hidden = () => { if (document.hidden && rec.current) { discard(); setBusy('idle'); latest.current.onError('Recording stopped because you left the page. Nothing was kept.'); } };
    document.addEventListener('visibilitychange', hidden);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', hidden); discard(); latest.current.onBusyChange?.(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const authHeaders = async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error(scribeErrorMessage(401));
    return { Authorization: `Bearer ${data.session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, 'x-csrf-token': 'clinical-pilot-scribe', ...clinicalRequestHeaders() };
  };

  /** Sends one piece of the conversation for transcription; pieces stay in order. */
  const sendPiece = (chunks: Float32Array[], rate: number, signal: AbortSignal) => {
    const samples = downsample(chunks, rate, DICTATION_SAMPLE_RATE);
    if (wavSeconds(samples.length) < DICTATION_MIN_SECONDS) return;
    const index = pieces.current.length;
    pieces.current.push('');
    queue.current = queue.current.then(async () => {
      if (signal.aborted) return;
      try {
        const body = new FormData();
        body.append('clinic_id', clinicId);
        body.append('patient_id', patientId);
        body.append('purpose', 'visit');
        body.append('file', new Blob([encodeWav(samples)], { type: 'audio/wav' }), 'visit.wav');
        const res = await fetch(`${FN}/health-pilot-dictation`, { method: 'POST', body, signal, headers: await authHeaders() });
        const payload = await res.json().catch(() => ({}));
        if (isNoSpeechResponse(res.status, payload)) return; // nobody spoke during this piece
        if (!res.ok || typeof payload.text !== 'string') throw new Error(dictationErrorMessage(res.status, typeof payload.error === 'string' ? payload.error : undefined));
        pieces.current[index] = payload.text;
      } catch (e) {
        if (signal.aborted) return;
        missed.current += 1;
        if (missed.current === 1) latest.current.onError(e instanceof Error && e.message ? e.message : dictationErrorMessage(0));
      }
    });
  };

  const finish = async () => {
    const r = release();
    const controller = abort.current;
    if (!r || !controller) return;
    setBusy('finishing');
    sendPiece(r.chunks.splice(0), r.rate, controller.signal);
    await queue.current;
    if (controller.signal.aborted || !alive.current) return;
    const transcript = joinPieces(pieces.current);
    const missedPieces = missed.current;
    pieces.current = []; missed.current = 0;
    try {
      const problem = transcriptProblem(transcript);
      if (problem) throw new Error(missedPieces ? 'The recording could not be turned into words. Nothing was kept. Please try again.' : problem);
      const res = await fetch(`${FN}/health-pilot-scribe`, {
        method: 'POST', signal: controller.signal, headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
        body: JSON.stringify({ clinic_id: clinicId, patient_id: patientId, transcript }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload.draft) throw new Error(scribeErrorMessage(res.status, typeof payload.error === 'string' ? payload.error : undefined));
      if (!alive.current) return;
      setUnticked(new Set());
      setReview({ draft: payload.draft as ScribeDraft, dropped: Number(payload.dropped) || 0, transcript, missedPieces });
    } catch (e) {
      if (controller.signal.aborted || !alive.current) return;
      latest.current.onError(e instanceof Error && e.message ? e.message : scribeErrorMessage(0));
    } finally { if (abort.current === controller) abort.current = null; setBusy('idle'); }
  };

  const start = async () => {
    if (state !== 'idle' || !agreed) return;
    if (!navigator.mediaDevices?.getUserMedia) { onError('This browser cannot use the microphone. Try Chrome or Safari.'); return; }
    setBusy('starting'); setReview(null);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      if (!alive.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      const context = new AudioContext();
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const node = context.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];
      node.onaudioprocess = (ev) => chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
      source.connect(node); node.connect(context.destination);
      rec.current = { stream, context, source, node, chunks, rate: context.sampleRate };
      const controller = new AbortController(); abort.current = controller;
      pieces.current = []; missed.current = 0; queue.current = Promise.resolve();
      const began = Date.now();
      let sent = 0;
      setSeconds(0); setBusy('recording');
      timer.current = window.setInterval(() => {
        const s = (Date.now() - began) / 1000;
        setSeconds(s);
        if (s >= SCRIBE_MAX_SECONDS) { void finish(); return; }
        // Hand over each finished piece while the visit carries on.
        if (rec.current && Math.floor(s / SCRIBE_PIECE_SECONDS) > sent) { sent += 1; sendPiece(rec.current.chunks.splice(0), rec.current.rate, controller.signal); }
      }, 250);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      discard(); setBusy('idle');
      const denied = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
      onError(denied ? 'Microphone access is blocked. Allow the microphone in your browser settings, then try again.' : 'The microphone could not start. Check that one is connected and try again.');
    }
  };

  const toggle = (id: string) => setUnticked((cur) => { const next = new Set(cur); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const apply = () => {
    if (!review) return;
    onApply(review.draft.visit_reason, chosenLines(review.draft, unticked));
    setReview(null);
  };

  return (
    <section aria-label="Rehearsal visit scribe" className="space-y-3 rounded-md border border-mansagold/40 bg-mansagold/5 p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Ear className="h-4 w-4 text-mansagold" />Listen to a rehearsal visit</h3>
          <p className="text-xs text-muted-foreground">{SCRIBE_REMINDER} Kayla listens, then drafts note lines for you to check. The recording and the words are not kept.</p>
        </div>
        {state === 'recording' ? (
          <Button type="button" size="sm" variant="destructive" onClick={() => void finish()}><Square className="mr-1 h-3 w-3" />Stop & draft · {clock(seconds)} / {clock(SCRIBE_MAX_SECONDS)}</Button>
        ) : (
          <Button type="button" size="sm" variant="outline" disabled={disabled || !agreed || state !== 'idle'} onClick={() => void start()}>
            {state === 'idle' ? <Ear className="mr-1 h-3 w-3" /> : <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
            {state === 'finishing' ? 'Kayla is drafting…' : state === 'starting' ? 'Starting microphone…' : 'Listen to visit'}
          </Button>
        )}
      </div>
      {state === 'idle' && !review && (
        <div className="flex items-start gap-2">
          <Checkbox id="scribe-consent" checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} disabled={disabled} className="mt-0.5" />
          <Label htmlFor="scribe-consent" className="text-xs font-normal leading-snug">{SCRIBE_CONSENT}</Label>
        </div>
      )}
      {state === 'recording' && <p role="status" className="text-xs text-foreground">Listening… Speak normally. Press “Stop & draft” when the visit ends. Leaving this page throws the recording away.</p>}
      {state === 'finishing' && <p role="status" className="text-xs text-muted-foreground">Turning the visit into words and drafting. This can take up to a minute.</p>}

      {review && (
        <div className="space-y-3 rounded-md border border-border bg-background p-3">
          <p className="text-sm font-medium">Kayla’s draft — check every line against what was said</p>
          {draftLineCount(review.draft) === 0 && <p className="text-sm text-muted-foreground">Kayla could not find anything in this recording that belongs in a note.</p>}
          {NOTE_SECTIONS.map((s) => review.draft[s.key]?.length ? (
            <div key={s.key} className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{s.label}</p>
              {review.draft[s.key].map((l, i) => {
                const id = lineId(s.key, i);
                return (
                  <div key={id} className="flex items-start gap-2">
                    <Checkbox id={`scribe-${id}`} checked={!unticked.has(id)} onCheckedChange={() => toggle(id)} className="mt-0.5" />
                    <Label htmlFor={`scribe-${id}`} className="min-w-0 space-y-0.5 text-sm font-normal leading-snug">
                      <span className="block">{l.text}</span>
                      <span className="block text-xs text-muted-foreground">Heard: “{l.quote}”</span>
                    </Label>
                  </div>
                );
              })}
            </div>
          ) : null)}
          {review.draft.open_questions.length > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Kayla could not tell — these are not added to the note</p>
              <ul className="list-disc space-y-0.5 pl-5 text-sm">{review.draft.open_questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </div>
          )}
          {review.dropped > 0 && <p className="text-xs text-muted-foreground">{review.dropped} line{review.dropped === 1 ? ' was' : 's were'} left out because Kayla could not point to the exact words.</p>}
          {review.missedPieces > 0 && <p role="alert" className="text-xs text-destructive">Part of the recording could not be turned into words, so some of the visit is missing from this draft.</p>}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Show the words Kayla heard</summary>
            <p className="mt-1 whitespace-pre-wrap">{review.transcript}</p>
          </details>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={apply} disabled={draftLineCount(review.draft) === unticked.size} className="bg-mansagold text-mansablue hover:bg-mansagold-dark">Add ticked lines to the note</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setReview(null)}><Trash2 className="mr-1 h-3 w-3" />Throw away</Button>
          </div>
        </div>
      )}
    </section>
  );
}
