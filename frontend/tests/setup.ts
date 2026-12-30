import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";

// Give async waitFor/findBy queries room under parallel jsdom workers on Windows.
configure({ asyncUtilTimeout: 5000 });

beforeAll(async () => {
  await globalThis.__DAD_PRELOAD_ROUTES__?.();
}, 30000);

// Recharts ResponsiveContainer relies on ResizeObserver, which jsdom does not implement natively.
class ResizeObserverMock {
  public observe(): void {}
  public unobserve(): void {}
  public disconnect(): void {}
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
}

if (typeof window.matchMedia !== "function") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// jsdom leaves window.scrollTo unimplemented and logs noisy errors unless stubbed cleanly.
window.scrollTo = () => {};

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.classList.remove("dark");
  delete document.documentElement.dataset.theme;
  vi.restoreAllMocks();
});
