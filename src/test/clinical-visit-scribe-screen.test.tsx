import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: null } })) } } }));

import VisitScribe from '@/pages/health/workspace/VisitScribe';

describe('rehearsal visit scribe screen', () => {
  it('will not listen until the rehearsal statement is ticked', () => {
    render(<VisitScribe clinicId="c" patientId="p" onError={() => undefined} onApply={() => undefined} />);
    const listen = screen.getByRole('button', { name: 'Listen to visit' });
    expect(listen).toBeDisabled();
    expect(screen.getByText(/Do not record real patients/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(listen).toBeEnabled();
  });
});
