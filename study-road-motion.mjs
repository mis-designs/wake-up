// The controls and both canvases use coordinates on the original 1200 × 800 artwork.
export function animateStudyRoad(scene, signal) {
  if (!scene || signal.aborted) return;
  const road = scene.querySelector('.study-road-art');
  const reduced = matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)');
  let motionFrame = 0;
  let lastPaint = -100;
  let onScreen = false;
  const trees = [
    { selector: 'large', x: 585, y: 35, w: 118, h: 337, amplitude: 5.2, phase: 0 },
    { selector: 'small', x: 730, y: 7, w: 77, h: 164, amplitude: 3.2, phase: 1.65 }
  ];
  for (const tree of trees) {
    const canvas = scene.querySelector('[data-tree="' + tree.selector + '"]');
    Object.assign(canvas.style, {
      left: tree.x / 12 + '%', top: tree.y / 8 + '%',
      width: tree.w / 12 + '%', height: tree.h / 8 + '%'
    });
    canvas.width = tree.w; canvas.height = tree.h;
    tree.ctx = canvas.getContext('2d');
  }
  function paintWind(time) {
    for (const {ctx,x,y,w,h,amplitude,phase} of trees) {
      if (!ctx) continue;
      const wave = amplitude * (Math.sin(time / 1600 + phase) + .18 * Math.sin(time / 620 + phase));
      // The trunk stays rooted. Stretch only the narrow margins so the edge pixels meet the still photograph.
      for (let py = 0; py < h; py += 3) {
        const strip = Math.min(3, h - py);
        const shift = wave * Math.pow(1 - py / h, 1.55);
        const margin = 14;
        ctx.drawImage(road,x,y+py,margin,strip,0,py,margin+shift,strip);
        ctx.drawImage(road,x+margin,y+py,w-2*margin,strip,margin+shift,py,w-2*margin,strip);
        ctx.drawImage(road,x+w-margin,y+py,margin,strip,w-margin+shift,py,margin-shift,strip);
      }
    }
  }
  function tick(time) {
    if (time-lastPaint >= 40) { paintWind(time); lastPaint = time; }
    motionFrame = requestAnimationFrame(tick);
  }

  function syncMotion() {
    cancelAnimationFrame(motionFrame);
    const running = onScreen && !document.hidden && !reduced.matches &&
      !document.documentElement.hasAttribute('data-native-motion-paused') && road.complete && road.naturalWidth > 0;
    scene.toggleAttribute('data-road-moving', running);
    if (running) motionFrame = requestAnimationFrame(tick);
  }
  const visibility = new IntersectionObserver(([entry]) => {
    if (signal.aborted) return;
    onScreen = entry.isIntersecting;
    syncMotion();
  });
  const preferences = new MutationObserver(syncMotion);
  visibility.observe(scene);
  preferences.observe(document.documentElement, {attributes:true, attributeFilter:['data-native-motion-paused']});
  reduced.addEventListener('change', syncMotion, {signal});
  road.addEventListener('load', syncMotion, {signal});
  document.addEventListener('visibilitychange', syncMotion, {signal});
  signal.addEventListener('abort', () => {
    visibility.disconnect();
    preferences.disconnect();
    cancelAnimationFrame(motionFrame);
    scene.removeAttribute('data-road-moving');
  }, {once:true});
}
