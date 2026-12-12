(function () {
  try {
    var theme = localStorage.getItem('finanzas_theme');
    if (theme !== 'light' && theme !== 'dark') theme = 'dark';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#F7F6F2' : '#0A0B0D');
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
