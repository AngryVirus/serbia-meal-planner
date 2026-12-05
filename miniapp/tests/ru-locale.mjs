// The tests check the Russian interface. Fix the browser language before the app modules load,
// so the result does not depend on the machine's locale (the CI runner reports en-US).
try {
  Object.defineProperty(globalThis, 'navigator', { value: { language: 'ru-RU', languages: ['ru-RU'] }, configurable: true });
} catch {
  // Runtime without a configurable navigator: nothing to override.
}
