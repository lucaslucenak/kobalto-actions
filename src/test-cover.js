const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { renderCover } = require('./coverRenderer');

const SAMPLE_DESIGN = `---
colors:
  primary: "#fcd535"
  canvas-dark: "#0b0e11"
  on-dark: "#ffffff"
  on-primary: "#181a20"
  trading-up: "#0ecb81"
---`;

(async () => {
  const png = path.join(os.tmpdir(), 'kobalto-test-cover.png');
  const webp = path.join(os.tmpdir(), 'kobalto-test-cover.webp');
  await renderCover({
    lines: ['PIX MUDA EM 2027', 'CNPJ MARCADO PODE', 'TER PAGAMENTO RECUSADO'],
    highlightIndex: 1,
    theme: 'pix',
    designMarkdown: SAMPLE_DESIGN,
    outPath: png,
  });
  execFileSync('ffmpeg', ['-y', '-i', png, '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', '84', webp], {
    stdio: 'pipe',
  });
  console.log(`PNG: ${png} (${fs.statSync(png).size} bytes)`);
  console.log(`WebP sem metadados: ${webp} (${fs.statSync(webp).size} bytes)`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
