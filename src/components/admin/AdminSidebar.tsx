import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, PanelLeft } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useAdminBadgeCounts } from '@/hooks/useAdminBadgeCounts';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';

interface AdminSidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  activeGroup?: string;
  onGroupChange: (group: string) => void;
}

import { adminGroups } from './admin-navigation';

const AdminSidebar: React.FC<AdminSidebarProps> = ({ activeTab, onTabChange, activeGroup, onGroupChange }) => {
  const { state, toggleSidebar } = useSidebar();
  const isCollapsed = state === 'collapsed';
  const navigate = useNavigate();
  const [openGroups, setOpenGroups] = useState<string[]>(['today']);
  const { data: badges } = useAdminBadgeCounts();

  const handleItemClick = (item: { id: string; route?: string }) => {
    if (item.route?.startsWith('https://')) {
      window.open(item.route, '_blank', 'noopener');
    } else if (item.route) {
      navigate(item.route);
    } else {
      onTabChange(item.id);
    }
  };

  return (
    <Sidebar 
      collapsible="icon"
      className="border-r border-white/10 bg-slate-950/80 backdrop-blur-xl"
    >
      <SidebarHeader className="border-b border-white/10 p-4">
        <div className="flex items-center justify-between">
          {!isCollapsed && (
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-mansagold to-amber-600 flex items-center justify-center">
                <span style={{ color: '#0f172a' }} className="font-bold text-sm">A</span>
              </div>
              <div>
                <h2 style={{ color: '#ffffff' }} className="font-semibold text-sm">Admin Panel</h2>
                <p style={{ color: 'rgba(148, 163, 184, 0.7)' }} className="text-xs">1325.AI</p>
              </div>
            </div>
          )}
          <Button
            aria-label="Toggle navigation"
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="h-8 w-8 text-white hover:text-white hover:bg-white/10"
          >
            <PanelLeft className="h-4 w-4" />
          </Button>
        </div>
      </SidebarHeader>

      <SidebarContent className="p-2">
        {adminGroups.map((group) => {
          const selected = activeTab === 'hub' ? (activeGroup || 'today') === group.id : group.items.some(item => item.id === activeTab);
          const groupCount = group.items.reduce((sum, i) => {
            return sum + (i.badgeKey ? (badges?.[i.badgeKey] ?? 0) : 0);
          }, 0);
          return (
          <Collapsible key={group.id} open={selected || openGroups.includes(group.id)} onOpenChange={open => setOpenGroups(prev => open ? [...prev, group.id] : prev.filter(id => id !== group.id))} className="group/collapsible">
            <SidebarGroup>
              <CollapsibleTrigger asChild>
                <SidebarGroupLabel asChild
                  className="flex items-center justify-between cursor-pointer hover:bg-white/5 rounded-md px-2 py-2 h-auto min-h-9"
                  style={{ color: 'rgba(148, 163, 184, 0.9)' }}
                >
                  <button type="button" aria-label={`${group.label} navigation`} title={group.label}>
                  {!isCollapsed && (
                    <span className="text-xs font-medium flex items-center gap-2">
                      {group.label}
                      {groupCount > 0 && (
                        <Badge className="bg-mansagold text-slate-900 font-bold border-0 h-4 min-w-4 px-1 text-[10px]">
                          {groupCount}
                        </Badge>
                      )}
                    </span>
                  )}
                  {!isCollapsed && <ChevronDown className="h-3 w-3 transition-transform group-data-[state=open]/collapsible:rotate-180" />}
                  </button>
                </SidebarGroupLabel>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.id !== 'today' && !isCollapsed && <SidebarMenuItem><SidebarMenuButton onClick={() => onGroupChange(group.id)} className="text-mansagold">View section</SidebarMenuButton></SidebarMenuItem>}
                    {group.items.map((item) => {
                      const count = item.badgeKey ? badges?.[item.badgeKey] ?? 0 : 0;
                      const showBadge = item.badgeKey && count > 0;
                      return (
                        <SidebarMenuItem key={item.id}>
                          <SidebarMenuButton
                            onClick={() => handleItemClick(item)}
                            isActive={activeTab === item.id && !(item.id === 'hub' && activeGroup)}
                            tooltip={item.label}
                            aria-label={item.label}
                            data-admin-tool={item.id}
                            className={`
                              w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-all
                              ${activeTab === item.id && !(item.id === 'hub' && activeGroup)
                                ? 'bg-mansagold text-slate-900 font-medium'
                                : 'text-white hover:text-white hover:bg-white/10'
                              }
                            `}
                          >
                            <item.icon className="h-4 w-4 shrink-0" />
                            {!isCollapsed && <span className="text-sm flex-1 truncate">{item.label}</span>}
                            {!isCollapsed && showBadge && (
                              <Badge className="bg-mansagold text-slate-900 font-bold border-0 h-5 min-w-5 px-1.5 text-[10px]">
                                {count}
                              </Badge>
                            )}
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t border-white/10 p-4">
        {!isCollapsed && (
          <p style={{ color: 'rgba(148, 163, 184, 0.6)' }} className="text-xs text-center">
            Press <kbd className="px-1.5 py-0.5 rounded bg-white/10 text-xs">⌘B</kbd> to toggle
          </p>
        )}
      </SidebarFooter>
    </Sidebar>
  );
};

export default AdminSidebar;
