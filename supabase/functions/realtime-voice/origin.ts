const TRUSTED_ORIGINS = new Set([
  'https://1325.ai', 'https://www.1325.ai', 'https://health.1325.ai',
  'https://circulate-black-wealth-hub.lovable.app',
  'https://id-preview--e4235560-3b6b-4780-b91c-854366c7682f.lovable.app',
  'capacitor://localhost', 'http://localhost', 'https://localhost',
  'http://localhost:8080', 'http://localhost:5173',
]);

export const isTrustedVoiceOrigin = (origin: string | null): boolean =>
  origin !== null && TRUSTED_ORIGINS.has(origin);