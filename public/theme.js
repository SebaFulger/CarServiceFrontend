// Runs before the first paint, so a dark screen never flashes white. It is a file and not an inline
// script because the content security policy will refuse inline scripts.
(function () {
  var choice = null;
  try {
    choice = localStorage.getItem('carservice.theme');
  } catch {
    // Storage can be blocked. The device decides then.
  }
  var dark =
    choice === 'dark' || (choice !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
