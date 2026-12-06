import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const ROOT = process.cwd();
const LOGO_SRC = path.join(ROOT, 'public', 'assets', 'aistudio', 'images_ab9dbba2.jpeg');
const ANDROID_RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');

const FALLBACK_CREST_SVG = Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#52A656"/>
  <circle cx="256" cy="256" r="196" fill="#FFFFFF" fill-opacity="0.14"/>
  <rect x="242" y="108" width="28" height="128" rx="8" fill="#FFFFFF"/>
  <rect x="202" y="148" width="108" height="28" rx="8" fill="#FFFFFF"/>
  <text x="256" y="346" text-anchor="middle" font-family="sans-serif" font-weight="800" font-size="112" fill="#FFFFFF">CS</text>
  <text x="256" y="406" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="30" letter-spacing="4" fill="#ECF7ED">CREANE SCHOOL</text>
</svg>
`);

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

async function loadLogoInput() {
  if (fs.existsSync(LOGO_SRC)) {
    try {
      await sharp(LOGO_SRC).metadata();
      return LOGO_SRC;
    } catch {
      console.warn(`Warning: ${LOGO_SRC} could not be decoded; using vector crest fallback.`);
    }
  } else {
    console.warn(`Warning: ${LOGO_SRC} not found; using vector crest fallback.`);
  }
  return FALLBACK_CREST_SVG;
}

async function makeSquareIcon(srcInput, size, paddingRatio = 0.08) {
  const inner = Math.max(16, Math.round(size * (1 - paddingRatio * 2)));
  const resized = await sharp(srcInput)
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

async function makeRoundIcon(srcInput, size) {
  const square = await makeSquareIcon(srcInput, size, 0.1);
  const circleSvg = Buffer.from(
    `<svg width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#ffffff"/></svg>`
  );
  return sharp(square)
    .composite([{ input: circleSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

async function makeAdaptiveForeground(srcInput, size) {
  const inner = Math.round(size * 0.62);
  const resized = await sharp(srcInput)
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

async function makeSplash(srcInput, width, height) {
  const logoSize = Math.round(Math.min(width, height) * 0.34);
  const resized = await sharp(srcInput)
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
  if (!fs.existsSync(ANDROID_RES)) {
    throw new Error(`Android res directory not found at ${ANDROID_RES}. Run "npx cap add android" first.`);
  }

  const logoInput = await loadLogoInput();

  for (const { dir, size } of LEGACY_SIZES) {
    const outDir = path.join(ANDROID_RES, dir);
    fs.mkdirSync(outDir, { recursive: true });
    const squareBuf = await makeSquareIcon(logoInput, size);
    const roundBuf = await makeRoundIcon(logoInput, size);
    fs.writeFileSync(path.join(outDir, 'ic_launcher.png'), squareBuf);
    fs.writeFileSync(path.join(outDir, 'ic_launcher_round.png'), roundBuf);
  }

  for (const { dir, size } of ADAPTIVE_FOREGROUND_SIZES) {
    const outDir = path.join(ANDROID_RES, dir);
    fs.mkdirSync(outDir, { recursive: true });
    const fgBuf = await makeAdaptiveForeground(logoInput, size);
    fs.writeFileSync(path.join(outDir, 'ic_launcher_foreground.png'), fgBuf);
  }

  const valuesDir = path.join(ANDROID_RES, 'values');
  fs.mkdirSync(valuesDir, { recursive: true });
  fs.writeFileSync(
    path.join(valuesDir, 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n`
  );

  fs.writeFileSync(
    path.join(valuesDir, 'colors.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="colorPrimary">#52A656</color>\n    <color name="colorPrimaryDark">#3D8B41</color>\n    <color name="colorAccent">#52A656</color>\n</resources>\n`
  );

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
      const splashBuf = await makeSplash(logoInput, w, h);
      fs.writeFileSync(path.join(outDir, 'splash.png'), splashBuf);
    }
  }

  console.log('Generated Creane School Android launcher icons and splash assets.');
}

main().catch((err) => {
  console.error('Icon generation warning (continuing APK build):', err);
  process.exit(0);
});
