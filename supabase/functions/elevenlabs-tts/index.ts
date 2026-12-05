import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { requireAuth, authErrorResponse } from "../_shared/auth-guard.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-csrf-token',
};

// Sarah voice ID from ElevenLabs
const SARAH_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Require auth — prevents anonymous abuse of paid ElevenLabs quota
    const auth = await requireAuth(req, corsHeaders);
    if (!auth.authenticated) return authErrorResponse(auth, corsHeaders);

    const { text, voiceId: requestedVoiceId } = await req.json();
    // Only ElevenLabs voice IDs (20 letters/digits) are accepted; anything else uses Sarah.
    // Only voices this app has approved may be used.
    const ALLOWED_VOICE_IDS = new Set([SARAH_VOICE_ID]);
    const voiceId = typeof requestedVoiceId === 'string' && ALLOWED_VOICE_IDS.has(requestedVoiceId)
      ? requestedVoiceId
      : SARAH_VOICE_ID;
    
    if (!text) {
      return new Response(
        JSON.stringify({ error: 'Text is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const ELEVENLABS_API_KEY = Deno.env.get('ELEVEN_LABS_API_KEY');

    if (!ELEVENLABS_API_KEY) {
      console.error('ELEVEN_LABS_API_KEY not configured');
      return new Response(
        JSON.stringify({ error: 'ElevenLabs API key not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`Converting text to speech with ElevenLabs (Sarah): "${text.substring(0, 50)}..."`);

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_22050_32`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': ELEVENLABS_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          model_id: 'eleven_turbo_v2_5', // Faster model for low latency
          voice_settings: {
            stability: 0.5,
            similarity_boost: 0.75,
          },
        }),
      }
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error('ElevenLabs TTS API error:', response.status, errorText);
      return new Response(
        JSON.stringify({ error: 'Failed to generate speech', details: errorText }),
        { status: response.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const audioData = await response.arrayBuffer();
    console.log(`Successfully generated ${audioData.byteLength} bytes of audio with ElevenLabs`);

    return new Response(audioData, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'audio/mpeg',
        'Content-Length': audioData.byteLength.toString(),
      },
    });
  } catch (error) {
    console.error('Error in ElevenLabs TTS function:', error);
    return new Response(
      JSON.stringify({ error: (error as Error).message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
