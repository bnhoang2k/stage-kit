// Fixture for the probe tests: the same page as two-views, but its stage is created after an await,
// so `window.__stage` does not exist when the probe walk first runs.
export {};
const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve())); // motion-kit:not-motion
for (let i = 0; i < 10; i++) await frame();
await import("./two-views.js");
