document.getElementById('lang')?.addEventListener('click', () => {
  const root = document.documentElement;
  root.lang = root.lang === 'fr' ? 'en' : 'fr';
  try {
    localStorage.setItem('sjn-labs-lang', root.lang);
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
});
