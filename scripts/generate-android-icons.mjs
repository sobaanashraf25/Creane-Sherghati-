import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const ROOT = process.cwd();
const LOGO_SRC = path.join(ROOT, 'public', 'assets', 'aistudio', 'images_ab9dbba2.jpeg');
const ANDROID_RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');

const LEGACY_SIZES = [
  { dir: 'mipmap-mdpi', size: 48 },
  { dir: 'mipmap-hdpi', size: 72 },
  { dir: 'mipmap-xhdpi', size: 96 },
  { dir: 'mipmap-xxhdpi', size: 144 },
  { dir: 'mipmap-xxxhdpi', size: 192 },
];

const ADAPTIVE_FOREGROUND_SIZES = [
  { dir: 'mipmap-mdpi', size: 108 },
  { dir: 'mipmap-hdpi', size: 162 },
  { dir: 'mipmap-xhdpi', size: 216 },
  { dir: 'mipmap-xxhdpi', size: 324 },
  { dir: 'mipmap-xxxhdpi', size: 432 },
];

async function makeSquareIcon(srcPath, size, paddingRatio = 0.08) {
  const inner = Math.max(16, Math.round(size * (1 - paddingRatio * 2)));
  const resized = await sharp(srcPath)
    .resize(inner, inner, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();
}

async function makeRoundIcon(srcPath, size) {
  const square = await makeSquareIcon(srcPath, size, 0.1);
  const circleSvg = Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/></svg>`
  );
  return sharp(square)
    .composite([{ input: circleSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

async function makeAdaptiveForeground(srcPath, size) {
  // Adaptive icon safe zone is the center 66% (72/108)
  const inner = Math.round(size * 0.62);
  const resized = await sharp(srcPath)
    .resize(inner, inner, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();
}

async function makeSplash(srcPath, width, height) {
  const logoSize = Math.round(Math.min(width, height) * 0.34);
  const resized = await sharp(srcPath)
    .resize(logoSize, logoSize, { fit: 'contain', background: { r: 250, g: 249, b: 246, alpha: 1 } })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 250, g: 249, b: 246, alpha: 1 },
    },
  })
    .composite([{ input: resized, gravity: 'center' }])
    .png()
    .toBuffer();
}

async function main() {
  if (!fs.existsSync(LOGO_SRC)) {
    throw new Error(`School logo not found at ${LOGO_SRC}`);
  }
  if (!fs.existsSync(ANDROID_RES)) {
    throw new Error(`Android res directory not found at ${ANDROID_RES}. Run "npx cap add android" first.`);
  }

  // 1. Legacy square + round launcher icons
  for (const { dir, size } of LEGACY_SIZES) {
    const outDir = path.join(ANDROID_RES, dir);
    fs.mkdirSync(outDir, { recursive: true });
    const squareBuf = await makeSquareIcon(LOGO_SRC, size);
    const roundBuf = await makeRoundIcon(LOGO_SRC, size);
    fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), squareBuf);
    fs.writeFileSync(path.join(outDir, 'ic_launcher_round.png'), roundBuf);
  }

  // 2. Adaptive icon foregrounds
  for (const { dir, size } of ADAPTIVE_FOREGROUND_SIZES) {
    const outDir = path.join(ANDROID_RES, dir);
    fs.mkdirSync(outDir, { recursive: true });
    const fgBuf = await makeAdaptiveForeground(LOGO_SRC, size);
    fs.writeFileSync(path.join(outDir, 'ic_launcher_foreground.png'), fgBuf);
  }

  // 3. Clean white adaptive icon background XML
  const valuesDir = path.join(ANDROID_RES, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n`
  );

  // 4. Clean brand colors XML
  fs.writeFileSync(
    path.join(valuesDir, 'colors.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="colorPrimary">#52A656</color>\n    <color name="colorPrimaryDark">#3D8B41</color>\n    <color name="colorAccent">#52A656</color>\n</resources>\n`
  );

  // 5. Replace default Capacitor splash images with warm ivory + Creane School logo
  const splashTargets = [
    { dir: 'drawable', w: 480, h: 800 },
    { dir: 'drawable-port-mdpi', w: 320, h: 480 },
    { dir: 'drawable-port-hdpi', w: 480, h: 800 },
    { dir: 'drawable-port-xhdpi', w: 720, h: 1280 },
    { dir: 'drawable-port-xxhdpi', w: 960, h: 1600 },
    { dir: 'drawable-port-xxxhdpi', w: 1280, h: 1920 },
    { dir: 'drawable-land-mdpi', w: 480, h: 320 },
    { dir: 'drawable-land-hdpi', w: 800, h: 480 },
    { dir: 'drawable-land-xhdpi', w: 1280, h: 720 },
    { dir: 'drawable-land-xxhdpi', w: 1600, h: 960 },
    { dir: 'drawable-land-xxxhdpi', w: 1920, h: 1280 },
  ];

  for (const { dir, w, h } of splashTargets) {
    const outDir = path.join(ANDROID_RES, dir);
    if (fs.existsSync(outDir)) {
      const splashBuf = await makeSplash(LOGO_SRC, w, h);
      fs.writeFileSync(path.join(outDir, 'splash.png'), splashBuf);
    }
  }

  console.log('Generated Creane School Android launcher icons and splash assets.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
