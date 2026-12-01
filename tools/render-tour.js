// Draws the pictures of Proreta's product tour from the drawings in tools/tour/ (their shared look: tour.css):
//   site/static/assets/proreta/tour-<slide>-light.webp, tour-<slide>-dark.webp              wide screens, 2080 x 1280
//   site/static/assets/proreta/tour-<slide>-small-light.webp, tour-<slide>-small-dark.webp  phones, 800 x 1200
//   site/static/assets/proreta/preview-light.webp, preview-dark.webp                       the home page's card
// for the slides briefing, follow-ups, group-chats and travel, in that order (a slide not drawn yet is skipped).
//
//   node tools/render-tour.js                  draw every picture
//   node tools/render-tour.js --only travel    draw one slide's pictures (a comma-separated list for several)
//   node tools/render-tour.js --shots DIR      write PNG screenshots to DIR instead, at actual size, to look at
//
// It prints each picture's size in pixels, and warns when a part of a drawing is cut off by its frame. Copy the
// sizes into Proreta's entry in site/businesses.json: each slide's "width" and "height" (wide) and "small_width"
// and "small_height" (phones), and the preview's. Every slide has the same frame, so the sizes match.
// Needs Node and Playwright with Chromium.

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const tourDir = path.join(__dirname, 'tour');
const outDir = path.join(root, 'site/static/assets/proreta');
const SLIDES = ['briefing', 'follow-ups', 'group-chats', 'travel'];

// The frames in CSS pixels (tour.css sets the heights); each picture is drawn at twice that, for sharp screens.
const LAYOUTS = [
  { suffix: '', width: 1040 },
  { suffix: '-small', width: 400 },
];

function option(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1];
}

async function toWebp(page, png) {
  // Chromium writes WebP from a canvas, so the picture needs no other tool.
  return page.evaluate(async b64 => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return { data: canvas.toDataURL('image/webp', 0.9).split(',')[1], width: img.naturalWidth, height: img.naturalHeight };
  }, png.toString('base64'));
}

// Parts of the drawing whose content runs past their own box, which the frame then cuts off.
async function cutOff(page) {
  return page.evaluate(() => {
    const out = [];
    const app = document.querySelector('.app');
    const frame = app.getBoundingClientRect();
    for (const el of app.querySelectorAll('*')) {
      const style = getComputedStyle(el);
      if (style.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const below = Math.round(r.bottom - frame.bottom);
      const right = Math.round(r.right - frame.right);
      if ((below > 0 || right > 0) && el.children.length === 0 && el.textContent.trim()) {
        out.push(`"${el.textContent.trim().slice(0, 40)}" runs ${below > 0 ? below + 'px past the bottom' : right + 'px past the right edge'}`);
      }
    }
    return out.slice(0, 6);
  });
}

(async () => {
  const only = option('--only');
  const shots = option('--shots');
  const wanted = only ? only.split(',') : SLIDES;
  for (const name of wanted) {
    if (!SLIDES.includes(name)) throw new Error(`No slide called ${name}. The slides: ${SLIDES.join(', ')}.`);
  }
  const jobs = [];
  for (const name of wanted) {
    const file = path.join(tourDir, `${name}.html`);
    if (!fs.existsSync(file)) { console.log(`${name}: not drawn yet, skipped`); continue; }
    for (const layout of LAYOUTS) jobs.push({ name, file, out: `tour-${name}${layout.suffix}`, width: layout.width });
    if (name === 'briefing') jobs.push({ name, file, out: 'preview', width: 640, hash: '#preview' });
  }
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch();
  for (const job of jobs) {
    for (const scheme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width: job.width, height: 900 }, deviceScaleFactor: shots ? 1 : 2, colorScheme: scheme,
      });
      const page = await context.newPage();
      await page.goto(pathToFileURL(job.file).href + (job.hash || ''));
      await page.evaluate(() => document.fonts.ready);
      if (scheme === 'light' && !job.hash) {
        for (const line of await cutOff(page)) console.log(`  warning, ${job.out}: ${line}`);
      }
      const png = await (await page.$('.app')).screenshot({ type: 'png' });
      if (shots) {
        const file = path.join(shots, `${job.out}-${scheme}.png`);
        fs.writeFileSync(file, png);
        console.log(file);
      } else {
        const webp = await toWebp(page, png);
        const file = path.join(outDir, `${job.out}-${scheme}.webp`);
        fs.writeFileSync(file, Buffer.from(webp.data, 'base64'));
        console.log(`${path.relative(root, file)}  ${webp.width} x ${webp.height}  ${Math.round(fs.statSync(file).size / 1024)} KB`);
      }
      await context.close();
    }
  }
  await browser.close();
})().catch(err => { console.error(err.message); process.exit(1); });
