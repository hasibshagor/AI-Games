import Phaser from 'phaser';
import {
  CHARACTER_ROSTER,
  type CharacterDefinition,
  DEFAULT_CHARACTER_ID,
  getCharacterById,
  loadTrimmedSpriteCharacter,
  type SpriteCharacterData,
} from './characters';
import {
  applyCustomFaceToScene,
  CUSTOM_FACE_KEY,
  DEFAULT_FACE_KEY,
  generateDefaultMascotFaceTexture,
} from './faceTexture';
import { soundEngine } from './sound';
import { generateForestTextures } from './textures';

export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';
export type EnvironmentMode = 'day' | 'night';
export type HitRegion = 'head' | 'body';

export interface ScoreStats {
  score: number;
  hits: number;
  headshots: number;
  bodyshots: number;
  shots: number;
}

export interface SceneCallbacks {
  onScoreChange: (stats: ScoreStats) => void;
  onTimeChange: (secondsLeft: number) => void;
  onGameOver: (stats: ScoreStats) => void;
}

interface OcclusionObstacle {
  sprite: Phaser.GameObjects.Image;
  textureKey: string;
  kind: 'tree' | 'bush' | 'rock';
}

interface AlphaMask {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

class HumanTarget {
  public container: Phaser.GameObjects.Container;
  public x: number;
  public y: number;
  public facing = 1;
  public active = true;

  private shadow: Phaser.GameObjects.Ellipse;
  private proceduralGroup: Phaser.GameObjects.Container;
  private backLeg: Phaser.GameObjects.Graphics;
  private frontLeg: Phaser.GameObjects.Graphics;
  private backArm: Phaser.GameObjects.Graphics;
  private frontArm: Phaser.GameObjects.Graphics;
  private torso: Phaser.GameObjects.Graphics;
  private headContainer: Phaser.GameObjects.Container;
  private neck: Phaser.GameObjects.Graphics;
  private faceSprite: Phaser.GameObjects.Image;
  private cap: Phaser.GameObjects.Graphics;
  private hitFlash: Phaser.GameObjects.Graphics;

  private spriteWrapper: Phaser.GameObjects.Container;
  private characterSprite: Phaser.GameObjects.Image;
  private spriteHitFlash: Phaser.GameObjects.Image;
  private characterKind: 'procedural' | 'sprite' = 'procedural';
  private spriteData: SpriteCharacterData | null = null;
  private spriteScale = 1;
  private headSplitRatio = 0.42;

  private targetX = 640;
  private targetY = 460;
  private speed = 135;
  private walkCycle = 0;
  private pauseTimer = 0;
  private currentScale = 1;
  private currentSwing = 0;
  private currentBob = 0;
  private hitLocked = false;

  constructor(scene: Phaser.Scene, x: number, y: number, initialFaceKey: string) {
    this.x = x;
    this.y = y;

    this.container = scene.add.container(x, y);

    // Ground contact shadow
    this.shadow = scene.add.ellipse(0, 2, 34, 10, 0x0a160c, 0.42);

    // Back leg (pivot at hip y = -32)
    this.backLeg = scene.add.graphics({ x: -2, y: -32 });
    this.backLeg.fillStyle(0x283033, 1);
    this.backLeg.fillRoundedRect(-5, 0, 10, 26, 4);
    this.backLeg.fillStyle(0x1b1815, 1);
    this.backLeg.fillRoundedRect(-5, 23, 13, 8, 3);

    // Back arm (pivot at shoulder y = -62)
    this.backArm = scene.add.graphics({ x: 3, y: -62 });
    this.backArm.fillStyle(0x3a443c, 1);
    this.backArm.fillRoundedRect(-4, 0, 8, 24, 4);
    this.backArm.fillStyle(0xd49f74, 1);
    this.backArm.fillCircle(0, 25, 3.8);

    // Torso & field vest / backpack (pivot around feet y=0)
    this.torso = scene.add.graphics();
    // Small backpack
    this.torso.fillStyle(0x524532, 1);
    this.torso.fillRoundedRect(-15, -64, 10, 24, 4);
    // Field jacket
    this.torso.fillStyle(0x3b493f, 1);
    this.torso.fillRoundedRect(-11, -67, 22, 37, 6);
    // Ochre tactical vest
    this.torso.fillStyle(0xb67e3e, 1);
    this.torso.fillRoundedRect(-9, -62, 18, 22, 4);
    // Belt
    this.torso.fillStyle(0x231e19, 1);
    this.torso.fillRect(-11, -35, 22, 4);

    // Front leg (pivot at hip y = -32)
    this.frontLeg = scene.add.graphics({ x: 2, y: -32 });
    this.frontLeg.fillStyle(0x343f42, 1);
    this.frontLeg.fillRoundedRect(-5, 0, 10, 27, 4);
    this.frontLeg.fillStyle(0x241e19, 1);
    this.frontLeg.fillRoundedRect(-5, 24, 14, 8, 3);

    // Head container (pivot at neck y = -68) holding neck, customizable circular face, and top cap
    this.headContainer = scene.add.container(0, -68);
    this.neck = scene.add.graphics();
    this.neck.fillStyle(0xc48f64, 1);
    this.neck.fillRect(-4, -3, 8, 6);

    this.faceSprite = scene.add.image(0, -12, initialFaceKey);
    this.faceSprite.setDisplaySize(23, 23);

    // Subtle field cap perched above the face so custom faces stay clearly visible
    this.cap = scene.add.graphics();
    this.cap.fillStyle(0x2e3730, 1);
    this.cap.fillRoundedRect(-11, -26, 22, 8, 4);
    this.cap.fillRect(2, -21, 11, 3);

    this.headContainer.add([this.neck, this.faceSprite, this.cap]);

    // Front arm (pivot at shoulder y = -62)
    this.frontArm = scene.add.graphics({ x: -2, y: -62 });
    this.frontArm.fillStyle(0x4a574c, 1);
    this.frontArm.fillRoundedRect(-4, 0, 9, 25, 4);
    this.frontArm.fillStyle(0xdca77b, 1);
    this.frontArm.fillCircle(0, 26, 4);

    // Hit-flash overlay shape
    this.hitFlash = scene.add.graphics();
    this.hitFlash.fillStyle(0xffffff, 0.85);
    this.hitFlash.fillCircle(0, -80, 12);
    this.hitFlash.fillRoundedRect(-13, -67, 26, 38, 6);
    this.hitFlash.fillRoundedRect(-9, -32, 18, 32, 4);
    this.hitFlash.setAlpha(0);

    this.proceduralGroup = scene.add.container(0, 0);
    this.proceduralGroup.add([
      this.backLeg,
      this.backArm,
      this.torso,
      this.frontLeg,
      this.headContainer,
      this.frontArm,
      this.hitFlash,
    ]);

    // Sprite character container (for transparent PNG/cartoon characters)
    this.spriteWrapper = scene.add.container(0, 0);
    this.characterSprite = scene.add.image(0, 0, initialFaceKey).setOrigin(0.5, 0.99);
    this.spriteHitFlash = scene.add
      .image(0, 0, initialFaceKey)
      .setOrigin(0.5, 0.99)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0);
    this.spriteWrapper.add([this.characterSprite, this.spriteHitFlash]);
    this.spriteWrapper.setVisible(false);

