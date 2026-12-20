/**
 * @fileoverview Susu Digital Escrow System Edge Function
 * 
 * PATENT PROTECTED - Provisional Application Filed
 * ================================================
 * Title: System and Method for a Multi-Tenant Vertical Marketplace Operating System
 *        Featuring Temporal Incentives, Circulatory Multiplier Attribution, and
 *        Geospatial Velocity Fraud Detection
 * 
 * CLAIM 15: Susu Digital Escrow System
 * -------------------------------------
 * This module implements a proprietary digital escrow system for traditional African
 * rotating savings circles (Susu/Esusu). The system manages:
 * 
 * Protected Technical Elements:
 * 1. SUSU_PLATFORM_FEE constant (1.5% of each payout)
 * 2. Atomic escrow hold/release operations
 * 3. Round-robin payout scheduling with position-based ordering
 * 4. Fraud prevention via contribution verification before payout release
 * 
 * © 2024-2025. All rights reserved. Unauthorized replication prohibited.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token',
};

// PATENT PROTECTED CONSTANT: 1.5% platform fee on Susu payouts
const SUSU_PLATFORM_FEE = 0.015;

interface SusuAction {
  action: 'contribute' | 'release_payout' | 'get_circle_status' | 'advance_round';
  circle_id: string;
  user_id?: string;
  amount?: number;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Require a valid JWT — derive caller identity from the token, never the body
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }
    const token = authHeader.replace('Bearer ', '');
    const authClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: claimsError } = await authClient.auth.getClaims(token);
    if (claimsError || !claimsData?.claims?.sub) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }
    const callerId: string = claimsData.claims.sub;

    const supabase = createClient(supabaseUrl, supabaseServiceKey) as any;

    const body: SusuAction = await req.json();
    const { action, circle_id, amount } = body;
    // Always derive user_id from verified JWT — ignore body-supplied user_id
    const user_id = callerId;

    console.log(`[SUSU ESCROW] Action: ${action}, Circle: ${circle_id}, Caller: ${callerId}`);


    // Validate circle exists
    const { data: circle, error: circleError } = await supabase
      .from('susu_circles')
      .select('*, susu_memberships(*)')
      .eq('id', circle_id)
      .single();

    // Only members or the circle creator may act on or view a circle.
    const isParticipant = !!circle && (
      circle.created_by === callerId ||
      (circle.susu_memberships || []).some((m: any) => m.user_id === callerId)
    );
    if (circleError || !circle || !isParticipant) {
      return new Response(
        JSON.stringify({ success: false, error: 'Circle not found' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      );
    }

    switch (action) {
      case 'contribute': {
        if (!user_id || !amount) {
          return new Response(
            JSON.stringify({ success: false, error: 'user_id and amount required' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }

        // Verify user is a member
        const membership = circle.susu_memberships?.find((m: any) => m.user_id === user_id);
        if (!membership) {
          return new Response(
            JSON.stringify({ success: false, error: 'User is not a member of this circle' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
          );
        }

        // Amount must exactly match the circle's fixed contribution amount
        const expectedAmount = Number(circle.contribution_amount);
        if (!Number.isFinite(Number(amount)) || Number(amount) !== expectedAmount) {
          return new Response(
            JSON.stringify({ success: false, error: `Contribution must be exactly $${expectedAmount}` }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }

        // One contribution per member per round
        const { data: existing } = await supabase
          .from('susu_escrow')
          .select('id')
          .eq('circle_id', circle_id)
          .eq('round_number', circle.current_round)
          .eq('contributor_id', user_id)
          .maybeSingle();

        if (existing) {
          return new Response(
            JSON.stringify({ success: false, error: 'You have already contributed to this round' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 409 }
          );
        }

        // Find recipient for current round
        const recipient = circle.susu_memberships?.find(
          (m: any) => m.payout_position === circle.current_round
        );

        // REAL money movement: debit the contributor's wallet before holding escrow.
        // Escrow rows are never created without a corresponding wallet debit.
        const { data: debitRef, error: debitError } = await supabase.rpc('debit_wallet', {
          p_user_id: user_id,
          p_amount: expectedAmount,
          p_source: 'susu_contribution',
          p_description: `Susu contribution - ${circle.name} Round ${circle.current_round}`,
          p_reference_id: circle_id,
          p_reference_type: 'susu_circle',
        });

        if (debitError) {
          console.error('[SUSU ESCROW] Wallet debit failed:', debitError);
          return new Response(
            JSON.stringify({ success: false, error: 'Insufficient wallet balance for this contribution' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 402 }
          );
        }

        // Create escrow record (funds held)
        const { data: escrowRecord, error: escrowError } = await supabase
          .from('susu_escrow')
          .insert({
            circle_id,
            round_number: circle.current_round,
            contributor_id: user_id,
            recipient_id: recipient?.user_id || null,
            amount: expectedAmount,
            platform_fee: expectedAmount * SUSU_PLATFORM_FEE,
            status: 'held',
            held_at: new Date().toISOString(),
            payment_reference: String(debitRef ?? ''),
          })
          .select()
          .single();

        if (escrowError) {
          console.error('[SUSU ESCROW] Contribution error — refunding wallet debit:', escrowError);
          await supabase.rpc('credit_wallet', {
            p_user_id: user_id,
            p_amount: expectedAmount,
            p_source: 'susu_contribution_reversal',
            p_description: `Reversed failed Susu contribution - ${circle.name}`,
            p_reference_id: circle_id,
            p_reference_type: 'susu_circle',
          });
          return new Response(
            JSON.stringify({ success: false, error: 'Contribution could not be recorded' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }

        console.log(`[SUSU ESCROW] Contribution held: ${expectedAmount} from user ${user_id}`);


        return new Response(
          JSON.stringify({
            success: true,
            escrow_id: escrowRecord.id,
            amount_held: amount,
            platform_fee: amount * SUSU_PLATFORM_FEE,
            message: 'Contribution held in escrow',
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }

      case 'release_payout': {
        // Only the circle's creator (its organizer) may release a payout.
        if (circle.created_by !== callerId) {
          return new Response(
            JSON.stringify({ success: false, error: 'Only the circle organizer can release payouts' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
          );
        }

        // Get all held contributions for current round
        const { data: heldFunds, error: heldError } = await supabase
          .from('susu_escrow')
          .select('*')
          .eq('circle_id', circle_id)
          .eq('round_number', circle.current_round)
          .eq('status', 'held');

        if (heldError) throw heldError;

        const memberIds = new Set((circle.susu_memberships || []).map((m: any) => m.user_id));
        const memberCount = memberIds.size;
        // Only count paid contributions (wallet-debited) from distinct actual members
        const validContributors = new Set(
          (heldFunds || [])
            .filter((f: any) =>
              f.payment_reference &&
              memberIds.has(f.contributor_id) &&
              Number(f.amount) === Number(circle.contribution_amount)
            )
            .map((f: any) => f.contributor_id)
        );
        const contributionCount = validContributors.size;


        // Verify all members have contributed before releasing
        if (contributionCount < memberCount) {
          return new Response(
            JSON.stringify({
              success: false,
              error: 'Not all members have contributed',
              contributions: contributionCount,
              required: memberCount,
            }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }

        // Find recipient for this round
        const recipient = circle.susu_memberships?.find(
          (m: any) => m.payout_position === circle.current_round
        );

        if (!recipient) {
          return new Response(
            JSON.stringify({ success: false, error: 'No recipient found for current round' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
          );
        }

        // Calculate total payout from verified (paid) contributions only
        const paidFunds = (heldFunds || []).filter(
          (f: any) => f.payment_reference && validContributors.has(f.contributor_id)
        );
        const totalAmount = paidFunds.reduce((sum: number, f: any) => sum + Number(f.amount), 0);
        const totalPlatformFee = paidFunds.reduce((sum: number, f: any) => sum + Number(f.platform_fee), 0);
        const netPayout = totalAmount - totalPlatformFee;

        // Release all held funds
        const { error: releaseError } = await supabase
          .from('susu_escrow')
          .update({
            status: 'released',
            released_at: new Date().toISOString(),
          })
          .eq('circle_id', circle_id)
          .eq('round_number', circle.current_round)
          .eq('status', 'held');

        if (releaseError) throw releaseError;

        // Credit recipient's wallet with net payout
        const { data: walletResult, error: walletError } = await supabase
          .rpc('credit_wallet', {
            p_user_id: recipient.user_id,
            p_amount: netPayout,
            p_source: 'susu_payout',
            p_description: `Susu Circle payout - ${circle.name} Round ${circle.current_round}`,
            p_reference_id: circle_id,
            p_reference_type: 'susu_circle'
          });

        if (walletError) {
          console.error('[SUSU ESCROW] Wallet credit error:', walletError);
          throw walletError;
        }

        // Update membership to mark payout received
        await supabase
          .from('susu_memberships')
          .update({ has_received_payout: true })
          .eq('circle_id', circle_id)
          .eq('user_id', recipient.user_id);

        console.log(`[SUSU ESCROW] Released payout: ${netPayout} to user ${recipient.user_id}, wallet transaction: ${walletResult}`);

        return new Response(
          JSON.stringify({
            success: true,
            recipient_id: recipient.user_id,
            total_contributed: totalAmount,
            platform_fee: totalPlatformFee,
            net_payout: netPayout,
            round: circle.current_round,
            wallet_credited: true,
            wallet_transaction_id: walletResult,
            message: `Payout of $${netPayout.toFixed(2)} credited to wallet`,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }

      case 'advance_round': {
        // Verify caller is a member (or creator) of this circle
        const callerMembership = circle.susu_memberships?.find((m: any) => m.user_id === callerId);
        if (!callerMembership && circle.created_by !== callerId) {
          return new Response(
            JSON.stringify({ success: false, error: 'Forbidden: not a member of this circle' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
          );
        }

        // Only the organizer may move the circle on, and only after this round's payout has been released.
        if (circle.created_by !== callerId) {
          return new Response(
            JSON.stringify({ success: false, error: 'Only the circle organizer can advance the round' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 403 }
          );
        }
        const { data: roundFunds, error: roundError } = await supabase
          .from('susu_escrow')
          .select('status')
          .eq('circle_id', circle_id)
          .eq('round_number', circle.current_round);
        if (roundError) throw roundError;
        const released = (roundFunds || []).filter((f: any) => f.status === 'released').length;
        const stillHeld = (roundFunds || []).some((f: any) => f.status === 'held');
        if (released === 0 || stillHeld) {
          return new Response(
            JSON.stringify({ success: false, error: 'Release this round\'s payout before advancing' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 409 }
          );
        }

        const nextRound = circle.current_round + 1;
        const isComplete = nextRound > (circle.susu_memberships?.length || 0);

        const { error: advanceError } = await supabase
          .from('susu_circles')
          .update({
            current_round: isComplete ? circle.current_round : nextRound,
            status: isComplete ? 'completed' : 'active',
            updated_at: new Date().toISOString(),
          })
          .eq('id', circle_id);

        if (advanceError) throw advanceError;

        return new Response(
          JSON.stringify({
            success: true,
            previous_round: circle.current_round,
            new_round: isComplete ? circle.current_round : nextRound,
            circle_completed: isComplete,
            message: isComplete ? 'Circle completed!' : `Advanced to round ${nextRound}`,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }

      case 'get_circle_status': {
        // Get contribution status for current round
        const { data: contributions, error: contribError } = await supabase
          .from('susu_escrow')
          .select('contributor_id, amount, status')
          .eq('circle_id', circle_id)
          .eq('round_number', circle.current_round);

        if (contribError) throw contribError;

        const currentRecipient = circle.susu_memberships?.find(
          (m: any) => m.payout_position === circle.current_round
        );

        return new Response(
          JSON.stringify({
            success: true,
            circle_name: circle.name,
            status: circle.status,
            current_round: circle.current_round,
            total_rounds: circle.susu_memberships?.length || 0,
            contribution_amount: circle.contribution_amount,
            platform_fee_rate: SUSU_PLATFORM_FEE,
            current_recipient_id: currentRecipient?.user_id,
            contributions_this_round: contributions?.length || 0,
            members_count: circle.susu_memberships?.length || 0,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 }
        );
      }

      default:
        return new Response(
          JSON.stringify({ success: false, error: 'Invalid action' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
        );
    }
  } catch (error) {
    console.error('[SUSU ESCROW] Fatal error:', error);
    return new Response(
      JSON.stringify({ success: false, error: (error as Error).message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
