import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import AdminRevenueWidget from './AdminRevenueWidget';
import { useAdminBadgeCounts } from '@/hooks/useAdminBadgeCounts';
import { adminGroups, adminTools, type AdminTool } from './admin-navigation';
import KaylaGuideDot from './KaylaGuideDot';

interface AdminHubProps {
  onNavigate: (tab: string) => void;
  groupId?: string;
  onGroupChange: (group?: string) => void;
}

export default function AdminHub({ onNavigate, groupId, onGroupChange }: AdminHubProps) {
  const navigate = useNavigate();
  const { data: badges } = useAdminBadgeCounts();
  const group = adminGroups.find(g => g.id === groupId && g.id !== 'today');
  const openTool = (item: AdminTool) => {
    if (item.route?.startsWith('https://')) window.open(item.route, '_blank', 'noopener,noreferrer');
    else if (item.route) navigate(item.route);
    else onNavigate(item.id);
  };
  const tools = (items: AdminTool[]) => <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{items.map(item => (
    <div key={item.id} className="relative rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.07] transition-colors">
      <button onClick={() => openTool(item)} className="w-full flex gap-3 p-4 pr-10 text-left rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mansagold">
        <item.icon className="h-5 w-5 shrink-0 mt-0.5 text-mansagold" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-white">{item.label}</span>
          {item.description && <span className="block text-xs text-slate-300 mt-1 leading-relaxed">{item.description}</span>}
          {item.badgeKey && badges && <Badge className="mt-2 bg-mansagold/15 text-mansagold border-mansagold/20">{badges[item.badgeKey]} pending</Badge>}
        </span>
      </button>
      <KaylaGuideDot featureId={item.id} label={item.label} fallback={item.description || item.label} className="absolute right-3 top-4" />
    </div>
  ))}</div>;
  if (group) return <section className="space-y-5">
    <p className="text-sm text-slate-300">{group.description}</p>
    {tools(group.items)}
  </section>;
  const pick = (ids: string[]) => ids.map(id => adminTools.find(t => t.id === id)!).filter(Boolean);
  return <div className="space-y-8">
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold text-white">Needs your attention</h2><span className="text-xs text-slate-400">Existing review queues</span></div>
      {tools(pick(['admin-submissions', 'verifications', 'clinical-access', 'support', 'moderation', 'admin-fraud']))}
    </section>
    <section className="rounded-xl border border-mansagold/20 bg-mansagold/[0.04] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex gap-3"><Sparkles className="h-5 w-5 text-mansagold mt-1" /><div><h2 className="text-base font-semibold text-white">Kayla’s Morning Briefing</h2><p className="text-sm text-slate-300 mt-1">Start with your existing daily report and recommended actions.</p></div></div>
      <Button onClick={() => onNavigate('briefing')} className="shrink-0 bg-mansagold text-slate-950 hover:bg-mansagold/90">Open briefing<ArrowRight className="h-4 w-4 ml-2" /></Button>
    </section>
    <section className="space-y-3"><h2 className="text-lg font-semibold text-white">Quick access</h2>{tools(pick(['admin-clinical-pilot', 'client-drafts', 'projects', 'library', 'admin-kayla-scoreboard', 'os-dashboard']))}</section>
    <section className="space-y-3"><h2 className="text-lg font-semibold text-white">Business snapshot</h2><AdminRevenueWidget /></section>
    <section className="space-y-3"><h2 className="text-lg font-semibold text-white">Browse sections</h2><div className="grid grid-cols-1 md:grid-cols-2 gap-3">{adminGroups.filter(g => g.id !== 'today').map(g => <button key={g.id} onClick={() => onGroupChange(g.id)} className="p-4 rounded-xl border border-white/10 text-left hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-mansagold"><span className="block text-sm font-semibold text-white">{g.label}</span><span className="block text-xs text-slate-300 mt-1">{g.description}</span></button>)}</div></section>
  </div>;
}
