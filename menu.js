// Menu burger des barres du haut : sur petit écran, les liens et réglages passent dans un panneau.
(function () {
  document.querySelectorAll('[data-menu]').forEach(function (btn) {
    var host = btn.closest('header'), panel = document.getElementById(btn.getAttribute('aria-controls'));
    if (!host || !panel) return;
    function set(open) { host.classList.toggle('menu-open', open); btn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
    btn.addEventListener('click', function (e) { e.stopPropagation(); set(!host.classList.contains('menu-open')); });
    panel.addEventListener('click', function (e) { if (e.target.closest('a, button')) setTimeout(function () { set(false); }, 0); });
    document.addEventListener('click', function (e) { if (!host.contains(e.target)) set(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && host.classList.contains('menu-open')) { set(false); btn.focus(); } });
    addEventListener('resize', function () { if (getComputedStyle(btn).display === 'none') set(false); });
  });
})();

// Boutons « Dakar » : la caméra s'envole vers le monument (ville 3D)
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-visit]');
  if (b && window.World && World.visit) World.visit(b.getAttribute('data-visit'));
});
