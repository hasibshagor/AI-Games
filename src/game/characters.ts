import Phaser from 'phaser';
import { getDefaultMascotPreviewDataUrl } from './faceTexture';

export type CharacterId = 'ranger' | string;

export interface CharacterDefinition {
  id: string;
  name: string;
  description: string;
  kind: 'procedural' | 'sprite';
  spriteUrl?: string;
  textureKey?: string;
  /** Normalized Y split (0 = top of sprite, 1 = bottom) separating Head (+3) from Body (+1). */
  headSplitRatio?: number;
  /** Target visual height in game pixels at scale 1.0 */
  displayHeight?: number;
}

export const DEFAULT_CHARACTER_ID = 'ranger';

export const CHARACTER_ROSTER: CharacterDefinition[] = [
  {
    id: 'ranger',
    name: 'Forest Ranger',
    description: 'Animated scout with customizable face',
    kind: 'procedural',
  },
  {
    id: 'blue-sari-traveler',
    name: 'Blue Sari Traveler',
    description: 'Blue sari, glasses, red trim & yellow shoes',
    kind: 'sprite',
    spriteUrl: '/assets/aistudio/maxresdefault-Photoroom_d9142160.png',
    textureKey: 'char-sprite-blue-sari',
    headSplitRatio: 0.418,
    displayHeight: 102,
  },
];

export function getCharacterById(id: string): CharacterDefinition {
  return CHARACTER_ROSTER.find((c) => c.id === id) ?? CHARACTER_ROSTER[0];
}

export interface SpriteCharacterData {
  textureKey: string;
  width: number;
  height: number;
  alphaData: Uint8ClampedArray;
}

/**
 * Generates a full-body transparent PNG preview of the default procedural Ranger character
 * so all character selection cards have consistent visual previews.
 */
export function getRangerPreviewDataUrl(customFaceUrl: string | null): Promise<string> {
  return new Promise((resolve) => {
    const w = 140;
    const h = 210;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      resolve('');
      return;
    }

    const drawBodyAndFace = (faceImg: HTMLImageElement | null) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      // Scale up our 95px-tall procedural ranger cleanly inside 140x210
      ctx.translate(w / 2, h - 18);
      ctx.scale(1.85, 1.85);

      // Shadow
      ctx.fillStyle = 'rgba(10, 22, 12, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 17, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Back leg & boot
      ctx.fillStyle = '#283033';
      ctx.beginPath();
      ctx.roundRect(-7, -32, 10, 26, 4);
      ctx.fill();
      ctx.fillStyle = '#1b1815';
      ctx.beginPath();
      ctx.roundRect(-7, -9, 13, 8, 3);
      ctx.fill();

      // Back arm
      ctx.fillStyle = '#3a443c';
      ctx.beginPath();
      ctx.roundRect(-1, -62, 8, 24, 4);
      ctx.fill();

      // Backpack
      ctx.fillStyle = '#524532';
      ctx.beginPath();
      ctx.roundRect(-15, -64, 10, 24, 4);
      ctx.fill();

      // Jacket
      ctx.fillStyle = '#3b493f';
      ctx.beginPath();
      ctx.roundRect(-11, -67, 22, 37, 6);
      ctx.fill();

      // Tactical vest
      ctx.fillStyle = '#b67e3e';
      ctx.beginPath();
      ctx.roundRect(-9, -62, 18, 22, 4);
      ctx.fill();

      // Belt
      ctx.fillStyle = '#231e19';
      ctx.fillRect(-11, -35, 22, 4);

      // Front leg & boot
      ctx.fillStyle = '#343f42';
      ctx.beginPath();
      ctx.roundRect(-3, -32, 10, 27, 4);
      ctx.fill();
      ctx.fillStyle = '#241e19';
      ctx.beginPath();
      ctx.roundRect(-3, -8, 14, 8, 3);
      ctx.fill();

      // Front arm
      ctx.fillStyle = '#4a574c';
      ctx.beginPath();
      ctx.roundRect(-6, -62, 9, 25, 4);
      ctx.fill();
      ctx.fillStyle = '#dca77b';
      ctx.beginPath();
      ctx.arc(-2, -36, 4, 0, Math.PI * 2);
      ctx.fill();

      // Neck
      ctx.fillStyle = '#c48f64';
      ctx.fillRect(-4, -71, 8, 6);

      // Circular face
      if (faceImg) {
        ctx.drawImage(faceImg, -11.5, -91.5, 23, 23);
      }

      // Field cap
      ctx.fillStyle = '#2e3730';
      ctx.beginPath();
      ctx.roundRect(-11, -94, 22, 8, 4);
      ctx.fill();
      ctx.fillRect(2, -89, 11, 3);

      ctx.restore();
      resolve(canvas.toDataURL('image/png'));
    };

    const faceSrc = customFaceUrl ?? getDefaultMascotPreviewDataUrl();
    if (!faceSrc) {
      drawBodyAndFace(null);
      return;
    }
    const img = new Image();
    img.onload = () => drawBodyAndFace(img);
    img.onerror = () => drawBodyAndFace(null);
    img.src = faceSrc;
  });
}

