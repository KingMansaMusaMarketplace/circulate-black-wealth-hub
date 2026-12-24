import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';
import { adminGroups, type AdminTool } from './admin-navigation';

export default function AdminToolSearch({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const select = (item: AdminTool) => {
    setOpen(false);
    if (item.route?.startsWith('https://')) window.open(item.route, '_blank', 'noopener,noreferrer');
    else if (item.route) navigate(item.route);
    else onNavigate(item.id);
  };
  return <>
    <Button data-admin-search variant="outline" onClick={() => setOpen(true)} className="justify-start gap-2 text-slate-300 border-white/15 bg-white/5 min-w-40"><Search className="h-4 w-4" />Find a tool</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="dark p-0 bg-slate-950 text-white border-white/15 overflow-hidden">
        <DialogTitle className="sr-only">Find an admin tool</DialogTitle><DialogDescription className="sr-only">Search all dashboard tools by name or section.</DialogDescription>
        <Command className="bg-slate-950 text-white">
          <CommandInput placeholder="Search tools or sections…" aria-label="Search admin tools" />
          <CommandList><CommandEmpty>No tools found. Try another name.</CommandEmpty>{adminGroups.map(group => <CommandGroup key={group.id} heading={group.label} className="text-white">{group.items.map(item => <CommandItem key={item.id} value={`${group.label} ${item.label} ${item.description || ''}`} onSelect={() => select(item)} className="gap-3 data-[selected=true]:bg-white/10 data-[selected=true]:text-white"><item.icon className="h-4 w-4 text-mansagold" /><span>{item.label}</span></CommandItem>)}</CommandGroup>)}</CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  </>;
}
