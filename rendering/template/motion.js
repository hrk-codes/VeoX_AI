(() => {
  const spec = JSON.parse(document.querySelector('#composition-data').textContent);
  const canvas = document.querySelector('#artboard');
  const main = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
  const blend = document.createElement('canvas');
  blend.width = spec.width;
  blend.height = spec.height;
  const secondary = blend.getContext('2d', {alpha: false, willReadFrequently: true});
  const scale = spec.width / 1920;
  const palette = {
    orbit: ['#0e181e', '#193944', '#4bc8b8', '#b5f6de', '#71b6ad'],
    spectrum: ['#261719', '#5a2b31', '#e86c60', '#ffb9a2', '#d9756b'],
    signal: ['#15182e', '#2c3563', '#728afa', '#cdd6ff', '#899aff'],
  };
  const clamp = n => Math.max(0, Math.min(1, n));
  const ease = n => { const x = clamp(n); return x * x * (3 - 2 * x); };

  function circle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  function background(ctx, colors, t) {
    const [deep, wash, , , stroke] = colors;
    ctx.fillStyle = deep;
    ctx.fillRect(0, 0, 1920, 1080);
    const x = 1410 + Math.sin(t * 1.1) * 88;
    const y = 505 + Math.cos(t * .7) * 53;
    const glow = ctx.createRadialGradient(x, y, 25, x, y, 900);
    glow.addColorStop(0, wash);
    glow.addColorStop(.48, wash + 'cf');
    glow.addColorStop(1, deep + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1920, 1080);
    ctx.lineWidth = 1;
    for (let line = 780; line <= 1920; line += 78) {
      ctx.strokeStyle = stroke + (line < 1170 ? '09' : '14');
      ctx.beginPath(); ctx.moveTo(line, 0); ctx.lineTo(line, 1080); ctx.stroke();
    }
    const horizontal = ctx.createLinearGradient(820, 0, 1920, 0);
    horizontal.addColorStop(0, stroke + '00');
    horizontal.addColorStop(1, stroke + '18');
    ctx.strokeStyle = horizontal;
    for (let line = 30; line <= 1080; line += 78) {
      ctx.beginPath(); ctx.moveTo(820, line); ctx.lineTo(1920, line); ctx.stroke();
    }
  }

  function spectrum(ctx, colors, t) {
    const [, wash, spot, accent] = colors;
    [236, 329, 445, 360, 478, 380, 260, 207].forEach((size, index) => {
      const x = -279 + index * 73;
      const height = size * (.72 + .25 * Math.sin(t * 2.2 + index * .86));
      const top = -height / 2 + Math.sin(t * 1.7 + index) * 32;
      const color = ctx.createLinearGradient(0, top, 0, top + height);
      color.addColorStop(0, accent);
      color.addColorStop(.45, spot);
      color.addColorStop(1, wash);
      ctx.fillStyle = color;
      ctx.strokeStyle = accent + 'a0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(x, top, 57, height, 7);
      ctx.fill();
      ctx.stroke();
    });
  }

  function orbit(ctx, colors, t, square) {
    const [deep, wash, spot, accent, stroke] = colors;
    ctx.lineWidth = 2;
    ctx.strokeStyle = stroke + 'b5';
    for (const radius of [262, 218, 176, 134]) {
      ctx.beginPath();
      if (square) ctx.roundRect(-radius * .79, -radius * .79, radius * 1.58, radius * 1.58, radius * .31);
      else ctx.ellipse(0, 0, radius, radius * .92, 0, 0, 2 * Math.PI);
      ctx.stroke();
    }
    ctx.strokeStyle = stroke + '68';
    ctx.beginPath();
    ctx.moveTo(-273, 0); ctx.lineTo(273, 0); ctx.moveTo(0, -273); ctx.lineTo(0, 273); ctx.stroke();
    const radius = square ? 92 : 148;
    circle(ctx, 0, 0, radius);
    const material = ctx.createRadialGradient(-45, -52, 2, 0, 0, radius);
    material.addColorStop(0, accent);
    material.addColorStop(.29, spot);
    material.addColorStop(.67, wash);
    material.addColorStop(1, deep);
    ctx.fillStyle = square ? wash : material;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.stroke();
    if (square) {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      const offset = Math.sin(t * 1.7) * 5;
      for (let y = -radius - 10; y < radius + 10; y += 10) {
        ctx.beginPath(); ctx.moveTo(-radius, y + offset); ctx.lineTo(radius, y + offset); ctx.stroke();
      }
      ctx.restore();
    }
    const count = square ? 4 : 5;
    const travel = square ? 149 : 229;
    for (let dot = 0; dot < count; dot++) {
      const angle = t * (square ? 1.35 : .95) + dot * Math.PI * 2 / count;
      const x = Math.cos(angle) * travel;
      const y = Math.sin(angle) * travel;
      circle(ctx, x, y, 13);
      ctx.fillStyle = spot + '33'; ctx.fill();
      circle(ctx, x, y, 6.5);
      ctx.fillStyle = accent; ctx.fill();
    }
  }

  function drawScene(ctx, scene, frame) {
    const local = (frame - scene.startFrame) / spec.fps;
    const colors = palette[scene.style];
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    background(ctx, colors, local);
    ctx.save();
    ctx.translate(1370, 512 + Math.sin(local * 1.7) * 17);
    ctx.rotate((scene.style === 'spectrum' ? -.1 + local * .055 : local * .19));
    if (scene.style === 'spectrum') spectrum(ctx, colors, local);
    else orbit(ctx, colors, local, scene.style === 'signal');
    ctx.restore();
  }

  function titles(scene, index, frame) {
    const elapsed = frame - scene.startFrame;
    const intro = ease((elapsed + 3) / 22);
    const incoming = index === 0 ? 1 : ease((elapsed - 6) / 13);
    const outgoing = index === spec.scenes.length - 1 ? 1 : 1 - ease((frame - scene.endFrame + 8) / 10);
    main.save();
    main.setTransform(scale, 0, 0, scale, 0, 0);
    main.globalAlpha = (.22 + .78 * intro) * incoming * outgoing;
    main.textBaseline = 'top';
    main.fillStyle = palette[scene.style][3];
    main.font = '700 23px "Segoe UI", Arial';
    main.letterSpacing = '5px';
    main.fillText(scene.label, 112, 313 + (1 - intro) * 21, 745);
    main.font = '800 119px "Segoe UI", Arial';
    main.letterSpacing = '-8px';
    main.fillStyle = '#f2f4ed';
    scene.title.split('\n').forEach((line, n) => {
      main.fillText(line, 105, 364 + n * 116 + (1 - intro) * 73, 955);
    });
    main.font = '400 33px "Segoe UI", Arial';
    main.letterSpacing = '0px';
    main.fillStyle = '#dfe9e5';
    main.fillText(scene.caption, 112, 642 + (1 - intro) * 32, 930);
    main.restore();
  }

  function footer(frame) {
    main.save();
    main.setTransform(scale, 0, 0, scale, 0, 0);
    main.font = '20px Consolas, monospace';
    main.textBaseline = 'middle';
    main.letterSpacing = '2px';
    main.fillStyle = '#f1f3ec';
    main.fillText('VEOX AI / MOTION STUDY', 112, 998);
    main.textAlign = 'right';
    main.fillText(String(frame + 1).padStart(3, '0') + ' / ' + String(spec.frames).padStart(3, '0'), 1808, 998);
    main.fillStyle = '#ffffff39';
    main.fillRect(432, 997, 1200, 3);
    main.fillStyle = '#e7f9ec';
    main.fillRect(432, 997, 1200 * frame / (spec.frames - 1), 3);
    main.restore();
  }

  function paint(time) {
    const frame = Math.max(0, Math.min(spec.frames - 1, Math.round(time * spec.fps)));
    const index = spec.scenes.findLastIndex(scene => scene.startFrame <= frame);
    const scene = spec.scenes[index];
    const progress = index === 0 ? 1 : ease((frame - scene.startFrame) / spec.transitionFrames);
    if (progress < 1) {
      drawScene(main, spec.scenes[index - 1], frame);
      drawScene(secondary, scene, frame);
      main.save();
      main.setTransform(1, 0, 0, 1, 0, 0);
      main.globalAlpha = progress;
      main.drawImage(blend, 0, 0);
      main.restore();
      titles(spec.scenes[index - 1], index - 1, frame);
    } else {
      drawScene(main, scene, frame);
    }
    titles(scene, index, frame);
    footer(frame);
    document.documentElement.dataset.paintedFrame = String(frame);
  }

  window.__HF_RENDER_CAPTURE_MODE = true;
  window.__HF_EXPORT_RENDER_SEEK_CONFIG = {fps: spec.fps, fpsSource: 'render-options'};
  window.addEventListener('hf-seek', event => paint(event.detail.time));
  paint(0);
})();
