import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { BookOpen, Check, Pencil, Plus, Archive, RotateCcw } from 'lucide-react';

type Status = 'draft' | 'approved' | 'retired';
type Audience = 'public' | 'internal';
interface Entry {
  id: string;
  topic: string;
  fact: string;
  category: string;
  audience: Audience;
  status: Status;
  updated_at: string;
}

const CATEGORIES: Array<[string, string]> = [
  ['company', 'Company'], ['products', 'Products'], ['pricing', 'Pricing'], ['clinical', '1325 Clinical'],
  ['agreements', 'Agreements'], ['people', 'People'], ['brand', 'Brand wording'],
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
const AUDIENCE_LABEL: Record<Audience, string> = {
  public: 'May be told to clients',
  internal: 'Team only — used when you are signed in',
};
const blank = { topic: '', fact: '', category: 'company', audience: 'public' as Audience };

const CompanyLibrary: React.FC = () => {
  const queryClient = useQueryClient();
  const [form, setForm] = React.useState(blank);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [showForm, setShowForm] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const { data: entries, isLoading, error } = useQuery({
    queryKey: ['company-library'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('company_library')
        .select('id, topic, fact, category, audience, status, updated_at')
        .order('category', { ascending: true })
        .order('updated_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as Entry[];
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['company-library'] });

  const save = async () => {
    const topic = form.topic.trim();
    const fact = form.fact.trim();
    if (topic.length < 3 || fact.length < 5) { toast.error('Please give the entry a topic and a fact.'); return; }
    setBusy('form');
    // An edited entry goes back to draft, so changed wording is never used until you approve it again.
    const row = { topic, fact, category: form.category, audience: form.audience, status: 'draft' as Status };
    const q = editing
      ? (supabase as any).from('company_library').update(row).eq('id', editing)
      : (supabase as any).from('company_library').insert(row);
    const { error } = await q;
    setBusy(null);
    if (error) { toast.error('The entry could not be saved.'); return; }
    toast.success(editing ? 'Saved as a draft. Approve it to put it in use.' : 'Added as a draft. Approve it to put it in use.');
    setForm(blank); setEditing(null); setShowForm(false);
    refresh();
  };

  const setStatus = async (e: Entry, status: Status, done: string) => {
    setBusy(e.id);
    const { error } = await (supabase as any).from('company_library').update({ status }).eq('id', e.id);
    setBusy(null);
    if (error) { toast.error('That did not go through. Please try again.'); return; }
    toast.success(done);
    refresh();
  };

  const startEdit = (e: Entry) => {
    setForm({ topic: e.topic, fact: e.fact, category: e.category, audience: e.audience });
    setEditing(e.id); setShowForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const drafts = (entries ?? []).filter((e) => e.status === 'draft');
  const approved = (entries ?? []).filter((e) => e.status === 'approved');
  const retired = (entries ?? []).filter((e) => e.status === 'retired');

  const row = (e: Entry) => (
    <li key={e.id} className="space-y-2 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-foreground">{e.topic}</span>
        <Badge variant="secondary">{CATEGORY_LABEL[e.category] ?? e.category}</Badge>
        <Badge variant="outline">{AUDIENCE_LABEL[e.audience]}</Badge>
      </div>
      <p className="whitespace-pre-wrap text-sm text-foreground">{e.fact}</p>
      <div className="flex flex-wrap gap-2">
        {e.status === 'draft' && (
          <Button size="sm" disabled={busy === e.id} onClick={() => setStatus(e, 'approved', 'Approved. The team will use it within a few minutes.')}>
            <Check className="mr-2 h-4 w-4" />Approve
          </Button>
        )}
        {e.status === 'retired' && (
          <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => setStatus(e, 'draft', 'Moved back to drafts.')}>
            <RotateCcw className="mr-2 h-4 w-4" />Move back to drafts
          </Button>
        )}
        {e.status !== 'retired' && (
          <>
            <Button size="sm" variant="outline" disabled={busy === e.id} onClick={() => startEdit(e)}>
              <Pencil className="mr-2 h-4 w-4" />Edit
            </Button>
            <Button size="sm" variant="ghost" disabled={busy === e.id} onClick={() => setStatus(e, 'retired', 'Retired. The team no longer uses it.')}>
              <Archive className="mr-2 h-4 w-4" />Retire
            </Button>
          </>
        )}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <BookOpen className="h-6 w-6" /> Company Library
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            The one approved place Kayla and the 42 Agentic AI Employees look up company facts. Only approved entries are
            used. Do not put patient information, passwords or patent claim wording here.
          </p>
        </div>
        <Button size="sm" onClick={() => { setForm(blank); setEditing(null); setShowForm((v) => !v); }}>
          <Plus className="mr-2 h-4 w-4" />Add an entry
        </Button>
      </div>

      {showForm && (
        <Card>
          <CardHeader><CardTitle className="text-lg">{editing ? 'Edit entry' : 'New entry'}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="library-topic">Topic</Label>
              <Input id="library-topic" value={form.topic} maxLength={120} placeholder="For example: Refund policy"
                onChange={(e) => setForm({ ...form, topic: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="library-fact">The fact, in the words you want used</Label>
              <Textarea id="library-fact" value={form.fact} maxLength={800} rows={4}
                onChange={(e) => setForm({ ...form, fact: e.target.value })} />
              <p className="text-xs text-muted-foreground">{form.fact.length} of 800 characters</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="library-category">Category</Label>
                <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger id="library-category"><SelectValue /></SelectTrigger>
                  <SelectContent>{CATEGORIES.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="library-audience">Who it is for</Label>
                <Select value={form.audience} onValueChange={(v) => setForm({ ...form, audience: v as Audience })}>
                  <SelectTrigger id="library-audience"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="public">{AUDIENCE_LABEL.public}</SelectItem>
                    <SelectItem value="internal">{AUDIENCE_LABEL.internal}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy === 'form'} onClick={save}>{busy === 'form' ? 'Saving…' : 'Save as draft'}</Button>
              <Button variant="ghost" onClick={() => { setShowForm(false); setEditing(null); setForm(blank); }}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isLoading && <p className="text-muted-foreground">Loading the library…</p>}
      {error && <p className="text-destructive">The library could not be loaded.</p>}

      {!isLoading && !error && (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">Waiting for your approval ({drafts.length})</CardTitle></CardHeader>
            <CardContent>
              {drafts.length === 0
                ? <p className="text-sm text-muted-foreground">No drafts are waiting.</p>
                : <ul className="divide-y divide-border">{drafts.map(row)}</ul>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">In use by the team ({approved.length})</CardTitle></CardHeader>
            <CardContent>
              {approved.length === 0
                ? <p className="text-sm text-muted-foreground">Nothing is approved yet.</p>
                : <ul className="divide-y divide-border">{approved.map(row)}</ul>}
            </CardContent>
          </Card>
          {retired.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-lg">Retired ({retired.length})</CardTitle></CardHeader>
              <CardContent><ul className="divide-y divide-border">{retired.map(row)}</ul></CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
};

export default CompanyLibrary;
