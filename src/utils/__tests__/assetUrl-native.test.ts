import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { assetUrl } from '../assetUrl';

const CDN = '/__l5e/assets-v1/abc/meet-kayla-stream.mp4';

describe('assetUrl inside the iPhone/iPad app', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('points uploaded videos at the live site when the app runs from capacitor://', () => {
    vi.stubGlobal('location', { protocol: 'capacitor:', hostname: 'localhost' });
    expect(assetUrl(CDN)).toBe(`https://1325.ai${CDN}`);
  });

  it('points uploaded media at the live site in Android bundled mode', () => {
    vi.stubGlobal('location', { protocol: 'https:', hostname: 'localhost' });
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true });
    expect(assetUrl(CDN)).toBe(`https://1325.ai${CDN}`);
  });

  it('leaves the website address unchanged in a normal browser', () => {
    expect(assetUrl(CDN)).toBe(CDN);
  });
});

// Every <video>/<source> fed from an uploaded file must go through assetUrl
// (directly or via TapToPlayVideo / ClinicalVideo), otherwise it shows a black box in the app.
describe('video sources use assetUrl', () => {
  const files: string[] = [];
  const walk = (d: string) => readdirSync(d).forEach((n) => {
    const p = join(d, n);
    if (statSync(p).isDirectory()) { if (n !== '__tests__') walk(p); }
    else if (p.endsWith('.tsx')) files.push(p);
  });
  walk(join(process.cwd(), 'src'));

  it('no raw uploaded-file address is placed directly on a video tag', () => {
    const bad = files.filter((f) => /<(video|source)[^>]*\ssrc=\{\w+\.url\}/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});

describe('standalone media pages work inside the app', () => {
  const dir = join(process.cwd(), 'public');
  const pages = readdirSync(dir).filter((n) => n.endsWith('.html'));

  function runMediaScript(name: string, protocol: 'capacitor:' | 'https:', native: boolean) {
    const html = readFileSync(join(dir, name), 'utf8');
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
      .map((match) => match[1])
      .filter((script) => script.includes('/__l5e/') && script.includes('setAttribute'));
    expect(scripts, `${name} has one media rewrite script`).toHaveLength(1);

    const attributes: Record<string, string> = { src: CDN };
    const element = {
      getAttribute: (key: string) => attributes[key] ?? null,
      setAttribute: (key: string, value: string) => { attributes[key] = value; },
    };
    const player = { load: vi.fn() };
    const document = {
      querySelectorAll: (selector: string) => selector.includes('[src^=') ? [element] : [player],
    };
    const location = { protocol, hostname: 'localhost' };
    const window = { Capacitor: { isNativePlatform: () => native } };
    new Function('location', 'document', 'window', scripts[0])(location, document, window);
    return { attributes, player };
  }

  it('every uploaded-media page rewrites real media addresses on iPhone and Android, but not the public website', () => {
    const mediaPages = pages.filter((name) => /["'(]\/__l5e\//.test(readFileSync(join(dir, name), 'utf8')));
    expect(mediaPages.length).toBeGreaterThan(20);
    for (const name of mediaPages) {
      const ios = runMediaScript(name, 'capacitor:', true);
      expect(ios.attributes.src, `${name} on iPhone`).toBe(`https://1325.ai${CDN}`);
      expect(ios.player.load).toHaveBeenCalledOnce();

      const android = runMediaScript(name, 'https:', true);
      expect(android.attributes.src, `${name} on Android`).toBe(`https://1325.ai${CDN}`);

      const web = runMediaScript(name, 'https:', false);
      expect(web.attributes.src, `${name} on public website`).toBe(CDN);
      expect(web.player.load).not.toHaveBeenCalled();
    }
  });
});
