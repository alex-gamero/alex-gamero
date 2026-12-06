// Draws my contribution graph as a night sky. Every day is a star. Busier days shine brighter,
// and the three busiest days of each month are joined into a small constellation.
// Usage: GITHUB_TOKEN=... node scripts/sky.mjs <user> > dist/sky.svg
//        node scripts/sky.mjs <user> --from calendar.json > sky.svg   (offline, for testing)
import { readFileSync } from 'node:fs';

const user = process.argv[2] || 'alex-gamero';
const fromIndex = process.argv.indexOf('--from');

async function loadCalendar() {
  if (fromIndex > 0) return JSON.parse(readFileSync(process.argv[fromIndex + 1], 'utf8'));
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}}}}`;
  const response = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: user } }),
  });
  const json = await response.json();
  if (!json.data?.user) throw new Error('GitHub did not return a calendar: ' + JSON.stringify(json.errors ?? json));
  return json.data.user.contributionsCollection.contributionCalendar;
}

// Small deterministic jitter so the grid reads like a sky, not a table.
function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

const W = 900, TOP = 46, CELL = 15.2, LEFT = 46;
const GOLD = '#f2d38a', TEXT = '#e6ebff', ICE = '#b9c7ff', DIM = '#5d6890', MUTED = '#9aa5c4';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function sparkle(x, y, r, extra = '') {
  const k = r * 0.28;
  return `<path d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z" fill="${GOLD}"${extra}/>`;
}

const calendar = await loadCalendar();
const days = [];
calendar.weeks.forEach((week, w) => week.contributionDays.forEach((day) => {
  const d = new Date(day.date + 'T00:00:00Z').getUTCDay();
  const jx = (hash(day.date) - 0.5) * 6, jy = (hash(day.date + 'y') - 0.5) * 6;
  days.push({ ...day, x: +(LEFT + w * CELL + jx).toFixed(1), y: +(TOP + d * CELL + jy).toFixed(1) });
}));

const stars = days.map((day) => {
  const delay = (hash(day.date + 't') * 5).toFixed(1);
  switch (day.contributionLevel) {
    case 'NONE': return `<circle cx="${day.x}" cy="${day.y}" r=".8" fill="#fff" opacity=".12"/>`;
    case 'FIRST_QUARTILE': return `<circle cx="${day.x}" cy="${day.y}" r="1.2" fill="#fff" opacity=".45"/>`;
    case 'SECOND_QUARTILE': return `<circle cx="${day.x}" cy="${day.y}" r="1.6" fill="#fff" opacity=".7"/>`;
    case 'THIRD_QUARTILE': return `<circle cx="${day.x}" cy="${day.y}" r="2.1" fill="${TEXT}" class="tw" style="animation-delay:-${delay}s"/>`;
    default: return sparkle(day.x, day.y, 5.5, ` class="tw" style="animation-delay:-${delay}s"`);
  }
});

// One constellation per month: its three busiest days, joined in date order.
const byMonth = new Map();
for (const day of days) {
  if (!day.contributionCount) continue;
  const key = day.date.slice(0, 7);
  if (!byMonth.has(key)) byMonth.set(key, []);
  byMonth.get(key).push(day);
}
const lines = [];
for (const list of byMonth.values()) {
  const top = list.sort((a, b) => b.contributionCount - a.contributionCount).slice(0, 3)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (let i = 1; i < top.length; i++) {
    lines.push(`<line x1="${top[i - 1].x}" y1="${top[i - 1].y}" x2="${top[i].x}" y2="${top[i].y}" stroke="${ICE}" stroke-opacity=".3" stroke-width="1"/>`);
  }
}

// Month labels under the first week that starts in that month.
const labels = [];
let lastMonth = -1;
calendar.weeks.forEach((week, w) => {
  const m = new Date(week.contributionDays[0].date + 'T00:00:00Z').getUTCMonth();
  if (m !== lastMonth && w < calendar.weeks.length - 2) {
    labels.push(`<text x="${LEFT + w * CELL}" y="${TOP + 7 * CELL + 14}" font-size="11" fill="${DIM}">${MONTHS[m]}</text>`);
    lastMonth = m;
  }
});

const busiest = days.reduce((a, b) => (b.contributionCount > a.contributionCount ? b : a), days[0]);
const H = TOP + 7 * CELL + 46;
const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
process.stdout.write(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}">
<style>.tw{animation:tw 3.2s ease-in-out infinite alternate}@keyframes tw{from{opacity:.35}to{opacity:1}}</style>
<rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="12" fill="#0f1629" stroke="#1e2945" stroke-width="1.5"/>
<text x="${LEFT - 6}" y="28" font-size="14" fill="${TEXT}" font-weight="600">${calendar.totalContributions.toLocaleString('en-US')} contributions in the last year</text>
<text x="${W - 40}" y="28" font-size="12" fill="${MUTED}" text-anchor="end">brightest day: ${busiest.contributionCount} on ${busiest.date}</text>
${lines.join('\n')}
${stars.join('\n')}
${labels.join('\n')}
<text x="${W - 40}" y="${H - 12}" font-size="11" fill="${DIM}" text-anchor="end">each star is a day · the busiest days of each month form a constellation</text>
</svg>
`);
