import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
const mock = vi.hoisted(() => ({ html: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: async () => ({ data: { token: 'test' }, error: null }) } } }));
vi.mock('mapbox-gl', () => {
  class Map { on() {} addControl() {} remove() {} }
  class Popup { setHTML(s: string) { mock.html(s); return this; } }
  class Marker { setLngLat() { return this; } setPopup() { return this; } addTo() { return this; } }
  return { default: { Map, Popup, Marker, NavigationControl: class {} } };
});
import BusinessLocationMap from '@/components/business-detail/BusinessLocationMap';
describe('business map popup safety', () => {
  it('shows stored listing fields as text without creating injected elements', async () => {
    const attack = '<img src=x onerror="alert(1)">';
    render(<BusinessLocationMap lat={41} lng={-87} businessName={attack} address={attack} city={attack} state={attack} />);
    await waitFor(() => expect(mock.html).toHaveBeenCalled());
    const content = document.createElement('div'); content.innerHTML = mock.html.mock.calls[0][0];
    expect(content.querySelector('img')).toBeNull();
    expect(content.querySelector('h3')?.textContent).toBe(attack);
    expect(content.querySelectorAll('p')[0].textContent).toBe(attack);
    expect(content.querySelectorAll('p')[1].textContent).toBe(`${attack}, ${attack}`);
  });
});
