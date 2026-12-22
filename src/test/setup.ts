/**
 * Test setup file
 * Runs before all tests
 */

import { expect, afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { SAMPLE_VISITS as SERVER_SAMPLE_VISITS } from '../../supabase/functions/health-kayla-notes/sample-visits';
import { primeSampleVisits } from '@/pages/health/workspace/sample-visits';
import { CLINICAL_PREVIEW_FIXTURES } from '../../supabase/functions/_shared/clinical-preview-fixtures';
import { primeClinicalPack } from '@/pages/health/workspace/private-store';

// The app carries no sample visit wording; tests receive it the way an approved viewer does.
primeSampleVisits(SERVER_SAMPLE_VISITS);
primeClinicalPack(CLINICAL_PREVIEW_FIXTURES);

// Cleanup after each test
afterEach(() => {
  cleanup();
});

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock IntersectionObserver
global.IntersectionObserver = class IntersectionObserver {
  constructor() {}
  disconnect() {}
  observe() {}
  takeRecords() {
    return [];
  }
  unobserve() {}
} as any;

// Mock ResizeObserver
global.ResizeObserver = class ResizeObserver {
  constructor() {}
  disconnect() {}
  observe() {}
  unobserve() {}
} as any;