/**
 * Loads a transparent character PNG, trims excess empty borders, cleans faint dark edge
 * halos, creates a supersampled crisp Phaser canvas texture, and returns its alpha mask
 * for pixel-exact headshot & body-shot detection.
 */
export function loadTrimmedSpriteCharacter(
  scene: Phaser.Scene,
  character: CharacterDefinition
): Promise<SpriteCharacterData | null> {
  if (!character.spriteUrl || !character.textureKey) {
    return Promise.resolve(null);
  }

  const spriteUrl = character.spriteUrl;
  const textureKey = character.textureKey;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => resolve(null);
    img.onload = () => {
      // Draw full source to temporary canvas to detect opaque bounds & clean edge pixels
      const srcCanvas = document.createElement('canvas');
      srcCanvas.width = img.naturalWidth;
      srcCanvas.height = img.naturalHeight;
      const srcCtx = srcCanvas.getContext('2d');
      if (!srcCtx) {
        resolve(null);
        return;
      }

      srcCtx.drawImage(img, 0, 0);
      const fullData = srcCtx.getImageData(0, 0, srcCanvas.width, srcCanvas.height);
      const pixels = fullData.data;

      let minX = srcCanvas.width;
      let minY = srcCanvas.height;
      let maxX = 0;
      let maxY = 0;

      // Remove any stray near-black semi-transparent background fringe while keeping cartoon outlines
      for (let y = 0; y < srcCanvas.height; y++) {
        for (let x = 0; x < srcCanvas.width; x++) {
          const idx = (y * srcCanvas.width + x) * 4;
          const r = pixels[idx];
          const g = pixels[idx + 1];
          const b = pixels[idx + 2];
          const a = pixels[idx + 3];

          if (a < 28 || (a < 95 && r < 15 && g < 15 && b < 15)) {
            pixels[idx + 3] = 0;
            continue;
          }

          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }

      srcCtx.putImageData(fullData, 0, 0);

      if (maxX <= minX || maxY <= minY) {
        resolve(null);
        return;
      }

      const pad = 4;
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(srcCanvas.width - cropX, maxX - minX + 1 + pad * 2);
      const cropH = Math.min(srcCanvas.height - cropY, maxY - minY + 1 + pad * 2);

      // Supersampled ~2x target size for crisp anti-aliased outlines in Phaser
      const outHeight = 220;
      const outWidth = Math.max(1, Math.round((cropW / cropH) * outHeight));

      if (scene.textures.exists(textureKey)) {
        scene.textures.remove(textureKey);
      }

      const canvasTex = scene.textures.createCanvas(textureKey, outWidth, outHeight);
      if (!canvasTex) {
        resolve(null);
        return;
      }

      const outCtx = canvasTex.getContext();
      outCtx.clearRect(0, 0, outWidth, outHeight);
      outCtx.imageSmoothingEnabled = true;
      outCtx.imageSmoothingQuality = 'high';
      outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, 0, 0, outWidth, outHeight);
      canvasTex.refresh();

      const maskData = outCtx.getImageData(0, 0, outWidth, outHeight).data;
      resolve({
        textureKey,
        width: outWidth,
        height: outHeight,
        alphaData: maskData,
      });
    };
    img.src = spriteUrl;
  });
}
