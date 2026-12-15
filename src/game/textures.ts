import Phaser from 'phaser';

function createCanvasTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
) {
  if (scene.textures.exists(key)) return;
  const canvasTex = scene.textures.createCanvas(key, width, height);
  if (!canvasTex) return;
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, width, height);
  draw(ctx, width, height);
  canvasTex.refresh();
}

function drawSoftLeafCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  baseColor: string,
  highlightColor: string,
  shadowColor: string
) {
  // Bottom shadow lobe
  ctx.fillStyle = shadowColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.18, rx * 1.02, ry * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();

  // Main body
  ctx.fillStyle = baseColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Upper sunlit crown
  ctx.fillStyle = highlightColor;
  ctx.beginPath();
  ctx.ellipse(cx - rx * 0.12, cy - ry * 0.22, rx * 0.72, ry * 0.58, -0.15, 0, Math.PI * 2);
  ctx.fill();
}

export function generateForestTextures(scene: Phaser.Scene) {
  // 1. Forest Backdrop (1280 x 720)
  createCanvasTexture(scene, 'forest-backdrop', 1280, 720, (ctx, w, h) => {
    // Atmospheric forest canopy mist sky
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 260);
    skyGrad.addColorStop(0, '#9fc0a4');
    skyGrad.addColorStop(0.45, '#6a9373');
    skyGrad.addColorStop(1, '#325a3c');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, 260);

    // Soft sunbeams filtering from upper left
    const beamGrad = ctx.createRadialGradient(260, 40, 20, 320, 120, 560);
    beamGrad.addColorStop(0, 'rgba(235, 248, 208, 0.35)');
    beamGrad.addColorStop(0.5, 'rgba(205, 232, 180, 0.12)');
    beamGrad.addColorStop(1, 'rgba(205, 232, 180, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, w, 460);

    // Distant pine ridge silhouettes (layered depth)
    const drawRidge = (baseY: number, color: string, step: number, amp: number, seed: number) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 290);
      for (let x = 0; x <= w + step; x += step) {
        const wave = Math.sin(x * 0.012 + seed) * 14 + Math.cos(x * 0.031 + seed) * 8;
        const spireH = amp + ((Math.sin(x * 0.17 + seed) + 1) * 0.5) * 26;
        ctx.lineTo(x, baseY + wave);
        ctx.lineTo(x + step * 0.5, baseY + wave - spireH);
      }
      ctx.lineTo(w, 290);
      ctx.closePath();
      ctx.fill();
    };

    drawRidge(170, '#4d7758', 22, 24, 1.1);
    drawRidge(205, '#355e41', 26, 32, 2.7);
    drawRidge(238, '#24472d', 30, 28, 4.3);

    // Forest floor gradient (rich mossy meadow)
    const groundGrad = ctx.createLinearGradient(0, 220, 0, h);
    groundGrad.addColorStop(0, '#2a4f2c');
    groundGrad.addColorStop(0.25, '#346131');
    groundGrad.addColorStop(0.65, '#2b5429');
    groundGrad.addColorStop(1, '#1c3b1c');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, 220, w, h - 220);

    // Winding dirt border patrol trail across mid-clearing
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-40, 465);
    ctx.bezierCurveTo(310, 410, 460, 520, 760, 470);
    ctx.bezierCurveTo(980, 435, 1140, 495, 1320, 445);
    ctx.lineWidth = 68;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(104, 88, 60, 0.36)';
    ctx.stroke();

    ctx.lineWidth = 34;
    ctx.strokeStyle = 'rgba(126, 108, 76, 0.34)';
    ctx.stroke();
    ctx.restore();

    // Dappled sunlight patches on forest floor
    const sunSpots = [
      [190, 340, 110, 36],
      [510, 385, 150, 44],
      [840, 330, 125, 38],
      [1080, 410, 135, 42],
      [340, 540, 165, 48],
      [720, 575, 140, 40],
      [1020, 595, 155, 45],
    ];
    for (const [sx, sy, rx, ry] of sunSpots) {
      const spot = ctx.createRadialGradient(sx, sy, 8, sx, sy, rx);
      spot.addColorStop(0, 'rgba(148, 198, 96, 0.25)');
      spot.addColorStop(0.65, 'rgba(116, 168, 74, 0.11)');
      spot.addColorStop(1, 'rgba(116, 168, 74, 0)');
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle ground texture specks & clover/pebble details
    for (let i = 0; i < 420; i++) {
      const gx = ((i * 197) % (w - 20)) + 10;
      const gy = 235 + ((i * 113) % (h - 245));
      ctx.fillStyle =
        i % 4 === 0
          ? 'rgba(130, 180, 90, 0.22)'
          : i % 4 === 1
            ? 'rgba(20, 45, 22, 0.28)'
            : i % 4 === 2
              ? 'rgba(84, 138, 62, 0.2)'
              : 'rgba(145, 128, 95, 0.16)';
      ctx.fillRect(gx, gy, 3 + (i % 4), 2);
    }

    // Distant Border Fence Line (wooden stakes + twin wire strands) along y ~ 248..258
    ctx.strokeStyle = 'rgba(42, 48, 40, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 244);
    ctx.lineTo(w, 244);
    ctx.moveTo(0, 254);
    ctx.lineTo(w, 254);
    ctx.stroke();

    for (let px = 45; px < w; px += 118) {
      // Post shadow
      ctx.fillStyle = 'rgba(12, 26, 14, 0.38)';
      ctx.fillRect(px + 2, 262, 12, 5);
      // Wooden post
      ctx.fillStyle = '#4e3e2d';
      ctx.fillRect(px, 232, 7, 32);
      ctx.fillStyle = '#6c5740';
      ctx.fillRect(px + 1, 232, 2, 32);
      // Subtle yellow border marker band on alternating posts
      if ((px / 118) % 2 < 1) {
        ctx.fillStyle = '#c29b38';
        ctx.fillRect(px, 238, 7, 4);
      }
    }
  });

  // 1b. Moonlit Night Forest Backdrop (1280 x 720)
  createCanvasTexture(scene, 'forest-backdrop-night', 1280, 720, (ctx, w, h) => {
    // Deep moonlit sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 260);
    skyGrad.addColorStop(0, '#07111c');
    skyGrad.addColorStop(0.5, '#0e1f2d');
    skyGrad.addColorStop(1, '#122724');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, 260);

    // Subtle stars in upper night sky
    for (let i = 0; i < 65; i++) {
      const sx = ((i * 239 + 41) % (w - 40)) + 20;
      const sy = ((i * 73 + 17) % 135) + 12;
      const alpha = 0.25 + ((i % 4) * 0.16);
      ctx.fillStyle = `rgba(220, 236, 255, ${alpha})`;
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1.5, i % 5 === 0 ? 2 : 1.5);
    }

    // Moon & moonlight halo (upper right clearing)
    const moonX = 960;
    const moonY = 74;
    const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 260);
    halo.addColorStop(0, 'rgba(214, 234, 255, 0.42)');
    halo.addColorStop(0.35, 'rgba(130, 175, 210, 0.14)');
    halo.addColorStop(1, 'rgba(130, 175, 210, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(moonX - 280, 0, 560, 340);

    ctx.fillStyle = '#e5f0ff';
    ctx.beginPath();
    ctx.arc(moonX, moonY, 22, 0, Math.PI * 2);
    ctx.fill();

    // Distant twilight pine ridge silhouettes
    const drawRidge = (baseY: number, color: string, step: number, amp: number, seed: number) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 290);
      for (let x = 0; x <= w + step; x += step) {
        const wave = Math.sin(x * 0.012 + seed) * 14 + Math.cos(x * 0.031 + seed) * 8;
        const spireH = amp + ((Math.sin(x * 0.17 + seed) + 1) * 0.5) * 26;
        ctx.lineTo(x, baseY + wave);
        ctx.lineTo(x + step * 0.5, baseY + wave - spireH);
      }
      ctx.lineTo(w, 290);
      ctx.closePath();
      ctx.fill();
    };

    drawRidge(170, '#132629', 22, 24, 1.1);
    drawRidge(205, '#0d1e1d', 26, 32, 2.7);
    drawRidge(238, '#081614', 30, 28, 4.3);

    // Moonlit night forest floor
    const groundGrad = ctx.createLinearGradient(0, 220, 0, h);
    groundGrad.addColorStop(0, '#0c1c17');
    groundGrad.addColorStop(0.3, '#10241b');
    groundGrad.addColorStop(0.7, '#0b1914');
    groundGrad.addColorStop(1, '#060f0b');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, 220, w, h - 220);

    // Faint moonlit trail
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-40, 465);
    ctx.bezierCurveTo(310, 410, 460, 520, 760, 470);
    ctx.bezierCurveTo(980, 435, 1140, 495, 1320, 445);
    ctx.lineWidth = 68;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(38, 48, 44, 0.42)';
    ctx.stroke();

    ctx.lineWidth = 34;
    ctx.strokeStyle = 'rgba(54, 66, 62, 0.36)';
    ctx.stroke();
    ctx.restore();

    // Subtle cool moonlight patches on ground
    const moonSpots = [
      [220, 355, 110, 34],
      [690, 385, 145, 40],
      [940, 440, 155, 44],
      [440, 555, 150, 42],
    ];
    for (const [sx, sy, rx, ry] of moonSpots) {
      const spot = ctx.createRadialGradient(sx, sy, 8, sx, sy, rx);
      spot.addColorStop(0, 'rgba(145, 190, 215, 0.14)');
      spot.addColorStop(1, 'rgba(145, 190, 215, 0)');
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant Border Fence Line in moonlight
    ctx.strokeStyle = 'rgba(20, 28, 28, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 244);
    ctx.lineTo(w, 244);
    ctx.moveTo(0, 254);
    ctx.lineTo(w, 254);
    ctx.stroke();

    for (let px = 45; px < w; px += 118) {
      ctx.fillStyle = '#1f1c18';
      ctx.fillRect(px, 232, 7, 32);
      if ((px / 118) % 2 < 1) {
        ctx.fillStyle = '#5c4b23';
        ctx.fillRect(px, 238, 7, 4);
      }
    }
  });

  // 2. Tall Pine Tree (170 x 320, anchor near bottom center x=85, y=305)
  createCanvasTexture(scene, 'tree-pine-tall', 170, 320, (ctx) => {
    // Ground shadow
    ctx.fillStyle = 'rgba(10, 22, 12, 0.38)';
    ctx.beginPath();
    ctx.ellipse(85, 305, 42, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    const trunkGrad = ctx.createLinearGradient(73, 0, 97, 0);
    trunkGrad.addColorStop(0, '#3a281c');
    trunkGrad.addColorStop(0.45, '#5b402d');
    trunkGrad.addColorStop(1, '#2b1d14');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(78, 72);
    ctx.lineTo(92, 72);
    ctx.lineTo(98, 306);
    ctx.lineTo(72, 306);
    ctx.closePath();
    ctx.fill();

    // 5 lush pine bough tiers
    const tiers = [
      { y: 235, w: 72, h: 64 },
      { y: 190, w: 62, h: 60 },
      { y: 145, w: 52, h: 56 },
      { y: 102, w: 40, h: 50 },
      { y: 64, w: 28, h: 46 },
    ];

    for (const tier of tiers) {
      // Deep shadow under-bough
      ctx.fillStyle = '#143319';
      ctx.beginPath();
      ctx.moveTo(85, tier.y - tier.h);
      ctx.quadraticCurveTo(85 - tier.w * 0.65, tier.y - tier.h * 0.2, 85 - tier.w, tier.y + 8);
      ctx.quadraticCurveTo(85, tier.y + 18, 85 + tier.w, tier.y + 8);
      ctx.quadraticCurveTo(85 + tier.w * 0.65, tier.y - tier.h * 0.2, 85, tier.y - tier.h);
      ctx.fill();

      // Main foliage bough
      ctx.fillStyle = '#255329';
      ctx.beginPath();
      ctx.moveTo(85, tier.y - tier.h);
      ctx.lineTo(85 - tier.w * 0.92, tier.y);
      ctx.quadraticCurveTo(85 - tier.w * 0.4, tier.y + 10, 85, tier.y + 4);
      ctx.quadraticCurveTo(85 + tier.w * 0.4, tier.y + 10, 85 + tier.w * 0.92, tier.y);
      ctx.closePath();
      ctx.fill();

      // Sunlit top-left pine needles
      ctx.fillStyle = '#3f7b3e';
      ctx.beginPath();
      ctx.moveTo(85, tier.y - tier.h);
      ctx.lineTo(85 - tier.w * 0.72, tier.y - 6);
      ctx.quadraticCurveTo(85 - tier.w * 0.2, tier.y - 2, 85 + tier.w * 0.28, tier.y - 10);
      ctx.closePath();
      ctx.fill();
    }
  });

  // 3. Broad Oak Tree (220 x 290, anchor x=110, y=276)
  createCanvasTexture(scene, 'tree-oak-broad', 220, 290, (ctx) => {
    // Ground shadow
    ctx.fillStyle = 'rgba(10, 22, 12, 0.4)';
    ctx.beginPath();
    ctx.ellipse(110, 276, 56, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk & root flare
    const trunkGrad = ctx.createLinearGradient(92, 0, 128, 0);
    trunkGrad.addColorStop(0, '#443224');
    trunkGrad.addColorStop(0.4, '#634935');
    trunkGrad.addColorStop(1, '#312319');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(96, 118);
    ctx.lineTo(124, 118);
    ctx.quadraticCurveTo(126, 238, 136, 276);
    ctx.lineTo(84, 276);
    ctx.quadraticCurveTo(94, 238, 96, 118);
    ctx.fill();

    // Branches
    ctx.strokeStyle = '#3d2d20';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(108, 138);
    ctx.lineTo(74, 102);
    ctx.moveTo(112, 135);
    ctx.lineTo(148, 100);
    ctx.stroke();

    // Multi-lobed lush canopy
    const lobes = [
      [72, 112, 46, 36],
      [148, 114, 46, 36],
      [54, 86, 40, 32],
      [164, 88, 42, 33],
      [110, 108, 52, 38],
      [84, 62, 44, 34],
      [138, 64, 42, 33],
      [110, 44, 46, 34],
    ];
    for (const [cx, cy, rx, ry] of lobes) {
      drawSoftLeafCluster(ctx, cx, cy, rx, ry, '#2d622b', '#4d8d41', '#1a3f1b');
    }
  });

  // 4. Slender Birch Tree (150 x 290, anchor x=75, y=276)
  createCanvasTexture(scene, 'tree-birch', 150, 290, (ctx) => {
    // Shadow
    ctx.fillStyle = 'rgba(10, 22, 12, 0.34)';
    ctx.beginPath();
    ctx.ellipse(75, 276, 34, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pale birch trunk
    const birchGrad = ctx.createLinearGradient(66, 0, 84, 0);
    birchGrad.addColorStop(0, '#cfd4c8');
    birchGrad.addColorStop(0.55, '#ebefe4');
    birchGrad.addColorStop(1, '#9ba394');
    ctx.fillStyle = birchGrad;
    ctx.beginPath();
    ctx.moveTo(69, 90);
    ctx.lineTo(81, 90);
    ctx.lineTo(85, 276);
    ctx.lineTo(65, 276);
    ctx.closePath();
    ctx.fill();

    // Bark horizontal marks
    ctx.fillStyle = '#3f453c';
    for (let y = 112; y < 268; y += 17) {
      const side = (y / 17) % 2 === 0 ? 67 : 74;
      ctx.fillRect(side, y, 7, 2.5);
    }

    // Airy crown
    const lobes = [
      [54, 96, 32, 26],
      [96, 98, 32, 26],
      [75, 84, 38, 30],
      [58, 62, 30, 25],
      [92, 64, 30, 25],
      [75, 44, 34, 28],
    ];
    for (const [cx, cy, rx, ry] of lobes) {
      drawSoftLeafCluster(ctx, cx, cy, rx, ry, '#4f8a3d', '#79b355', '#2c5927');
    }
  });

  // 5. Dense Forest Bush (160 x 106, anchor x=80, y=96)
  createCanvasTexture(scene, 'bush-dense', 160, 106, (ctx) => {
    ctx.fillStyle = 'rgba(10, 22, 12, 0.38)';
    ctx.beginPath();
    ctx.ellipse(80, 94, 68, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    const lobes = [
      [38, 66, 30, 24],
      [122, 66, 30, 24],
      [62, 54, 34, 28],
      [100, 54, 34, 28],
      [80, 42, 36, 30],
      [52, 74, 28, 20],
      [108, 74, 28, 20],
      [80, 68, 34, 24],
    ];
    for (const [cx, cy, rx, ry] of lobes) {
      drawSoftLeafCluster(ctx, cx, cy, rx, ry, '#2c612a', '#4d8e40', '#183a19');
    }
  });

  // 6. Wild Fern Cluster (120 x 82, anchor x=60, y=72)
  createCanvasTexture(scene, 'bush-fern', 120, 82, (ctx) => {
    ctx.fillStyle = 'rgba(10, 22, 12, 0.3)';
    ctx.beginPath();
    ctx.ellipse(60, 72, 46, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const fronds = [-1.15, -0.78, -0.4, 0, 0.4, 0.78, 1.15];
    fronds.forEach((angle, idx) => {
      ctx.save();
      ctx.translate(60, 72);
      ctx.rotate(angle);
      const len = idx === 3 ? 58 : 48 + (idx % 2) * 6;
      ctx.fillStyle = idx % 2 === 0 ? '#2f6b2c' : '#438538';
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(-14, -len * 0.55, 0, -len);
      ctx.quadraticCurveTo(14, -len * 0.55, 4, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#6da853';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(0, -len * 0.85);
      ctx.stroke();
      ctx.restore();
    });
  });

  // 7. Bramble Hedge Bush (136 x 92, anchor x=68, y=82)
  createCanvasTexture(scene, 'bush-bramble', 136, 92, (ctx) => {
    ctx.fillStyle = 'rgba(10, 22, 12, 0.35)';
    ctx.beginPath();
    ctx.ellipse(68, 82, 54, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const lobes = [
      [34, 58, 25, 20],
      [102, 58, 25, 20],
      [68, 44, 34, 26],
      [50, 62, 26, 20],
      [86, 62, 26, 20],
    ];
    for (const [cx, cy, rx, ry] of lobes) {
      drawSoftLeafCluster(ctx, cx, cy, rx, ry, '#275726', '#467d39', '#163416');
    }

    // Tiny subtle wild blossoms/berries
    const specks = [
      [42, 48],
      [65, 34],
      [88, 46],
      [56, 60],
      [94, 62],
    ];
    ctx.fillStyle = '#c85c5c';
    for (const [bx, by] of specks) {
      ctx.beginPath();
      ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 8. Grass Tuft A & B (60 x 44)
  createCanvasTexture(scene, 'grass-tuft-a', 60, 44, (ctx) => {
    const blades = [
      { x: 18, h: 24, lean: -10, color: '#2b5927' },
      { x: 24, h: 32, lean: -5, color: '#3f7a34' },
      { x: 30, h: 36, lean: 1, color: '#589b44' },
      { x: 36, h: 29, lean: 7, color: '#458438' },
      { x: 42, h: 22, lean: 11, color: '#2f6329' },
    ];
    for (const b of blades) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(b.x - 3, 40);
      ctx.quadraticCurveTo(b.x + b.lean * 0.4, 40 - b.h * 0.6, b.x + b.lean, 40 - b.h);
      ctx.quadraticCurveTo(b.x + b.lean * 0.4 + 3, 40 - b.h * 0.5, b.x + 3, 40);
      ctx.closePath();
      ctx.fill();
    }
  });

  createCanvasTexture(scene, 'grass-tuft-b', 64, 42, (ctx) => {
    const blades = [
      { x: 14, h: 18, lean: -8, color: '#32662b' },
      { x: 22, h: 28, lean: -3, color: '#4e8f3e' },
      { x: 31, h: 24, lean: 2, color: '#6cb054' },
      { x: 40, h: 30, lean: 5, color: '#478639' },
      { x: 48, h: 20, lean: 10, color: '#2b5826' },
    ];
    for (const b of blades) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.moveTo(b.x - 2.5, 38);
      ctx.quadraticCurveTo(b.x + b.lean * 0.4, 38 - b.h * 0.6, b.x + b.lean, 38 - b.h);
      ctx.quadraticCurveTo(b.x + b.lean * 0.4 + 2.5, 38 - b.h * 0.5, b.x + 2.5, 38);
      ctx.closePath();
      ctx.fill();
    }
  });

  // 9. Mossy Border Stone (68 x 44)
  createCanvasTexture(scene, 'rock-mossy', 68, 44, (ctx) => {
    ctx.fillStyle = 'rgba(10, 22, 12, 0.35)';
    ctx.beginPath();
    ctx.ellipse(34, 37, 28, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#535c56';
    ctx.beginPath();
    ctx.moveTo(10, 35);
    ctx.lineTo(14, 16);
    ctx.lineTo(31, 9);
    ctx.lineTo(52, 14);
    ctx.lineTo(58, 34);
    ctx.closePath();
    ctx.fill();

    // Moss cap
    ctx.fillStyle = '#477b39';
    ctx.beginPath();
    ctx.moveTo(15, 18);
    ctx.quadraticCurveTo(32, 6, 51, 15);
    ctx.quadraticCurveTo(34, 21, 15, 18);
    ctx.fill();
  });
}
