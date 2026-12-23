// Builds the profile charts from public GitHub data.
// Usage: node scripts/charts.mjs [username]
import { mkdir, writeFile } from 'node:fs/promises';

const USER = process.argv[2] || 'enzoplens';
const W = 640;
const C = { bg: '#0b0c11', ink: '#e8e6f2', soft: '#a5a7b4', dim: '#4d5164', accent: '#a78bfa', bright: '#f0e8ff' };
// Fixed color per language, so it doesn't change when the ranking does.
const COLORS = { Python: '#9085e9', CSS: '#199e70', JavaScript: '#3987e5', HTML: '#d55181', TypeScript: '#c98500' };
// Group project whose code was written by teammates, so it isn't counted as mine.
const SKIP = ['Pi4Es2024Time4'];
// Edit this list to change the "stack" panel.
const STACK = [
  ['languages', ['Python', 'TypeScript', 'JavaScript', 'Java']],
  ['web', ['React', 'Next.js', 'Node.js', 'FastAPI']],
  ['data & ai', ['scikit-learn', 'pandas', 'LLM APIs']],
  ['databases', ['MongoDB', 'SQLite']],
  ['tools', ['Git', 'GitHub Actions', 'Playwright']],
];
const FONT = `font-family="ui-monospace,'Cascadia Code',Consolas,Menlo,monospace"`;
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

async function get(url) {
  const headers = { 'User-Agent': 'profile-charts' };
  if (process.env.GITHUB_TOKEN && url.startsWith('https://api.github.com/')) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} from ${url}`);
  return r;
}

const frame = (h, title, sub, body, css = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(sub ? `${title}: ${sub}` : title)}" ${FONT}>
<style>${css}</style>
<rect width="${W}" height="${h}" rx="14" fill="${C.bg}"/>
<text x="28" y="40" font-size="20" font-weight="600" fill="${C.accent}">${esc(title)}</text>
${sub && `<text x="28" y="65" font-size="15" fill="${C.soft}">${esc(sub)}</text>`}
${body}
</svg>
`;

function stack() {
  const body = STACK.map(([label, items], i) => {
    const y = 80 + i * 32, from = 28 + label.length * 9.7 + 14;
    let dots = '';
    for (let x = 178; x > from; x -= 9) dots += `M${x} ${y - 5}h0`;
    return `<text x="28" y="${y}" font-size="16" fill="${C.accent}">${esc(label)}</text>
<path d="${dots}" fill="none" stroke="${C.dim}" stroke-width="2.6" stroke-linecap="round"/>
<text x="196" y="${y}" font-size="16" fill="${C.ink}">${items.map(esc).join(`<tspan fill="${C.dim}"> / </tspan>`)}</text>`;
  }).join('\n');
  return frame(80 + STACK.length * 32 - 6, 'stack', '', body);
}

