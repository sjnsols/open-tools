// Runs in <head> so the page renders in the right language without a flash.
try {
  const saved = localStorage.getItem('sjn-labs-lang');
  document.documentElement.lang = saved || ((navigator.language || 'en').slice(0, 2) === 'fr' ? 'fr' : 'en');
} catch {
  // Storage blocked: keep the language in the markup.
}
