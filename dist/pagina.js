const openingActions = document.querySelector('#hero-actions');
const mobileBar = document.querySelector('.mobile-bar');

if ('IntersectionObserver' in window) {
  const actionsObserver = new IntersectionObserver(([entry]) => {
    if (!openingActions.offsetParent) {
      mobileBar.hidden = true;
      return;
    }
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

const hours = document.querySelector('.hours');
const statusLine = hours.querySelector('.live');
const days = Array.from(hours.querySelectorAll('[data-day]'));
const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Sao_Paulo',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function updateHours(now = new Date()) {
  const parts = Object.fromEntries(localTime.formatToParts(now).map(part => [part.type, part.value]));
  const dayIndex = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.weekday);
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  const today = days.find(row => Number(row.dataset.day) === dayIndex);
  const open = Boolean(today.dataset.opens) && minutes >= Number(today.dataset.opens) && minutes < Number(today.dataset.closes);
  for (const row of days) {
    if (row === today) row.setAttribute('aria-current', 'date');
    else row.removeAttribute('aria-current');
  }
  hours.classList.toggle('is-open', open);
  const label = 'Ao vivo · ' + (open ? 'Aberto agora' : 'Fechado agora');
  if (statusLine.textContent !== label) statusLine.textContent = label;
  statusLine.hidden = false;
}
updateHours();
setInterval(updateHours, 15000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateHours();
});

const starterVideo = document.querySelector('.starter video');
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const videoObserver = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) starterVideo.play().catch(() => {});
    else starterVideo.pause();
  }, { threshold: 0.25 });
  videoObserver.observe(starterVideo);
}

const menuPanels = document.querySelector('#menu-panels');
const previousCategory = document.querySelector('.menu-arrow.previous');
const nextCategory = document.querySelector('.menu-arrow.next');
const categoryCards = Array.from(menuPanels.querySelectorAll('.panel'));

function updateCategoryButtons() {
  const maximum = menuPanels.scrollWidth - menuPanels.clientWidth;
  previousCategory.hidden = maximum < 2;
  nextCategory.hidden = maximum < 2;
  previousCategory.disabled = menuPanels.scrollLeft < 2;
  nextCategory.disabled = menuPanels.scrollLeft >= maximum - 2;
}

function changeCategory(direction) {
  const gap = parseFloat(getComputedStyle(menuPanels).gap) || 0;
  const step = categoryCards[0].getBoundingClientRect().width + gap;
  const index = Math.round(menuPanels.scrollLeft / step);
  menuPanels.scrollTo({
    left: (index + direction) * step,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
  });
}

previousCategory.addEventListener('click', () => changeCategory(-1));
nextCategory.addEventListener('click', () => changeCategory(1));
menuPanels.addEventListener('scroll', updateCategoryButtons, { passive: true });
menuPanels.addEventListener('keydown', event => {
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    changeCategory(event.key === 'ArrowRight' ? 1 : -1);
  }
});
window.addEventListener('resize', updateCategoryButtons);
updateCategoryButtons();