    this.container.add([this.shadow, this.proceduralGroup, this.spriteWrapper]);

    this.updateScaleAndDepth();
    this.pickNextWaypoint();
  }

  public setCharacter(def: CharacterDefinition, spriteData: SpriteCharacterData | null) {
    if (def.kind === 'sprite' && spriteData) {
      this.characterKind = 'sprite';
      this.spriteData = spriteData;
      this.headSplitRatio = def.headSplitRatio ?? 0.42;
      this.spriteScale = (def.displayHeight ?? 102) / spriteData.height;

      this.characterSprite.setTexture(spriteData.textureKey);
      this.characterSprite.setScale(this.spriteScale);

      this.spriteHitFlash.setTexture(spriteData.textureKey);
      this.spriteHitFlash.setScale(this.spriteScale);
      this.spriteHitFlash.setAlpha(0);

      this.proceduralGroup.setVisible(false);
      this.spriteWrapper.setVisible(true);
    } else {
      this.characterKind = 'procedural';
      this.spriteData = null;
      this.proceduralGroup.setVisible(true);
      this.spriteWrapper.setVisible(false);
    }
  }

  public setFaceTexture(key: string) {
    this.faceSprite.setTexture(key);
    this.faceSprite.setDisplaySize(23, 23);
  }

  public setAmbientTint(tint: number) {
    this.faceSprite.setTint(tint);
    this.characterSprite.setTint(tint);
    this.container.setAlpha(this.hitLocked ? this.container.alpha : 1);
    const darkMix = tint === 0xffffff ? 1 : 0.92;
    this.torso.setAlpha(darkMix);
    this.frontLeg.setAlpha(darkMix);
    this.backLeg.setAlpha(darkMix);
    this.frontArm.setAlpha(darkMix);
    this.backArm.setAlpha(darkMix);
    this.cap.setAlpha(darkMix);
    this.neck.setAlpha(darkMix);
  }

  public pickNextWaypoint() {
    const minX = 95;
    const maxX = 1185;
    const minY = 345;
    const maxY = 585;

    let nx = Phaser.Math.Between(minX, maxX);
    const ny = Phaser.Math.Between(minY, maxY);

    if (Math.abs(nx - this.x) < 220) {
      nx = this.x < 640 ? Phaser.Math.Between(680, maxX) : Phaser.Math.Between(minX, 600);
    }

    this.targetX = nx;
    this.targetY = ny;
    this.speed = Phaser.Math.Between(118, 175);
  }

  public respawnAtEdge(scene: Phaser.Scene) {
    scene.tweens.killTweensOf(this.container);
    scene.tweens.killTweensOf(this.hitFlash);
    scene.tweens.killTweensOf(this.spriteHitFlash);

    this.active = true;
    this.hitLocked = false;
    this.currentSwing = 0;
    this.currentBob = 0;

    const fromLeft = Math.random() < 0.5;
    this.x = fromLeft ? -35 : 1315;
    this.y = Phaser.Math.Between(355, 575);
    this.facing = fromLeft ? 1 : -1;
    this.container.setPosition(this.x, this.y);
    this.container.setAlpha(1);
    this.hitFlash.setAlpha(0);
    this.spriteHitFlash.setAlpha(0);
    this.spriteWrapper.setPosition(0, 0);
    this.spriteWrapper.setRotation(0);
    this.frontLeg.rotation = 0;
    this.backLeg.rotation = 0;
    this.frontArm.rotation = 0;
    this.backArm.rotation = 0;
    this.torso.y = 0;
    this.headContainer.y = -68;
    this.updateScaleAndDepth();

    this.targetX = Phaser.Math.Between(280, 1000);
    this.targetY = Phaser.Math.Between(355, 575);
    this.speed = Phaser.Math.Between(128, 182);
  }

