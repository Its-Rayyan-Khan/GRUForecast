// Runs before the page is drawn, so the saved theme does not flash.
let theme = 'dark'
try {
  if (localStorage.getItem('theme') === 'light') theme = 'light'
} catch {
  // Storage can be blocked; dark is the default.
}
document.documentElement.dataset.theme = theme
