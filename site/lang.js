// Runs in <head> so the page renders in the right language without a flash.
// Links from sjnsols.com carry the visitor's language (?lang=fr), because each site keeps its own setting.
const asked = new URLSearchParams(location.search).get('lang');
let saved = asked === 'en' || asked === 'fr' ? asked : null;
try {
  if (saved) localStorage.setItem('sjn-labs-lang', saved);
  else saved = localStorage.getItem('sjn-labs-lang');
} catch {
  // Storage blocked: use the link's language, or the browser's.
}
document.documentElement.lang = saved || ((navigator.language || 'en').slice(0, 2) === 'fr' ? 'fr' : 'en');
