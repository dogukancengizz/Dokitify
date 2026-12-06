// Apply the saved appearance before the page renders to prevent a theme flash.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('dokitify.settings') || '{}');
    var r = document.documentElement;
    if (s.theme === 'light' || s.theme === 'dark') r.setAttribute('data-theme', s.theme);
    if (s.contrast) r.setAttribute('data-contrast', s.contrast);
    if (s.density) r.setAttribute('data-density', s.density);
    if (s.radius) r.setAttribute('data-radius', s.radius);
    if (s.motion) r.setAttribute('data-motion', s.motion);
  } catch (e) { /* use defaults */ }
})();
