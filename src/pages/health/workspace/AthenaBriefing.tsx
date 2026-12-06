import { ClipboardList, FileSearch, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ATHENA_SECTION_LABELS, type AthenaBriefing as Briefing } from '@/lib/clinical/athena-copilot';

export default function AthenaBriefing({ name, patientId, loadedAt, briefing }: { name: string; patientId: string; loadedAt: string; briefing: Briefing }) {
  return <section aria-label="athenahealth pre-visit briefing" className="min-w-0 space-y-5 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
    <header className="space-y-2">
      <div className="flex flex-wrap items-center gap-2"><ClipboardList className="h-5 w-5 text-mansagold" /><h3 className="text-lg font-semibold">Pre-visit briefing</h3><Badge variant="outline">Source-only · unsigned</Badge></div>
      <h4 className="break-words text-xl font-semibold">{name}</h4>
      <p className="break-all text-xs text-muted-foreground">Patient/{patientId} · Read {loadedAt}</p>
      <p className="text-sm text-muted-foreground">Historical sandbox evidence · not a current encounter or a clinical assessment.</p>
    </header>
    <div className="space-y-3"><h4 className="flex items-center gap-2 font-semibold"><FileSearch className="h-4 w-4 text-mansagold" />Returned chart evidence</h4>
      {briefing.evidence.length ? <ol className="divide-y divide-border">{briefing.evidence.map((e, i) => <li key={`${e.id}-${i}`} className="space-y-1 py-3">
        <p className="text-xs text-muted-foreground">{ATHENA_SECTION_LABELS[e.kind]} · {e.date ?? 'Date not supplied'} · {e.status}</p>
        <p className="break-words font-medium">{e.label}</p><p className="break-words text-sm">{e.value}</p>
        <p className="break-all text-xs text-muted-foreground">Source: {e.id}</p>
      </li>)}</ol> : <p className="text-sm text-muted-foreground">No source-linked evidence returned.</p>}
    </div>
    <div className="space-y-2 border-t border-border pt-4"><h4 className="font-semibold">Unknown or incomplete</h4><ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">{briefing.gaps.map(g => <li key={g}>{g}</li>)}</ul></div>
    <p role="note" className="flex gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4 shrink-0 text-mansagold" />Limited first-page reads, not a complete chart. Clinical-note contents are never opened, returned or displayed. Nothing saved, signed, sent to AI or written back to athenahealth.</p>
  </section>;
}