// GitHub counts a whole .html file as HTML. Move inline CSS and JavaScript to their own languages.
async function splitHtml(repo, langs) {
  const { tree } = await (await get(`https://api.github.com/repos/${repo.full_name}/git/trees/${repo.default_branch}?recursive=1`)).json();
  for (const file of tree.filter(f => f.type === 'blob' && /\.html?$/i.test(f.path))) {
    const path = file.path.split('/').map(encodeURIComponent).join('/');
    const html = await (await get(`https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/${path}`)).text();
    for (const [lang, tag] of [['CSS', 'style'], ['JavaScript', 'script']]) {
      for (const m of html.matchAll(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi'))) {
        const size = Buffer.byteLength(m[1]);
        langs[lang] = (langs[lang] || 0) + size;
        langs.HTML -= size;
      }
    }
  }
}

async function languages() {
  const repos = (await (await get(`https://api.github.com/users/${USER}/repos?per_page=100`)).json()).filter(r => !r.fork && !SKIP.includes(r.name));
  const total = {};
  for (const r of repos) {
    const langs = await (await get(r.languages_url)).json();
    if (langs.HTML) await splitHtml(r, langs);
    for (const [k, v] of Object.entries(langs)) if (v > 0) total[k] = (total[k] || 0) + v;
  }
  const sum = Object.values(total).reduce((a, b) => a + b, 0);
  if (!sum) throw new Error('no languages found');
  let rows = Object.entries(total).map(([n, v]) => [n, 100 * v / sum]).sort((a, b) => b[1] - a[1]);
  if (rows.length > 6) rows = [...rows.slice(0, 5), ['Other', rows.slice(5).reduce((a, r) => a + r[1], 0)]];
  // Each language is a spiral of dots; its area is proportional to its share.
  const dots = rows.map(([, p]) => Math.max(1, Math.round(p * 2)));
  const gap = 34, minW = 72;
  const width = k => dots.map(n => Math.max(minW, 2 * k * Math.sqrt(n)));
  let k = 7.4;
  while (width(k).reduce((a, w) => a + w + gap, -gap) > W - 56) k -= 0.1;
  const ws = width(k), used = ws.reduce((a, w) => a + w + gap, -gap), big = k * Math.sqrt(Math.max(...dots));
  const base = 90 + 2 * big;
  let x = (W - used) / 2;
  const body = rows.map(([n, p], i) => {
    const cx = x + ws[i] / 2, cy = base - k * Math.sqrt(dots[i]);
    x += ws[i] + gap;
    const d = Array.from({ length: dots[i] }, (_, j) => {
      const r = k * Math.sqrt(j + 0.5) * 0.96, t = j * 2.399963;
      return `M${(cx + r * Math.cos(t)).toFixed(1)} ${(cy + r * Math.sin(t)).toFixed(1)}h0`;
    }).join('');
    return `<path d="${d}" fill="none" stroke="${COLORS[n] || '#8a93b0'}" stroke-width="${(k * 1.15).toFixed(1)}" stroke-linecap="round"/>
<text x="${cx.toFixed(1)}" y="${(base + 32).toFixed(1)}" font-size="17" text-anchor="middle" fill="${C.ink}">${esc(n)}</text>
<text x="${cx.toFixed(1)}" y="${(base + 54).toFixed(1)}" font-size="16" text-anchor="middle" fill="${C.soft}">${p < 0.1 ? '&lt;0.1' : nf.format(p)}%</text>`;
  }).join('\n');
  return frame(Math.ceil(base + 80), 'languages', 'each dot is about 0.5% of the code in my public repositories', body);
}

async function activity() {
  const html = await (await get(`https://github.com/users/${USER}/contributions`)).text();
  const count = {};
  for (const m of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>\s*(No|[\d,]+) contribution/g)) count[m[1]] = m[2] === 'No' ? 0 : Number(m[2].replace(/,/g, ''));
  const days = [...html.matchAll(/<td[^>]*data-date="([^"]+)"[^>]*\bid="([^"]+)"/g)].map(m => {
    const [row, col] = m[2].match(/(\d+)-(\d+)$/).slice(1).map(Number);
    return { date: m[1], row, col, n: count[m[2]] };
  });
  // Fail instead of publishing a wrong chart if GitHub changes the page.
  if (days.length < 300 || days.some(d => d.n === undefined)) throw new Error('unexpected contribution calendar format');

  const peak = days.reduce((a, d) => (d.n > a.n ? d : a));
  const sum = days.reduce((a, d) => a + d.n, 0);
  const X = d => 34 + d.col * 11, Y = d => 92 + d.row * 16;
  const R = n => 2.4 + 3.6 * Math.sqrt(n / peak.n);
  const idle = days.filter(d => !d.n).map(d => `<circle cx="${X(d)}" cy="${Y(d)}" r="${d.date.endsWith('7') ? 1.5 : 1.1}"/>`).join('');
  const lit = days.filter(d => d.n).map((d, i) => `<circle cx="${X(d)}" cy="${Y(d)}" r="${(R(d.n) * 2.1).toFixed(1)}" fill="${C.accent}" opacity=".2" class="g" style="animation-delay:-${(i * 0.9) % 4}s"/><circle cx="${X(d)}" cy="${Y(d)}" r="${R(d.n).toFixed(1)}" fill="${d.n === peak.n ? C.bright : C.accent}"/>`).join('\n');
  const months = [];
  for (const d of days.filter(d => d.row === 0).sort((a, b) => a.col - b.col)) {
    const m = Number(d.date.slice(5, 7)) - 1;
    if (Number(d.date.slice(8)) <= 7 && d.col < 52) months.push(`<text x="${X(d)}" y="219" font-size="15" fill="${C.soft}">${MONTHS[m]}</text>`);
  }
  const [, pm, pd] = peak.date.split('-').map(Number);
  const best = peak.n ? `; busiest day: ${peak.n} on ${MONTHS[pm - 1]} ${pd}` : '';
  const css = '.g{animation:b 4s ease-in-out infinite}@keyframes b{50%{opacity:.42}}@media(prefers-reduced-motion:reduce){.g{animation:none}}';
  return frame(242, 'activity', `${nf.format(sum)} ${sum === 1 ? 'contribution' : 'contributions'} in 12 months${best}`,
    `<g fill="${C.dim}">${idle}</g>\n${lit}\n${months.join('')}`, css);
}

const [a, b] = await Promise.all([languages(), activity()]);
await mkdir('assets', { recursive: true });
await writeFile('assets/stack.svg', stack());
await writeFile('assets/languages.svg', a);
await writeFile('assets/activity.svg', b);
console.log('Charts updated.');
