const assetFolder = '/assets/christmas/';
const sleighArt = `
  <div class="christmas-sleigh-art">
    <div class="christmas-sleigh-trail" aria-hidden="true">
      <span></span><span></span><span></span><span></span>
    </div>
    <img class="christmas-sleigh-deer" src="${assetFolder}deer.png" alt="">
    <svg class="christmas-reins" viewBox="0 0 100 46">
      <path d="M13.5 19 Q40 28 65 19" fill="none" stroke="#ab6646" stroke-width="1.05" stroke-linecap="round"/>
    </svg>
    <img class="christmas-sleigh-santa" src="${assetFolder}santa-sleigh.png" alt="">
  </div>`;
const randomBetween = (min, max) => min + Math.random() * (max - min);

export function mountChristmasEffects(layer, compact) {
  const snowCount = compact ? 30 : 52;
  const decorations = compact
    ? ['tree', 'tree', 'deer', 'deer', 'gift', 'sparkles']
    : ['tree', 'tree', 'tree', 'tree', 'deer', 'deer', 'gift', 'gift', 'sparkles', 'sparkles'];
  const particles = document.createDocumentFragment();
  for (let i = 0; i < snowCount + decorations.length; i++) {
    const snow = i < snowCount;
    const kind = snow ? (i % 4 === 0 ? 'snowflake' : 'snow-dot') : decorations[i - snowCount];
    const particle = document.createElement(kind === 'snow-dot' ? 'span' : 'img');
    const duration = snow ? randomBetween(9, 18) : randomBetween(8, 15);
    const size = kind === 'snow-dot' ? randomBetween(3, 8)
      : snow || kind === 'sparkles' ? randomBetween(10, 20) : randomBetween(20, 34);
    particle.className = `christmas-particle christmas-${kind}`;
    if (particle instanceof HTMLImageElement) {
      particle.src = `${assetFolder}${kind}.png`;
      particle.alt = '';
    }
    particle.style.left = `${randomBetween(0, 100)}%`;
    particle.style.setProperty('--size', `${size}px`);
    particle.style.setProperty('--drift', `${randomBetween(-46, 46)}px`);
    particle.style.setProperty('--spin', `${randomBetween(-115, 115)}deg`);
    particle.style.setProperty('--duration', `${duration}s`);
    particle.style.setProperty('--delay', `${-Math.random() * duration}s`);
    particles.appendChild(particle);
  }
  layer.appendChild(particles);

  const sleigh = document.createElement('div');
  sleigh.className = 'christmas-sleigh';
  sleigh.setAttribute('aria-hidden', 'true');
  sleigh.innerHTML = sleighArt;
  layer.after(sleigh);

  let maxX;
  let maxY;
  function measure() {
    maxX = Math.max(0, layer.clientWidth - sleigh.offsetWidth);
    maxY = Math.max(0, layer.clientHeight - sleigh.offsetHeight);
  }
  measure();
  const resize = new ResizeObserver(measure);
  resize.observe(layer);
  resize.observe(sleigh);

  let x = maxX * .3;
  let y = maxY * .12;
  let directionX = Math.random() < .5 ? -1 : 1;
  let directionY = 1;
  let angle = randomBetween(.4, .85);
  let lastTime = performance.now();
  let frame;
  const speed = compact ? 145 : 185;

  function move(time) {
    // Limit the step after a background tab becomes visible.
    const elapsed = Math.min(Math.max(0, time - lastTime) / 1000, .05);
    lastTime = time;
    x += directionX * Math.cos(angle) * speed * elapsed;
    y += directionY * Math.sin(angle) * speed * elapsed;
    const hitX = maxX > 0 && (directionX < 0 ? x <= 0 : x >= maxX);
    const hitY = maxY > 0 && (directionY < 0 ? y <= 0 : y >= maxY);
    if (hitX) directionX *= -1;
    if (hitY) directionY *= -1;
    if (hitX || hitY) angle = randomBetween(.4, .85);
    x = Math.max(0, Math.min(maxX, x));
    y = Math.max(0, Math.min(maxY, y));
    const facing = directionX < 0 ? 'left' : 'right';
    if (sleigh.dataset.direction !== facing) sleigh.dataset.direction = facing;
    sleigh.style.transform = `translate(${x}px, ${y}px)`;
    frame = requestAnimationFrame(move);
  }

  move(lastTime);
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    sleigh.remove();
  };
}
