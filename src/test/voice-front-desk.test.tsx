import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import VoiceFrontDesk from '@/pages/health/workspace/VoiceFrontDesk';

const speech = { cancel: vi.fn(), speak: vi.fn(), getVoices: vi.fn() };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('speechSynthesis', speech);
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; constructor(text: string) { this.text = text; } });
  speech.getVoices.mockReturnValue([{ localService: true, lang: 'en-US' }]);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Voice Front Desk guided rehearsal', () => {
  it('starts silent, reviews the slot, confirms only on the button and resets', () => {
    render(<VoiceFrontDesk />);
    fireEvent.click(screen.getByRole('button', { name: 'Start sample call' }));
    expect(speech.speak).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /10:00 AM.*Unavailable/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /10:30 AM.*Available/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Please review');
    fireEvent.click(screen.getByRole('button', { name: 'Confirm practice appointment' }));
    expect(screen.getByRole('status')).toHaveTextContent('Nothing was booked and no text was sent');
    fireEvent.click(screen.getByRole('button', { name: 'Change practice appointment' }));
    fireEvent.click(screen.getByRole('button', { name: /2:00 PM.*Available/ }));
    expect(screen.getByRole('status')).toHaveTextContent('Please review');
    fireEvent.click(screen.getByRole('button', { name: 'Reset practice call' }));
    expect(screen.getByRole('button', { name: 'Start sample call' })).toBeEnabled();
  });
  it('uses opt-in local speech and cancels on stop, hide, and exit', () => {
    const page = render(<VoiceFrontDesk />);
    fireEvent.click(screen.getByRole('button', { name: 'Enable device voice' }));
    expect(speech.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start sample call' }));
    expect(speech.speak.mock.calls[0][0].text).toContain('Dr. John Atwater');
    speech.cancel.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Stop speech' }));
    expect(speech.cancel).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    fireEvent(document, new Event('visibilitychange'));
    expect(speech.cancel).toHaveBeenCalledTimes(2);
    page.unmount(); expect(speech.cancel).toHaveBeenCalledTimes(3);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });
  it('refuses remote voices while keeping the written flow usable', () => {
    speech.getVoices.mockReturnValue([{ localService: false, lang: 'en-US' }]);
    render(<VoiceFrontDesk />);
    fireEvent.click(screen.getByRole('button', { name: 'Enable device voice' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start sample call' }));
    expect(screen.getByRole('alert')).toHaveTextContent('device voice is unavailable');
    expect(speech.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /10:30 AM.*Available/ }));
    expect(screen.getByRole('button', { name: 'Confirm practice appointment' })).toBeEnabled();
  });
});