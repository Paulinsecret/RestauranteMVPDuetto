const openingActions = document.querySelector('#hero-actions');
const mobileBar = document.querySelector('.mobile-bar');

if ('IntersectionObserver' in window) {
  const actionsObserver = new IntersectionObserver(([entry]) => {
    mobileBar.hidden = entry.boundingClientRect.bottom > 0;
  });
  actionsObserver.observe(openingActions);

  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const motionObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('arrive');
          motionObserver.unobserve(entry.target);
        }
      }
    });
    document.querySelectorAll('.cutout, .spread > *, .record').forEach(element => motionObserver.observe(element));
  }
}