  public playHitReaction(scene: Phaser.Scene, isHeadshot: boolean, onComplete: () => void) {
    this.active = false;
    this.hitLocked = true;

    if (this.characterKind === 'sprite') {
      this.spriteHitFlash.setTint(isHeadshot ? 0xfde047 : 0xffffff);
      this.spriteHitFlash.setAlpha(0.95);
      scene.tweens.add({
        targets: this.spriteHitFlash,
        alpha: 0,
        duration: 180,
      });
    } else {
      this.hitFlash.clear();
      this.hitFlash.fillStyle(isHeadshot ? 0xfde047 : 0xffffff, 0.85);
      this.hitFlash.fillCircle(0, -80, 12);
      this.hitFlash.fillRoundedRect(-13, -67, 26, 38, 6);
      this.hitFlash.fillRoundedRect(-9, -32, 18, 32, 4);
      this.hitFlash.setAlpha(1);
      scene.tweens.add({
        targets: this.hitFlash,
        alpha: 0,
        duration: 180,
      });
    }

    scene.tweens.add({
      targets: this.container,
      alpha: 0,
      y: this.y + 10,
      duration: 210,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        onComplete();
      },
    });
  }

  public update(deltaSeconds: number) {
    if (!this.active || this.hitLocked) return;

    if (this.pauseTimer > 0) {
      this.pauseTimer -= deltaSeconds;
      this.frontLeg.rotation = Phaser.Math.Linear(this.frontLeg.rotation, 0, 0.18);
      this.backLeg.rotation = Phaser.Math.Linear(this.backLeg.rotation, 0, 0.18);
      this.frontArm.rotation = Phaser.Math.Linear(this.frontArm.rotation, 0, 0.18);
      this.backArm.rotation = Phaser.Math.Linear(this.backArm.rotation, 0, 0.18);
      this.torso.y = Phaser.Math.Linear(this.torso.y, 0, 0.18);
      this.headContainer.y = Phaser.Math.Linear(this.headContainer.y, -68, 0.18);
      this.spriteWrapper.y = Phaser.Math.Linear(this.spriteWrapper.y, 0, 0.18);
      this.spriteWrapper.rotation = Phaser.Math.Linear(this.spriteWrapper.rotation, 0, 0.18);
      this.currentSwing = this.frontLeg.rotation;
      this.currentBob = this.torso.y;
      return;
    }

    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 10) {
      if (Math.random() < 0.45) {
        this.pauseTimer = Phaser.Math.FloatBetween(0.25, 0.75);
      }
      this.pickNextWaypoint();
      return;
    }

    const vx = (dx / dist) * this.speed;
    const vy = (dy / dist) * this.speed;

    this.x += vx * deltaSeconds;
    this.y += vy * deltaSeconds;

    if (Math.abs(vx) > 4) {
      this.facing = vx >= 0 ? 1 : -1;
    }

    this.walkCycle += deltaSeconds * (this.speed * 0.075);
    const swing = Math.sin(this.walkCycle) * 0.52;
    const bob = Math.abs(Math.sin(this.walkCycle)) * -2.6;

    this.currentSwing = swing;
    this.currentBob = bob;

    this.frontLeg.rotation = swing;
    this.backLeg.rotation = -swing;
    this.frontArm.rotation = -swing * 0.8;
    this.backArm.rotation = swing * 0.8;
    this.torso.y = bob;
    this.headContainer.y = -68 + bob;

    // Gentle, proportional walk bounce & sway for transparent sprite characters
    this.spriteWrapper.y = Math.abs(Math.sin(this.walkCycle)) * -3.4;
    this.spriteWrapper.rotation = Math.sin(this.walkCycle) * 0.042;

    this.container.setPosition(this.x, this.y);
    this.updateScaleAndDepth();
  }

  private updateScaleAndDepth() {
    const t = Phaser.Math.Clamp((this.y - 340) / (590 - 340), 0, 1);
    this.currentScale = Phaser.Math.Linear(0.8, 1.12, t);
    this.container.setScale(this.facing * this.currentScale, this.currentScale);
    this.container.setDepth(this.y);
  }

  private isInsideRotatedRect(
    lx: number,
    ly: number,
    pivotX: number,
    pivotY: number,
    rotation: number,
    rectX: number,
    rectY: number,
    rectW: number,
    rectH: number
  ): boolean {
    const dx = lx - pivotX;
    const dy = ly - pivotY;
    const cos = Math.cos(-rotation);
    const sin = Math.sin(-rotation);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    return rx >= rectX && rx <= rectX + rectW && ry >= rectY && ry <= rectY + rectH;
  }

  public getHitRegion(px: number, py: number): HitRegion | null {
    if (!this.active || this.hitLocked) return null;

    // Transform world coordinates into target's local unscaled & unflipped space
    const lx = (px - this.x) / (this.facing * this.currentScale);
    const ly = (py - this.y) / this.currentScale;

    if (this.characterKind === 'sprite' && this.spriteData) {
      const dx = lx;
      const dy = ly - this.spriteWrapper.y;
      const cos = Math.cos(-this.spriteWrapper.rotation);
      const sin = Math.sin(-this.spriteWrapper.rotation);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;

      const { width, height, alphaData } = this.spriteData;
      const tx = Math.round(rx / this.spriteScale + 0.5 * width);
      const ty = Math.round(ry / this.spriteScale + 0.99 * height);

      if (tx < 0 || tx >= width || ty < 0 || ty >= height) return null;

      // Sample 3x3 pixel neighborhood so crisp cartoon outline strokes register reliably
      let maxAlpha = 0;
      for (let oy = -2; oy <= 2; oy++) {
        const sy = ty + oy;
        if (sy < 0 || sy >= height) continue;
        for (let ox = -2; ox <= 2; ox++) {
          const sx = tx + ox;
          if (sx < 0 || sx >= width) continue;
          const a = alphaData[(sy * width + sx) * 4 + 3];
          if (a > maxAlpha) maxAlpha = a;
        }
      }

      if (maxAlpha < 60) return null;
      return ty / height <= this.headSplitRatio ? 'head' : 'body';
    }

    const bob = this.currentBob;

    // 1. Headshot zone (face circle + cap + neck, synced with headContainer bob)
    if (Math.hypot(lx, ly - (-80 + bob)) <= 12) return 'head';
    if (lx >= -11 && lx <= 11 && ly >= -94 + bob && ly <= -78 + bob) return 'head';
    if (lx >= 2 && lx <= 13 && ly >= -89 + bob && ly <= -84 + bob) return 'head';
    if (lx >= -4 && lx <= 4 && ly >= -71 + bob && ly <= -67 + bob) return 'head';

    // 2. Body shot zone (torso jacket, backpack, arms, and animated legs)
    if (lx >= -11 && lx <= 11 && ly >= -67 + bob && ly <= -30 + bob) return 'body';
    if (lx >= -15 && lx <= -5 && ly >= -64 + bob && ly <= -40 + bob) return 'body';

    if (this.isInsideRotatedRect(lx, ly, -2, -62, -this.currentSwing * 0.8, -4.5, 0, 9.5, 29)) {
      return 'body';
    }
    if (this.isInsideRotatedRect(lx, ly, 3, -62, this.currentSwing * 0.8, -4.5, 0, 8.5, 28)) {
      return 'body';
    }
    if (this.isInsideRotatedRect(lx, ly, 2, -32, this.currentSwing, -5, 0, 14, 32)) {
      return 'body';
    }
    if (this.isInsideRotatedRect(lx, ly, -2, -32, -this.currentSwing, -5, 0, 13, 31)) {
      return 'body';
    }

    return null;
  }
}

export class BorderWatchScene extends Phaser.Scene {
  private callbacks: SceneCallbacks;
  private phase: GamePhase = 'TITLE_MENU';
  private paused = false;

  private target!: HumanTarget;
  private obstacles: OcclusionObstacle[] = [];
  private grassTufts: Phaser.GameObjects.Image[] = [];
  private alphaMasks = new Map<string, AlphaMask>();
  private dustMotes: { sprite: Phaser.GameObjects.Arc; vx: number; vy: number }[] = [];

  private nightBackdrop!: Phaser.GameObjects.Image;
  private nightBeam!: Phaser.GameObjects.Image;
  private nightFactor = 0;
  private envMode: EnvironmentMode = 'day';
  private envTween: Phaser.Tweens.Tween | null = null;

