import { useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Phone, RotateCcw, Square, Volume2, VolumeX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useClinicalVoice } from '../ClinicalVoice';
import { advancePractice, EMPTY_PRACTICE, practiceSlots, type PracticeAction } from './front-desk-rehearsal';

export default function VoiceFrontDesk() {
  const slots = useMemo(() => practiceSlots(new Date()), []);
  const [state, setState] = useState(EMPTY_PRACTICE);
  const [sound, setSound] = useState(false);
  const [audioError, setAudioError] = useState('');
  const voice = useClinicalVoice();
  const selected = slots.find(slot => slot.id === state.slotId);
  const caller = 'I’d like to book an appointment with Dr. John Atwater next Tuesday morning.';
  const response = state.phase === 'idle' ? 'Start a sample call to explore the practice calendar.'
    : state.phase === 'choosing' ? 'Welcome to the practice front desk. Our illustrative calendar has Tuesday morning openings at 10:30 and 11:30. Select a time, or try Wednesday afternoon.'
    : state.phase === 'review' ? `Please review your sample appointment with Dr. John Atwater: ${selected?.label}. Confirm the practice appointment or choose a different time.`
    : `Practice appointment confirmed: ${selected?.label}. This is a rehearsal only. Nothing was booked and no text was sent.`;

  const stop = () => window.speechSynthesis?.cancel();
  useEffect(() => {
    const hide = () => { if (document.hidden) window.speechSynthesis?.cancel(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); window.speechSynthesis?.cancel(); };
  }, []);
  const speak = (text: string) => {
    stop(); voice?.stop(); setAudioError('');
    // Local device voices only: no arbitrary scheduling or patient words go to a vendor.
    const local = window.speechSynthesis?.getVoices().find(v => v.localService && v.lang.startsWith('en'));
    if (!local || typeof SpeechSynthesisUtterance === 'undefined') { setAudioError('An English device voice is unavailable. You can still complete the written rehearsal.'); return; }
    const utterance = new SpeechSynthesisUtterance(text); utterance.voice = local; utterance.rate = 0.95;
    utterance.onerror = event => { if (event.error !== 'canceled' && event.error !== 'interrupted') setAudioError('Device speech could not play. The written conversation remains available.'); };
    window.speechSynthesis.speak(utterance);
  };
  const act = (action: PracticeAction) => {
    stop(); setState(current => advancePractice(current, action, slots));
    if (action.type === 'reset') { setAudioError(''); return; }
    if (!sound) return;
    if (action.type === 'start') speak(`${caller} Welcome to the practice front desk. Select a Tuesday morning opening or Wednesday afternoon.`);
    if (action.type === 'choose') speak(`Please review ${slots.find(s => s.id === action.slotId)?.label} with Dr. John Atwater. Nothing is confirmed until you press Confirm practice appointment.`);
    if (action.type === 'change') speak('Choose another illustrative time.');
    if (action.type === 'confirm') speak('Your practice appointment is confirmed for this rehearsal only. No real booking or text message was sent.');
  };
  return <Card aria-label="Voice Front Desk rehearsal" className="overflow-hidden border-mansagold/30">
    <CardHeader className="space-y-3 border-b border-border">
      <div className="flex flex-wrap items-center justify-between gap-3"><CardTitle className="flex items-center gap-2 text-xl"><Phone className="h-5 w-5 text-mansagold" />Voice Front Desk</CardTitle><Badge variant="outline">Guided rehearsal · not live</Badge></div>
      <p className="text-sm text-muted-foreground">Dr. John Atwater · Illustrative calendar, not his actual availability</p>
    </CardHeader>
    <CardContent className="space-y-5 p-5">
      <p className="text-sm text-muted-foreground">Try a sample appointment conversation. No microphone, patient details, saved appointments, calendar connection or messages. Times use your device’s calendar.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => { stop(); setSound(!sound); setAudioError(''); }} aria-pressed={sound}>{sound ? <VolumeX className="mr-2 h-4 w-4" /> : <Volume2 className="mr-2 h-4 w-4" />}{sound ? 'Disable device voice' : 'Enable device voice'}</Button>
        <Button variant="ghost" onClick={stop}><Square className="mr-2 h-4 w-4" />Stop speech</Button>
        <Button variant="ghost" onClick={() => act({ type: 'reset' })} disabled={state.phase === 'idle'}><RotateCcw className="mr-2 h-4 w-4" />Reset practice call</Button>
      </div>
      {sound && <p className="text-xs text-muted-foreground">Uses an available English device voice, not Kayla’s recorded voice. Speech starts only when you choose an action.</p>}
      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Practice conversation" className="space-y-3">
          <div className="rounded-lg bg-muted/40 p-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sample caller</p><p className="text-sm">“{caller}”</p></div>
          <div role="status" className="rounded-lg border border-mansagold/30 p-4"><p className="mb-2 text-xs font-semibold uppercase tracking-wide text-mansagold">Practice front desk</p><p className="text-sm leading-relaxed">{response}</p></div>
          {state.phase === 'idle' && <Button onClick={() => act({ type: 'start' })}><Phone className="mr-2 h-4 w-4" />Start sample call</Button>}
          {state.phase === 'review' && <div className="flex flex-wrap gap-2"><Button onClick={() => act({ type: 'confirm' })}>Confirm practice appointment</Button><Button variant="outline" onClick={() => act({ type: 'change' })}>Choose another time</Button></div>}
          {state.phase === 'confirmed' && <div className="space-y-3"><p className="flex items-center gap-2 text-sm font-medium"><CheckCircle2 className="h-4 w-4 text-mansagold" />Rehearsal complete · not a real reservation</p><Button variant="outline" onClick={() => act({ type: 'change' })}>Change practice appointment</Button></div>}
        </section>
        <section aria-label="Illustrative appointment times" className="space-y-3"><h3 className="flex items-center gap-2 font-semibold"><Calendar className="h-4 w-4 text-mansagold" />Practice calendar · 30-minute slots</h3>
          {slots.map(slot => <Button key={slot.id} variant={slot.id === state.slotId ? 'default' : 'outline'} className="h-auto w-full justify-between gap-3 whitespace-normal py-3 text-left" disabled={!slot.available || state.phase !== 'choosing'} onClick={() => act({ type: 'choose', slotId: slot.id })} aria-label={`${slot.label} · ${slot.available ? 'Available sample slot' : 'Unavailable sample slot'}`}><span>{slot.label}</span><span className="text-xs">{slot.id === state.slotId ? 'Selected' : slot.available ? 'Sample opening' : 'Unavailable'}</span></Button>)}
        </section>
      </div>
      {audioError && <p role="alert" className="text-sm text-destructive">{audioError}</p>}
    </CardContent>
  </Card>;
}