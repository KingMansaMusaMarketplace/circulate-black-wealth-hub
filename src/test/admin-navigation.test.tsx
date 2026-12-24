import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { adminGroups, adminTools, adminLocation } from '@/components/admin/admin-navigation';
import AdminHub from '@/components/admin/AdminHub';
import AdminToolSearch from '@/components/admin/AdminToolSearch';
vi.mock('@/hooks/useAdminBadgeCounts', () => ({ useAdminBadgeCounts: () => ({ data: { submissions: 2, verifications: 1, fraudAlerts: 0, supportTickets: 3, moderation: 0 } }) }));
vi.mock('@/components/admin/AdminRevenueWidget', () => ({ default: () => <div>Revenue snapshot</div> }));
vi.mock('@/components/admin/KaylaGuideDot', () => ({ default: () => null }));
afterEach(cleanup);
describe('organized admin navigation', () => {
  it('keeps each existing tool in exactly one shared group', () => {
    expect(adminGroups).toHaveLength(6);
    expect(new Set(adminTools.map(t => t.id)).size).toBe(adminTools.length);
    for (const id of ['clinical-access', 'os-access', 'listing-queue', 'ecosystem', 'patents', 'setup', 'model-check', 'email-analytics', 'sponsorship', 'admin-clinical-approvals']) expect(adminTools.find(t => t.id === id)).toBeDefined();
    expect(adminLocation('geographic').group?.label).toBe('Revenue & Growth');
  });
  it('opens existing queues and briefing without a new action path', () => {
    const onNavigate = vi.fn();
    render(<MemoryRouter><AdminHub onNavigate={onNavigate} onGroupChange={vi.fn()} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Clinical Access & Visitors/ }));
    expect(onNavigate).toHaveBeenCalledWith('clinical-access');
    fireEvent.click(screen.getByRole('button', { name: 'Open briefing' }));
    expect(onNavigate).toHaveBeenCalledWith('briefing');
    expect(screen.queryByRole('button', { name: /Database Setup/ })).not.toBeInTheDocument();
  });
  it('shows only the chosen section and navigates to its existing tool', () => {
    const onNavigate = vi.fn();
    render(<MemoryRouter><AdminHub groupId="growth" onNavigate={onNavigate} onGroupChange={vi.fn()} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Geographic Analytics/ }));
    expect(onNavigate).toHaveBeenCalledWith('geographic');
    expect(screen.queryByText('Needs your attention')).not.toBeInTheDocument();
  });
  it('search selects the existing tab destination', () => {
    Element.prototype.scrollIntoView = vi.fn();
    const onNavigate = vi.fn();
    render(<MemoryRouter><AdminToolSearch onNavigate={onNavigate} /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Find a tool' }));
    fireEvent.click(screen.getByRole('option', { name: 'Geographic Analytics' }));
    expect(onNavigate).toHaveBeenCalledWith('geographic');
  });
});