  private scopeContainer!: Phaser.GameObjects.Container;
  private scopeScrims: Phaser.GameObjects.Rectangle[] = [];
  private scopeLensDay!: Phaser.GameObjects.Image;
  private scopeLensNight!: Phaser.GameObjects.Image;
  private scopeCrosshairDay!: Phaser.GameObjects.Graphics;
  private scopeCrosshairNight!: Phaser.GameObjects.Graphics;

  private scopeX = 640;
  private scopeY = 360;
  private recoilOffsetX = 0;
  private recoilOffsetY = 0;

  private score = 0;
  private hits = 0;
  private headshots = 0;
  private bodyshots = 0;
  private shots = 0;
  private timeLeft = 60;
  private lastWholeSecond = 60;
  private customFaceUrl: string | null = null;
  private selectedCharacterId = DEFAULT_CHARACTER_ID;
  private spriteCache = new Map<string, SpriteCharacterData>();

  constructor(
    callbacks: SceneCallbacks,
    initialEnvMode: EnvironmentMode = 'day',
    initialFaceUrl: string | null = null,
    initialCharacterId: string = DEFAULT_CHARACTER_ID
  ) {
    super({ key: 'BorderWatchScene' });
    this.callbacks = callbacks;
    this.envMode = initialEnvMode;
    this.customFaceUrl = initialFaceUrl;
    this.selectedCharacterId = initialCharacterId;
  }

  create() {
    generateForestTextures(this);
    generateDefaultMascotFaceTexture(this);
    this.cacheObstacleMasks();
    this.generateScopeLensTextures();
    this.generateNightBeamTexture();

    // Day & Moonlit Night backdrops
    this.add.image(640, 360, 'forest-backdrop').setDepth(0);
    this.nightBackdrop = this.add
      .image(640, 360, 'forest-backdrop-night')
      .setDepth(1)
      .setAlpha(this.envMode === 'night' ? 1 : 0);

    // Populate layered forest vegetation (trees, bushes, ferns, grass, rocks)
    this.buildForestEnvironment();

    // Ambient sunlit / moonlit forest dust motes
    this.createDustMotes();

    // Moving human-shaped target
    this.target = new HumanTarget(this, 420, 465, DEFAULT_FACE_KEY);

    if (this.customFaceUrl) {
      applyCustomFaceToScene(this, this.customFaceUrl).then((ok) => {
        if (ok) {
          this.target.setFaceTexture(CUSTOM_FACE_KEY);
        }
      });
    }

    // Load all roster sprite characters and apply currently selected character
    this.preloadCharacterSprites().then(() => {
      this.applySelectedCharacter();
    });

    // Subtle flashlight / NVG beam in Night mode below scope overlay
    this.nightBeam = this.add
      .image(640, 360, 'night-flashlight-beam')
      .setDepth(4300)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0)
      .setVisible(false);

    // Mouse-controlled sniper scope overlay
    this.createScopeOverlay();

    // Apply initial day/night styling immediately
    this.applyNightFactor(this.envMode === 'night' ? 1 : 0);

