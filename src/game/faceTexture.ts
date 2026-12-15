import Phaser from 'phaser';

export const DEFAULT_FACE_KEY = 'target-face-default';
export const CUSTOM_FACE_KEY = 'target-face-custom';

function drawMascotFace(ctx: CanvasRenderingContext2D, size: number) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 4;

  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  // Warm cartoon skin gradient
  const skinGrad = ctx.createRadialGradient(cx - 14, cy - 16, 10, cx, cy, r);
  skinGrad.addColorStop(0, '#f3c59a');
  skinGrad.addColorStop(0.7, '#dfa372');
  skinGrad.addColorStop(1, '#c38354');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, size, size);

  // Rosy cartoon cheeks
  ctx.fillStyle = 'rgba(220, 96, 86, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx - 26, cy + 12, 11, 7, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + 26, cy + 12, 11, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive eyebrows
  ctx.strokeStyle = '#36271d';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy - 18);
  ctx.quadraticCurveTo(cx - 19, cy - 25, cx - 8, cy - 16);
  ctx.moveTo(cx + 8, cy - 16);
  ctx.quadraticCurveTo(cx + 19, cy - 25, cx + 30, cy - 18);
  ctx.stroke();

  // Eyes (whites + pupils + catchlights)
  for (const offset of [-19, 19]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(cx + offset, cy - 4, 9.5, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e2421';
    ctx.beginPath();
    ctx.arc(cx + offset + 2, cy - 3, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + offset + 3.5, cy - 5.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Cartoon nose
  ctx.fillStyle = '#b97547';
  ctx.beginPath();
  ctx.ellipse(cx + 1, cy + 10, 5.5, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Playful smirk
  ctx.strokeStyle = '#42281c';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy + 25);
  ctx.quadraticCurveTo(cx + 2, cy + 36, cx + 19, cy + 22);
  ctx.stroke();

  ctx.restore();

  // Subtle rim outline
  ctx.strokeStyle = 'rgba(22, 30, 24, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
  ctx.stroke();
}

export function getDefaultMascotPreviewDataUrl(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawMascotFace(ctx, 128);
  return canvas.toDataURL('image/png');
}

export function generateDefaultMascotFaceTexture(scene: Phaser.Scene) {
  if (scene.textures.exists(DEFAULT_FACE_KEY)) return;
  const size = 128;
  const canvasTex = scene.textures.createCanvas(DEFAULT_FACE_KEY, size, size);
  if (!canvasTex) return;

  const ctx = canvasTex.getContext();
  drawMascotFace(ctx, size);
  canvasTex.refresh();
}

export function cropAndFormatFaceFile(file: File): Promise<string> {
  const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!validTypes.includes(file.type)) {
    return Promise.reject(new Error('Please choose a PNG, JPG, or WEBP image.'));
  }
  if (file.size > 10 * 1024 * 1024) {
    return Promise.reject(new Error('Image size must be under 10 MB.'));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('Invalid image data.'));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const size = 128;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas processing unavailable.'));
          return;
        }

        // Auto-crop centered square from source image
        const minSide = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - minSide) / 2;
        const sy = (img.naturalHeight - minSide) / 2;

        ctx.clearRect(0, 0, size, size);
        ctx.save();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
        ctx.clip();

        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        ctx.restore();

        // Crisp subtle frame ring
        ctx.strokeStyle = 'rgba(18, 28, 22, 0.5)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
        ctx.stroke();

        resolve(canvas.toDataURL('image/png'));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function applyCustomFaceToScene(
  scene: Phaser.Scene,
  dataUrl: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve(false);
    img.onload = () => {
      if (scene.textures.exists(CUSTOM_FACE_KEY)) {
        scene.textures.remove(CUSTOM_FACE_KEY);
      }
      const canvasTex = scene.textures.createCanvas(CUSTOM_FACE_KEY, 128, 128);
      if (!canvasTex) {
        resolve(false);
        return;
      }
      const ctx = canvasTex.getContext();
      ctx.clearRect(0, 0, 128, 128);
      ctx.drawImage(img, 0, 0, 128, 128);
      canvasTex.refresh();
      resolve(true);
    };
    img.src = dataUrl;
  });
}
