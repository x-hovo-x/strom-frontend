if (window.location.pathname.replace(/\/$/, '') === '/admin') {
  import('./game/admin.js');
} else {
  import('./game/app.js');
}