    // Input handlers using exact canvas-to-world coordinate conversion
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      const coords = this.getPointerGameCoords(pointer);
      this.scopeX = Phaser.Math.Clamp(coords.x, 0, 1280);
      this.scopeY = Phaser.Math.Clamp(coords.y, 0, 720);
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.phase !== 'PLAYING' || this.paused) return;
      if (pointer.button !== 0) return;
      const coords = this.getPointerGameCoords(pointer);
      this.scopeX = Phaser.Math.Clamp(coords.x, 0, 1280);
      this.scopeY = Phaser.Math.Clamp(coords.y, 0, 720);
      this.handleShot(this.scopeX, this.scopeY);
    });

    this.setPhase('TITLE_MENU');
  }

  private async preloadCharacterSprites() {
    const spriteDefs = CHARACTER_ROSTER.filter((c) => c.kind === 'sprite');
    await Promise.all(
      spriteDefs.map(async (def) => {
        if (this.spriteCache.has(def.id)) return;
        const data = await loadTrimmedSpriteCharacter(this, def);
        if (data) {
          this.spriteCache.set(def.id, data);
        }
      })
    );
  }

  private applySelectedCharacter() {
    if (!this.target) return;
    const def = getCharacterById(this.selectedCharacterId);
    const spriteData = this.spriteCache.get(def.id) ?? null;
    this.target.setCharacter(def, spriteData);
  }

  public async setSelectedCharacter(characterId: string) {
    this.selectedCharacterId = characterId;
    if (!this.scene?.isActive()) return;
    const def = getCharacterById(characterId);
    if (def.kind === 'sprite' && !this.spriteCache.has(def.id)) {
      const data = await loadTrimmedSpriteCharacter(this, def);
      if (data) {
        this.spriteCache.set(def.id, data);
      }
    }
    this.applySelectedCharacter();
  }

  public async setCustomFace(dataUrl: string | null) {
    this.customFaceUrl = dataUrl;
    if (!this.scene?.isActive()) return;

    if (!dataUrl) {
      this.target?.setFaceTexture(DEFAULT_FACE_KEY);
      return;
    }

    const ok = await applyCustomFaceToScene(this, dataUrl);
    if (ok) {
      this.target?.setFaceTexture(CUSTOM_FACE_KEY);
    }
  }

  public setEnvironmentMode(mode: EnvironmentMode) {
    if (this.envMode === mode) return;
    this.envMode = mode;

    const targetFactor = mode === 'night' ? 1 : 0;
    if (!this.scene?.isActive()) {
      this.nightFactor = targetFactor;
      return;
    }

    this.envTween?.stop();
    const startFactor = this.nightFactor;
    this.envTween = this.tweens.addCounter({
      from: startFactor,
      to: targetFactor,
      duration: 480,
      ease: 'Sine.easeInOut',
      onUpdate: (tween) => {
        const val = tween.getValue();
        if (typeof val === 'number') {
          this.applyNightFactor(val);
        }
      },
    });
  }

  private applyNightFactor(factor: number) {
    this.nightFactor = factor;
    if (this.nightBackdrop) {
      this.nightBackdrop.setAlpha(factor);
    }

    // Interpolate foliage & rock tints smoothly
    const dayColor = Phaser.Display.Color.IntegerToColor(0xffffff);
    const nightColor = Phaser.Display.Color.IntegerToColor(0x455f6e);
    const interp = Phaser.Display.Color.Interpolate.ColorWithColor(
      dayColor,
      nightColor,
      100,
      Math.round(factor * 100)
    );
    const tint = Phaser.Display.Color.GetColor(interp.r, interp.g, interp.b);

    for (const obs of this.obstacles) {
      obs.sprite.setTint(tint);
    }
    for (const grass of this.grassTufts) {
      grass.setTint(tint);
    }

    // Target tint (brighter in Night mode so both Forest Ranger and Blue Sari Traveler stay visible)
    const targetNight = Phaser.Display.Color.IntegerToColor(0x9fb8c7);
    const tInterp = Phaser.Display.Color.Interpolate.ColorWithColor(
      dayColor,
      targetNight,
      100,
      Math.round(factor * 100)
    );
    this.target?.setAmbientTint(
      Phaser.Display.Color.GetColor(tInterp.r, tInterp.g, tInterp.b)
    );

    // Dust motes -> subtle moonlit fireflies at night
    for (const mote of this.dustMotes) {
      mote.sprite.setFillStyle(factor > 0.5 ? 0xbbf7d0 : 0xe6f5c8, 0.25 + factor * 0.2);
    }

    // Scope scrim opacity & night-vision / flashlight lens glow
    const scrimAlpha = Phaser.Math.Linear(0.72, 0.95, factor);
    const scrimColor = factor > 0.5 ? 0x02070d : 0x060d09;
    for (const scrim of this.scopeScrims) {
      scrim.setFillStyle(scrimColor, scrimAlpha);
    }

    if (this.scopeLensDay && this.scopeLensNight) {
      this.scopeLensDay.setAlpha(1 - factor);
      this.scopeLensNight.setAlpha(factor);
      this.scopeCrosshairDay.setAlpha(1 - factor);
      this.scopeCrosshairNight.setAlpha(factor);
    }

    if (this.nightBeam) {
      this.nightBeam.setAlpha(factor * 0.34);
    }
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (this.phase === 'PLAYING') {
      this.input.setDefaultCursor(paused ? 'default' : 'none');
    }
  }

  private getPointerGameCoords(pointer: Phaser.Input.Pointer): { x: number; y: number } {
    const evt = pointer.event as MouseEvent | PointerEvent | undefined;
    const canvas = this.game.canvas;
    if (evt && typeof evt.clientX === 'number' && canvas) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          x: ((evt.clientX - rect.left) / rect.width) * 1280,
          y: ((evt.clientY - rect.top) / rect.height) * 720,
        };
      }
    }
    return { x: pointer.worldX, y: pointer.worldY };
  }

  private cacheObstacleMasks() {
    const keys = [
      'tree-pine-tall',
      'tree-oak-broad',
      'tree-birch',
      'bush-dense',
      'bush-fern',
      'bush-bramble',
      'rock-mossy',
    ];
    for (const key of keys) {
      if (this.alphaMasks.has(key)) continue;
      const tex = this.textures.get(key);
      const source = tex?.getSourceImage() as HTMLCanvasElement | undefined;
      if (!source || typeof source.getContext !== 'function') continue;
      const ctx = source.getContext('2d');
      if (!ctx) continue;
      const imgData = ctx.getImageData(0, 0, source.width, source.height);
      this.alphaMasks.set(key, {
        width: source.width,
        height: source.height,
        data: imgData.data,
      });
    }
  }

  private generateNightBeamTexture() {
    const key = 'night-flashlight-beam';
    if (this.textures.exists(key)) return;
    const size = 280;
    const cx = size / 2;
    const cy = size / 2;
    const canvasTex = this.textures.createCanvas(key, size, size);
    if (!canvasTex) return;
    const ctx = canvasTex.getContext();

    const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 134);
    grad.addColorStop(0, 'rgba(195, 248, 220, 0.72)');
    grad.addColorStop(0.55, 'rgba(130, 215, 175, 0.28)');
    grad.addColorStop(1, 'rgba(100, 190, 150, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    canvasTex.refresh();
  }

  private generateScopeLensTextures() {
    const drawLens = (key: string, isNight: boolean) => {
      if (this.textures.exists(key)) return;
      const size = 300;
      const cx = size / 2;
      const cy = size / 2;
      const lensRadius = 132;

      const canvasTex = this.textures.createCanvas(key, size, size);
      if (!canvasTex) return;
      const ctx = canvasTex.getContext();

      ctx.fillStyle = isNight ? 'rgba(2, 7, 13, 0.95)' : 'rgba(6, 13, 9, 0.72)';
      ctx.fillRect(0, 0, size, size);

      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      const holeGrad = ctx.createRadialGradient(cx, cy, lensRadius - 8, cx, cy, lensRadius + 4);
      holeGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
      holeGrad.addColorStop(0.85, 'rgba(0, 0, 0, 0.95)');
      holeGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = holeGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, lensRadius + 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const innerEdge = ctx.createRadialGradient(cx, cy, lensRadius * 0.45, cx, cy, lensRadius);
      if (isNight) {
        innerEdge.addColorStop(0, 'rgba(110, 231, 183, 0.08)');
        innerEdge.addColorStop(0.75, 'rgba(16, 65, 48, 0.16)');
        innerEdge.addColorStop(1, 'rgba(2, 7, 13, 0.86)');
      } else {
        innerEdge.addColorStop(0, 'rgba(20, 45, 30, 0)');
        innerEdge.addColorStop(0.85, 'rgba(8, 18, 12, 0.16)');
        innerEdge.addColorStop(1, 'rgba(4, 10, 7, 0.78)');
      }
      ctx.fillStyle = innerEdge;
      ctx.beginPath();
      ctx.arc(cx, cy, lensRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isNight ? '#0c151c' : '#141c17';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, lensRadius + 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isNight ? 'rgba(110, 231, 183, 0.35)' : 'rgba(180, 210, 185, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, lensRadius - 2, 0, Math.PI * 2);
      ctx.stroke();

      canvasTex.refresh();
    };

    drawLens('scope-lens-day', false);
    drawLens('scope-lens-night', true);
  }

  private drawCrosshairGraphics(
    gfx: Phaser.GameObjects.Graphics,
    lineColor: number,
    dotColor: number
  ) {
    const r = 128;

    gfx.lineStyle(1.4, lineColor, 0.9);
    gfx.beginPath();
    gfx.moveTo(-r, 0);
    gfx.lineTo(-14, 0);
    gfx.moveTo(14, 0);
    gfx.lineTo(r, 0);
    gfx.moveTo(0, -r);
    gfx.lineTo(0, -14);
    gfx.moveTo(0, 14);
    gfx.lineTo(0, r);
    gfx.strokePath();

    gfx.lineStyle(3.2, lineColor, 0.95);
    gfx.beginPath();
    gfx.moveTo(-r, 0);
    gfx.lineTo(-74, 0);
    gfx.moveTo(74, 0);
    gfx.lineTo(r, 0);
    gfx.moveTo(0, 74);
    gfx.lineTo(0, r);
    gfx.strokePath();

    gfx.lineStyle(1.2, lineColor, 0.85);
    for (const offset of [-54, -36, -22, 22, 36, 54]) {
      gfx.beginPath();
      gfx.moveTo(offset, -4);
      gfx.lineTo(offset, 4);
      gfx.moveTo(-4, offset);
      gfx.lineTo(4, offset);
      gfx.strokePath();
    }

    gfx.fillStyle(dotColor, 0.95);
    gfx.fillCircle(0, 0, 2.4);

    gfx.lineStyle(2, 0xffffff, 0.14);
    gfx.beginPath();
    gfx.arc(0, 0, r - 12, Math.PI * 1.12, Math.PI * 1.38);
    gfx.strokePath();
  }

  private createScopeOverlay() {
    this.scopeContainer = this.add.container(640, 360).setDepth(5000);

    const halfLens = 150;
    const scrimSpan = 1600;

    const topScrim = this.add.rectangle(
      0,
      -(halfLens + scrimSpan / 2),
      scrimSpan * 2,
      scrimSpan,
      0x060d09,
      0.72
    );
    const bottomScrim = this.add.rectangle(
      0,
      halfLens + scrimSpan / 2,
      scrimSpan * 2,
      scrimSpan,
      0x060d09,
      0.72
    );
    const leftScrim = this.add.rectangle(
      -(halfLens + scrimSpan / 2),
      0,
      scrimSpan,
      halfLens * 2,
      0x060d09,
      0.72
    );
    const rightScrim = this.add.rectangle(
      halfLens + scrimSpan / 2,
      0,
      scrimSpan,
      halfLens * 2,
      0x060d09,
      0.72
    );

    this.scopeScrims = [topScrim, bottomScrim, leftScrim, rightScrim];

    this.scopeLensDay = this.add.image(0, 0, 'scope-lens-day');
    this.scopeLensNight = this.add.image(0, 0, 'scope-lens-night').setAlpha(0);

    this.scopeCrosshairDay = this.add.graphics();
    this.drawCrosshairGraphics(this.scopeCrosshairDay, 0x0b110d, 0xef4444);

    this.scopeCrosshairNight = this.add.graphics().setAlpha(0);
    this.drawCrosshairGraphics(this.scopeCrosshairNight, 0x6ee7b7, 0x34d399);

    this.scopeContainer.add([
      topScrim,
      bottomScrim,
      leftScrim,
      rightScrim,
      this.scopeLensDay,
      this.scopeLensNight,
      this.scopeCrosshairDay,
      this.scopeCrosshairNight,
    ]);
    this.scopeContainer.setVisible(false);
  }

  private buildForestEnvironment() {
    this.obstacles = [];
    this.grassTufts = [];

    const backTrees = [
      { x: 65, y: 295, key: 'tree-pine-tall', scale: 0.78 },
      { x: 175, y: 280, key: 'tree-birch', scale: 0.75 },
      { x: 290, y: 310, key: 'tree-oak-broad', scale: 0.76 },
      { x: 425, y: 285, key: 'tree-pine-tall', scale: 0.72 },
      { x: 555, y: 300, key: 'tree-pine-tall', scale: 0.8 },
      { x: 690, y: 278, key: 'tree-birch', scale: 0.74 },
      { x: 825, y: 308, key: 'tree-oak-broad', scale: 0.78 },
      { x: 960, y: 286, key: 'tree-pine-tall', scale: 0.74 },
      { x: 1095, y: 302, key: 'tree-birch', scale: 0.8 },
      { x: 1215, y: 294, key: 'tree-pine-tall', scale: 0.82 },
    ];

    for (const t of backTrees) {
      this.addTree(t.x, t.y, t.key, t.scale);
    }

    const midTrees = [
      { x: 140, y: 445, key: 'tree-oak-broad', scale: 0.94 },
      { x: 385, y: 420, key: 'tree-pine-tall', scale: 0.92 },
      { x: 635, y: 495, key: 'tree-birch', scale: 0.96 },
      { x: 895, y: 430, key: 'tree-pine-tall', scale: 0.95 },
      { x: 1135, y: 475, key: 'tree-oak-broad', scale: 0.96 },
    ];

    for (const t of midTrees) {
      this.addTree(t.x, t.y, t.key, t.scale);
    }

    const midBushes = [
      { x: 235, y: 415, key: 'bush-dense', scale: 0.95 },
      { x: 505, y: 395, key: 'bush-bramble', scale: 0.92 },
      { x: 765, y: 410, key: 'bush-dense', scale: 0.9 },
      { x: 1015, y: 390, key: 'bush-fern', scale: 1.0 },
      { x: 285, y: 530, key: 'bush-bramble', scale: 1.05 },
      { x: 525, y: 550, key: 'bush-dense', scale: 1.08 },
      { x: 785, y: 525, key: 'bush-dense', scale: 1.02 },
      { x: 1045, y: 555, key: 'bush-bramble', scale: 1.04 },
      { x: 110, y: 560, key: 'bush-fern', scale: 1.1 },
      { x: 655, y: 365, key: 'bush-fern', scale: 0.92 },
    ];

    for (const b of midBushes) {
      this.addBush(b.x, b.y, b.key, b.scale);
    }

    const foreTrees = [
      { x: 42, y: 695, key: 'tree-pine-tall', scale: 1.15 },
      { x: 335, y: 675, key: 'tree-birch', scale: 1.08 },
      { x: 935, y: 685, key: 'tree-oak-broad', scale: 1.12 },
      { x: 1240, y: 705, key: 'tree-pine-tall', scale: 1.18 },
    ];

    for (const t of foreTrees) {
      this.addTree(t.x, t.y, t.key, t.scale);
    }

    const foreBushes = [
      { x: 165, y: 660, key: 'bush-dense', scale: 1.15 },
      { x: 455, y: 650, key: 'bush-fern', scale: 1.18 },
      { x: 615, y: 675, key: 'bush-bramble', scale: 1.2 },
      { x: 775, y: 660, key: 'bush-dense', scale: 1.12 },
      { x: 1110, y: 665, key: 'bush-fern', scale: 1.18 },
    ];

    for (const b of foreBushes) {
      this.addBush(b.x, b.y, b.key, b.scale);
    }

    const rocks = [
      { x: 205, y: 355, scale: 0.78 },
      { x: 580, y: 445, scale: 0.85 },
      { x: 840, y: 365, scale: 0.75 },
      { x: 1095, y: 520, scale: 0.92 },
      { x: 390, y: 625, scale: 1.0 },
    ];
    for (const r of rocks) {
      const rock = this.add
        .image(r.x, r.y, 'rock-mossy')
        .setOrigin(0.5, 0.85)
        .setScale(r.scale)
        .setDepth(r.y);
      this.obstacles.push({ sprite: rock, textureKey: 'rock-mossy', kind: 'rock' });
    }

    for (let i = 0; i < 42; i++) {
      const gx = 35 + ((i * 179) % 1210);
      const gy = 275 + ((i * 97) % 425);
      const key = i % 2 === 0 ? 'grass-tuft-a' : 'grass-tuft-b';
      const scale = Phaser.Math.Linear(0.7, 1.18, (gy - 275) / 425);
      const grass = this.add
        .image(gx, gy, key)
        .setOrigin(0.5, 0.92)
        .setScale(scale)
        .setDepth(gy);

      this.grassTufts.push(grass);

      this.tweens.add({
        targets: grass,
        angle: { from: -2.2, to: 2.4 },
        duration: 1800 + (i % 6) * 320,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: (i % 7) * 180,
      });
    }
  }

  private addTree(x: number, y: number, key: string, scale: number) {
    const originY = key === 'tree-pine-tall' ? 0.955 : 0.95;
    const img = this.add.image(x, y, key).setOrigin(0.5, originY).setScale(scale).setDepth(y);

    this.tweens.add({
      targets: img,
      angle: { from: -0.65, to: 0.65 },
      duration: 2800 + (x % 9) * 240,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.obstacles.push({ sprite: img, textureKey: key, kind: 'tree' });
  }

  private addBush(x: number, y: number, key: string, scale: number) {
    const bush = this.add.image(x, y, key).setOrigin(0.5, 0.9).setScale(scale).setDepth(y);
    this.tweens.add({
      targets: bush,
      angle: { from: -1.1, to: 1.1 },
      duration: 2200 + (x % 7) * 250,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.obstacles.push({ sprite: bush, textureKey: key, kind: 'bush' });
  }

  private createDustMotes() {
    for (let i = 0; i < 24; i++) {
      const x = Phaser.Math.Between(40, 1240);
      const y = Phaser.Math.Between(90, 620);
      const mote = this.add
        .circle(x, y, Phaser.Math.FloatBetween(1.2, 2.5), 0xe6f5c8, Phaser.Math.FloatBetween(0.18, 0.4))
        .setDepth(900);
      this.dustMotes.push({
        sprite: mote,
        vx: Phaser.Math.FloatBetween(6, 16),
        vy: Phaser.Math.FloatBetween(-4, 4),
      });
    }
  }

  private getForegroundObstacleAt(
    px: number,
    py: number
  ): 'tree' | 'bush' | 'rock' | null {
    let blockingKind: 'tree' | 'bush' | 'rock' | null = null;
    let highestDepth = this.target.y;

    for (const obs of this.obstacles) {
      const { sprite, textureKey, kind } = obs;
      if (sprite.depth <= this.target.y) continue;

      const mask = this.alphaMasks.get(textureKey);
      if (!mask) continue;

      const dx = px - sprite.x;
      const dy = py - sprite.y;
      const cos = Math.cos(-sprite.rotation);
      const sin = Math.sin(-sprite.rotation);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;

      const ux = rx / sprite.scaleX;
      const uy = ry / sprite.scaleY;

      const tx = Math.round(ux + sprite.originX * mask.width);
      const ty = Math.round(uy + sprite.originY * mask.height);

      if (tx < 0 || tx >= mask.width || ty < 0 || ty >= mask.height) continue;

      const alpha = mask.data[(ty * mask.width + tx) * 4 + 3];
      if (alpha >= 140 && sprite.depth >= highestDepth) {
        highestDepth = sprite.depth;
        blockingKind = kind;
      }
    }

    return blockingKind;
  }

  private emitScoreStats() {
    this.callbacks.onScoreChange({
      score: this.score,
      hits: this.hits,
      headshots: this.headshots,
      bodyshots: this.bodyshots,
      shots: this.shots,
    });
  }

  private handleShot(px: number, py: number) {
    this.shots += 1;
    soundEngine.playShot();

    // Subtle, fast-settling scope micro-recoil so aiming remains immediately accurate
    this.recoilOffsetY = -5;
    this.recoilOffsetX = Phaser.Math.Between(-1, 1);

    // Muzzle flash / shot ring at exact impact coordinates
    const ring = this.add.circle(px, py, 4, 0xfef08a, 0.9).setDepth(4500);
    this.tweens.add({
      targets: ring,
      radius: 15,
      alpha: 0,
      duration: 150,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });

    const hitRegion = this.target.getHitRegion(px, py);
    const blockingCover = this.getForegroundObstacleAt(px, py);

    if (hitRegion && !blockingCover) {
      const isHeadshot = hitRegion === 'head';
      const points = isHeadshot ? 3 : 1;

      this.hits += 1;
      this.score += points;
      if (isHeadshot) {
        this.headshots += 1;
        soundEngine.playHeadshot();
      } else {
        this.bodyshots += 1;
        soundEngine.playHit();
      }

      // Immediately lock target to prevent double scoring before animation completes
      this.target.playHitReaction(this, isHeadshot, () => {
        if (this.phase === 'PLAYING') {
          this.target.respawnAtEdge(this);
        }
      });

      this.spawnHitFeedback(px, py, isHeadshot);
    } else if (blockingCover === 'tree' || blockingCover === 'rock') {
      soundEngine.playWoodBlock();
      this.spawnCoverDebris(px, py, 0x8b6242);
    } else if (blockingCover === 'bush') {
      soundEngine.playLeafBlock();
      this.spawnCoverDebris(px, py, 0x4d8e40);
    } else {
      const puff = this.add.circle(px, py, 3, 0xa3b18a, 0.7).setDepth(4500);
      this.tweens.add({
        targets: puff,
        scale: 2.2,
        alpha: 0,
        duration: 220,
        onComplete: () => puff.destroy(),
      });
    }

    this.emitScoreStats();
  }

  private spawnHitFeedback(px: number, py: number, isHeadshot: boolean) {
    const label = isHeadshot ? '+3 HEADSHOT' : '+1 BODY SHOT';
    const textColor = isHeadshot ? '#fde047' : '#86efac';
    const ringColor = isHeadshot ? 0xfacc15 : 0x4ade80;

    const plusText = this.add
      .text(px, py - 20, label, {
        fontFamily: 'Barlow Condensed, sans-serif',
        fontSize: isHeadshot ? '28px' : '24px',
        fontStyle: 'bold',
        color: textColor,
        stroke: '#09150d',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(4800);

    this.tweens.add({
      targets: plusText,
      y: py - (isHeadshot ? 68 : 54),
      alpha: 0,
      duration: isHeadshot ? 780 : 620,
      ease: 'Cubic.easeOut',
      onComplete: () => plusText.destroy(),
    });

    // Primary expanding confirmation ring
    const confirmRing = this.add.circle(px, py, 6, ringColor, 0).setDepth(4800);
    confirmRing.setStrokeStyle(isHeadshot ? 3 : 2.2, ringColor, 0.95);
    this.tweens.add({
      targets: confirmRing,
      radius: isHeadshot ? 32 : 24,
      alpha: 0,
      duration: isHeadshot ? 320 : 250,
      ease: 'Cubic.easeOut',
      onComplete: () => confirmRing.destroy(),
    });

    // Secondary bright gold ring & larger X marker for headshots
    if (isHeadshot) {
      const innerRing = this.add.circle(px, py, 3, 0xfef08a, 0).setDepth(4800);
      innerRing.setStrokeStyle(2, 0xffffff, 0.95);
      this.tweens.add({
        targets: innerRing,
        radius: 20,
        alpha: 0,
        duration: 240,
        ease: 'Cubic.easeOut',
        onComplete: () => innerRing.destroy(),
      });
    }

    const xMark = this.add.graphics({ x: px, y: py }).setDepth(4800);
    const armLen = isHeadshot ? 10 : 8;
    xMark.lineStyle(isHeadshot ? 3 : 2.5, isHeadshot ? 0xfde047 : 0xfef08a, 1);
    xMark.beginPath();
    xMark.moveTo(-armLen, -armLen);
    xMark.lineTo(-3, -3);
    xMark.moveTo(armLen, -armLen);
    xMark.lineTo(3, -3);
    xMark.moveTo(-armLen, armLen);
    xMark.lineTo(-3, 3);
    xMark.moveTo(armLen, armLen);
    xMark.lineTo(3, 3);
    xMark.strokePath();

    this.tweens.add({
      targets: xMark,
      scale: isHeadshot ? 1.5 : 1.3,
      alpha: 0,
      duration: 240,
      onComplete: () => xMark.destroy(),
    });
  }

  private spawnCoverDebris(px: number, py: number, color: number) {
    for (let i = 0; i < 5; i++) {
      const chip = this.add.rectangle(px, py, 4, 3, color, 0.95).setDepth(4600);
      this.tweens.add({
        targets: chip,
        x: px + Phaser.Math.Between(-22, 22),
        y: py + Phaser.Math.Between(-18, 16),
        angle: Phaser.Math.Between(-120, 120),
        alpha: 0,
        duration: 280,
        onComplete: () => chip.destroy(),
      });
    }
  }

  public startSession() {
    this.score = 0;
    this.hits = 0;
    this.headshots = 0;
    this.bodyshots = 0;
    this.shots = 0;
    this.timeLeft = 60;
    this.lastWholeSecond = 60;
    this.recoilOffsetX = 0;
    this.recoilOffsetY = 0;
    this.paused = false;

    const pointer = this.input.activePointer;
    if (pointer) {
      const coords = this.getPointerGameCoords(pointer);
      if (coords.x >= 0 && coords.x <= 1280 && coords.y >= 0 && coords.y <= 720) {
        this.scopeX = coords.x;
        this.scopeY = coords.y;
      }
    }

    this.target.respawnAtEdge(this);
    this.setPhase('PLAYING');

    this.emitScoreStats();
    this.callbacks.onTimeChange(60);
  }

  private setPhase(next: GamePhase) {
    this.phase = next;
    if (next === 'PLAYING') {
      this.input.setDefaultCursor(this.paused ? 'default' : 'none');
      this.scopeContainer.setVisible(true);
      this.nightBeam.setVisible(true);
    } else {
      this.input.setDefaultCursor('default');
      this.scopeContainer.setVisible(false);
      this.nightBeam.setVisible(false);
    }
  }

  update(_time: number, delta: number) {
    const dt = Math.min(delta / 1000, 0.05);

    if (!this.paused) {
      for (const mote of this.dustMotes) {
        mote.sprite.x += mote.vx * dt;
        mote.sprite.y += mote.vy * dt;
        if (mote.sprite.x > 1260) mote.sprite.x = 20;
        if (mote.sprite.y < 70) mote.sprite.y = 620;
        if (mote.sprite.y > 630) mote.sprite.y = 80;
      }

      if (this.phase === 'TITLE_MENU' || this.phase === 'PLAYING') {
        this.target.update(dt);
      }
    }

    if (this.phase === 'PLAYING') {
      // Crisp, rapid recoil recovery
      this.recoilOffsetX = Phaser.Math.Linear(this.recoilOffsetX, 0, 0.38);
      this.recoilOffsetY = Phaser.Math.Linear(this.recoilOffsetY, 0, 0.38);
      const sx = this.scopeX + this.recoilOffsetX;
      const sy = this.scopeY + this.recoilOffsetY;
      this.scopeContainer.setPosition(sx, sy);
      this.nightBeam.setPosition(sx, sy);

      if (!this.paused) {
        this.timeLeft = Math.max(0, this.timeLeft - dt);
        const whole = Math.ceil(this.timeLeft);
        if (whole !== this.lastWholeSecond) {
          this.lastWholeSecond = whole;
          this.callbacks.onTimeChange(whole);
          if (whole > 0 && whole <= 10) {
            soundEngine.playTick();
          }
        }

        if (this.timeLeft <= 0) {
          this.setPhase('GAME_OVER');
          soundEngine.playGameOver();
          this.callbacks.onGameOver({
            score: this.score,
            hits: this.hits,
            headshots: this.headshots,
            bodyshots: this.bodyshots,
            shots: this.shots,
          });
        }
      }
    }
  }
}
