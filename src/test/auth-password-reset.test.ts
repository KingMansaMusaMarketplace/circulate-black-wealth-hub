// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resetPasswordForEmail: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: { resetPasswordForEmail: mocks.resetPasswordForEmail },
    functions: { invoke: mocks.invoke },
  },
}));

import { requestPasswordReset } from '@/lib/auth/auth-password';

describe('password reset delivery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
  });

  it('uses only Supabase-generated reset links for the requested account', async () => {
    await expect(requestPasswordReset('owner@example.com')).resolves.toMatchObject({ success: true });
    expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('owner@example.com', {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
