import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const invitationSql = readFileSync('supabase/migrations/20261205083741_c50831f2-7b88-456a-817c-0d5c2933d96c.sql', 'utf8');
const helperRestriction = readFileSync('supabase/migrations/20261205083802_ef9c0de7-1214-4cde-a046-2825b184ddb9.sql', 'utf8');
const staysScreen = readFileSync('src/pages/stays/JoinStaysBetaPage.tsx', 'utf8');

describe('beta invitation ownership', () => {
  it('requires the signed-in account and a confirmed matching email', () => {
    expect(invitationSql).toContain('auth.uid() = p_user_id');
    expect(invitationSql).toContain('u.email_confirmed_at IS NOT NULL');
    expect(invitationSql).toContain('lower(u.email) = lower(p_email)');
    expect(invitationSql).not.toContain("a.created_at > now() - interval '1 hour'");
  });

  it('revokes anonymous execution from every activation overload', () => {
    for (const signature of ['activate_beta_tester(text, uuid)', 'activate_beta_tester(text, text, text)', 'activate_stays_beta_tester(text, uuid)']) {
      expect(invitationSql).toContain(`REVOKE ALL ON FUNCTION public.${signature} FROM PUBLIC, anon;`);
    }
    expect(helperRestriction).toContain('REVOKE EXECUTE ON FUNCTION public._beta_caller_ok(text, uuid) FROM authenticated;');
  });

  it('has no direct client-side activation fallback for Stays', () => {
    expect(staysScreen).not.toContain(".from('stays_beta_testers' as any)\n          .update");
  });
});
