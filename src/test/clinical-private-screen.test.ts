import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isGatedClinicalPlace, isLovablePreviewHost, markPrivateClinicalScreen, onPrivateClinicalScreen,
  previewRealPatientDecision, privateClinicalTouched, resetPrivateClinicalScreen, whenPrivateClinicalScreenOpens,
} from '@/lib/clinical/private-screen';

afterEach(() => resetPrivateClinicalScreen());

describe('private clinical screens', () => {
  it('treats every approval-gated clinical address as private', () => {
    for (const pathname of ['/health', '/health/app', '/health/app/', '/health/training', '/health/baa', '/health/intake']) {
      expect(isGatedClinicalPlace({ hostname: '1325.ai', pathname })).toBe(true);
    }
    expect(isGatedClinicalPlace({ hostname: 'localhost', pathname: '/', hash: '#/health/app?view=boost' })).toBe(true);
    expect(isGatedClinicalPlace({ hostname: 'health.1325.ai', pathname: '/', search: '?access=abc' })).toBe(true);
  });

  it('leaves public pages alone', () => {
    expect(isGatedClinicalPlace({ hostname: '1325.ai', pathname: '/' })).toBe(false);
    expect(isGatedClinicalPlace({ hostname: '1325.ai', pathname: '/directory' })).toBe(false);
    expect(isGatedClinicalPlace({ hostname: 'health.1325.ai', pathname: '/' })).toBe(false);
    expect(isGatedClinicalPlace({ hostname: '1325.ai', pathname: '/health/marketplace' })).toBe(false);
    expect(isGatedClinicalPlace({ hostname: '1325.ai', pathname: '/', search: '?access=abc' })).toBe(false);
  });

  it('is private while the clinical gate is on screen and stops screen recording for good', () => {
    const stop = vi.fn();
    whenPrivateClinicalScreenOpens(stop);
    expect(onPrivateClinicalScreen()).toBe(false);
    expect(stop).not.toHaveBeenCalled();
    const release = markPrivateClinicalScreen();
    expect(onPrivateClinicalScreen()).toBe(true);
    expect(stop).toHaveBeenCalledTimes(1);
    release(); release();
    expect(onPrivateClinicalScreen()).toBe(false);
    expect(privateClinicalTouched()).toBe(true);
  });
});

describe('Lovable preview and real patients', () => {
  it('recognises Lovable previews', () => {
    for (const host of [
      'id-preview--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app',
      'id-preview-6--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app',
      'preview--circulate-black-wealth-hub.lovable.app',
      'project--e4235560-3b6b-4780-b91c-854366c7682f-dev.lovable.app',
      'e4235560-3b6b-4780-b91c-854366c7682f.lovableproject.com',
      'live--e4235560-3b6b-4780-b91c-854366c7682f.acme.lovable.app',
    ]) expect(isLovablePreviewHost(host)).toBe(true);
  });

  it('does not mistake the live sites or the installed app for a preview', () => {
    for (const host of ['1325.ai', 'www.1325.ai', 'health.1325.ai', 'circulate-black-wealth-hub.lovable.app',
      'project--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app', 'localhost', '']) expect(isLovablePreviewHost(host)).toBe(false);
  });

  it('blocks the pilot screens in a preview when the clinic holds a real patient', () => {
    const preview = 'id-preview--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app';
    expect(previewRealPatientDecision(preview, null)).toBe('checking');
    expect(previewRealPatientDecision(preview, 1)).toBe('blocked');
    expect(previewRealPatientDecision(preview, 0)).toBe('open');
    expect(previewRealPatientDecision('health.1325.ai', 3)).toBe('open');
    expect(previewRealPatientDecision('health.1325.ai', null)).toBe('open');
  });
});
