// Apply the saved theme before first paint; ThemeProvider takes over after.
try {
  if (localStorage.getItem('construx.theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark'
    document.querySelector('meta[name="theme-color"]').setAttribute('content', '#060d1a')
  }
} catch (e) {}
