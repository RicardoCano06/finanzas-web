(function () {
  try {
    var theme = localStorage.getItem('finanzas_theme');
    if (theme !== 'light' && theme !== 'dark' && theme !== 'rosa') theme = 'dark';
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? '#F7F6F2' : theme === 'rosa' ? '#FAF5F6' : '#0A0B0D');
  } catch (e) {
    document.documentElement.dataset.theme = 'dark';
  }
})();
