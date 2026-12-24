(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Smooth scrolling + active nav item ---------- */

  const nav = document.querySelector('.side-nav');
  // Project pages link back to index.html#…, so there this list is empty.
  const sections = [...nav.querySelectorAll('.side-nav__links a[href^="#"]')].map((link) => ({
    link,
    target: document.querySelector(link.hash),
  }));

  // On small screens the nav is a bar across the top, so stop below it.
  const navOffset = () =>
    window.innerWidth < 800 ? nav.offsetHeight : 0;

  const scrollPositionOf = (target) => {
    const top = target.getBoundingClientRect().top + window.scrollY - navOffset();
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return Math.max(0, Math.min(top, max));
  };

  const setActive = (active) => {
    for (const { link } of sections) {
      if (link === active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };

  let animation = null;

  const updateActive = () => {
    if (animation || !sections.length) return; // the clicked item is already highlighted
    let active = sections[0].link;
    for (let i = 1; i < sections.length; i++) {
      const previous = scrollPositionOf(sections[i - 1].target);
      const current = scrollPositionOf(sections[i].target);
      // Wait until the section is well into view, or the page can't go further.
      const top = sections[i].target.getBoundingClientRect().top + window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const inView = Math.min(top - window.innerHeight * 0.75, max - 1);
      if (window.scrollY >= Math.max((previous + current) / 2, inView)) active = sections[i].link;
    }
    setActive(active);
  };

  const stopScroll = () => {
    if (!animation) return;
    cancelAnimationFrame(animation);
    animation = null;
    updateActive();
  };

  const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

  const scrollToY = (to) => {
    cancelAnimationFrame(animation);
    animation = null;
    const from = window.scrollY;
    const distance = to - from;
    if (reducedMotion.matches || Math.abs(distance) < 1) {
      window.scrollTo(0, to);
      return;
    }
    // Longer trips take longer, within limits.
    const duration = Math.min(1400, 700 + Math.abs(distance) * 0.35);
    let start = null;
    const step = (now) => {
      start ??= now;
      const t = Math.min(1, (now - start) / duration);
      window.scrollTo(0, from + distance * easeInOut(t));
      if (t < 1) animation = requestAnimationFrame(step);
      else stopScroll();
    };
    animation = requestAnimationFrame(step);
  };

  const goToOnClick = (clicked, { link, target }) =>
    clicked.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      history.replaceState(null, '', link.hash);
      target.focus({ preventScroll: true });
      setActive(link);
      scrollToY(scrollPositionOf(target));
    });

  for (const section of sections) goToOnClick(section.link, section);
  const name = nav.querySelector('.side-nav__name a[href^="#"]');
  if (name && sections.length) goToOnClick(name, sections[0]);

  // Arriving from a project page: line up with the section, and again once the
  // fonts are in. Back and reload keep the browser's own restored position.
  const arrival = sections.find(({ link }) => link.hash === location.hash);
  const [entry] = performance.getEntriesByType('navigation');
  if (arrival && entry?.type === 'navigate') {
    let moved = false;
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      window.addEventListener(type, () => { moved = true; }, { passive: true, once: true });
    }
    const align = () => { if (!moved) window.scrollTo(0, scrollPositionOf(arrival.target)); };
    align();
    window.addEventListener('load', align);
    document.fonts?.ready.then(align);
  }

  // The visitor always wins: any manual scroll cancels the animation.
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(type, stopScroll, { passive: true });
  }
  window.addEventListener('scroll', updateActive, { passive: true });
  window.addEventListener('resize', updateActive);
  updateActive();

  /* ---------- Entrance effects ---------- */

  const revealer = new IntersectionObserver((entries) => {
    entries
      .filter((entry) => entry.isIntersecting)
      .forEach((entry, i) => {
        entry.target.style.setProperty('--delay', `${i * 110}ms`);
        entry.target.classList.add('is-visible');
        revealer.unobserve(entry.target);
      });
  }, { threshold: 0.05 });
  document.querySelectorAll('[data-reveal]').forEach((el) => revealer.observe(el));

  // Diagrams play once, when most of the drawing is in view, then hold.
  const diagramObserver = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.add('is-playing');
      diagramObserver.unobserve(target);
    }
  }, { threshold: 0.6 });
  document.querySelectorAll('.diagram').forEach((diagram) => diagramObserver.observe(diagram));

  /* ---------- Lazy media ---------- */

  document.querySelectorAll('.project__media img, .study img').forEach((img) => {
    let retries = 3;
    // Fade in once the image is ready to paint, not just downloaded.
    const show = () =>
      img.decode().catch(() => {}).then(() => img.classList.add('is-loaded'));
    // A dropped connection would leave a blank tile, so try again.
    const retry = () => {
      if (retries-- > 0) setTimeout(() => { img.src = img.src; }, 600);
      else img.classList.add('is-loaded'); // give up: show the alt text
    };
    img.addEventListener('load', show);
    img.addEventListener('error', retry);
    if (img.complete && img.currentSrc) (img.naturalWidth ? show : retry)();
  });

  // Videos download when they get close, and only play while on screen.
  const videoObserver = new IntersectionObserver((entries) => {
    for (const { target: video, isIntersecting } of entries) {
      if (isIntersecting && !reducedMotion.matches) {
        if (!video.src) video.src = video.dataset.src;
        video.play().catch(() => {}); // autoplay blocked: the poster stays visible
      } else {
        video.pause();
      }
    }
  }, { rootMargin: '200px' });
  document.querySelectorAll('video[data-src]').forEach((video) => {
    video.addEventListener('playing', () => video.classList.add('is-playing'), { once: true });
    videoObserver.observe(video);
  });

  /* ---------- Previous / Next project ---------- */

  // Follows the side panel's order, wrapping around at either end. A project
  // without a page yet has no href there, so its button has nowhere to go.
  const projects = [...nav.querySelectorAll('.side-nav__projects a')];
  const here = projects.findIndex((link) => link.getAttribute('aria-current') === 'page');
  document.querySelectorAll('.project-nav a').forEach((button) => {
    const step = button.rel === 'next' ? 1 : -1;
    const href = projects.at((here + step) % projects.length)?.getAttribute('href');
    if (href) button.href = href;
  });

  /* ---------- Slideshows ---------- */

  const SLIDE_TIME = 3000; // each image and caption, including its transition

  document.querySelectorAll('.slideshow').forEach((slideshow) => {
    const stacks = ['images', 'captions', 'number'].map(
      (part) => [...slideshow.querySelector(`.slideshow__${part}`).children]);
    const [images] = stacks;
    let current = 0;
    let onScreen = false;

    // The countdown is the clock: when the wedge runs out, the slide changes.
    const countdown = slideshow.querySelector('.wedge')
      .animate({ strokeDashoffset: [2, 1] }, { duration: SLIDE_TIME, fill: 'forwards' });
    countdown.pause();

    const advance = () => {
      const next = (current + 1) % images.length;
      // On a slow connection, hold the current slide until the next is ready.
      if (!images[next].querySelector('img').classList.contains('is-loaded')) {
        setTimeout(advance, 200);
        return;
      }
      for (const slides of stacks) {
        slides.forEach((slide, i) => {
          slide.classList.toggle('is-leaving', i === current);
          slide.classList.toggle('is-active', i === next);
        });
      }
      current = next;
      countdown.currentTime = 0;
      if (onScreen) countdown.play();
      else countdown.pause();
    };
    countdown.onfinish = advance;

    // Pauses off screen, so visitors start at the beginning.
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (countdown.playState === 'finished') return; // waiting on an image
      if (onScreen) countdown.play();
      else countdown.pause();
    }, { threshold: 0.4 }).observe(slideshow);
  });
})();
