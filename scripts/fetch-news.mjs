// 育児・給付金関連ニュースを集めて news.json を更新する（GitHub Actionsで毎朝実行）
import { writeFileSync } from 'node:fs';

const QUERIES = ['育児 給付金', '子育て支援 制度', '墨田区 子育て', '東京都 子育て支援', '児童手当 育児休業給付', 'こどもNISA', '子育て お金 教育費', '学資保険 子ども 投資'];
const NAV = ['トップページ','応援サイト','皆さんへ','出産・子育て','子育て・教育'];
const EXCLUDE = ['キャンペーン','販売会社情報','ステッカー','進呈','プレゼント','口座開設で'];
const KEYWORDS = ['育児','子育て','給付','手当','保育','妊娠','出産','児童','こども','子ども','育休','産休','NISA','教育費','学資','貯蓄','投資'];

const decode = s => s.replace(/<!\[CDATA\[|\]\]>/g,'')
  .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
  .replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();

async function fetchText(url){
  const r = await fetch(url, {headers:{'user-agent':'sumida-teate news fetcher'}});
  if(!r.ok) throw new Error(url+' '+r.status);
  return await r.text();
}

function parseRss(xml, source){
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
    const b = m[1];
    const get = tag => { const x = b.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return x ? decode(x[1]) : ''; };
    const title = get('title'), url = get('link'), date = get('pubDate');
    const src = get('source') || source;
    if (title && url) items.push({title, url, source: src, date: date ? new Date(date).toISOString() : null});
  }
  return items;
}

const all = [];
for (const q of QUERIES){
  try {
    const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(q) + '&hl=ja&gl=JP&ceid=JP:ja';
    all.push(...parseRss(await fetchText(url), 'Googleニュース'));
  } catch(e){ console.error('skip', q, e.message); }
}
// こども家庭庁 新着（RSSがないため一覧ページから拾う。失敗しても続行）
try {
  const html = await fetchText('https://www.cfa.go.jp/news');
  for (const m of html.matchAll(/href="(\/[^"]+)"[^>]*>([^<]{8,80})</g)){
    const title = decode(m[2]);
    if (title.length>=15 && !NAV.some(k=>title.includes(k)) && KEYWORDS.some(k => title.includes(k)))
      all.push({title, url:'https://www.cfa.go.jp'+m[1], source:'こども家庭庁', date:null, official:true});
  }
} catch(e){ console.error('skip cfa', e.message); }

try {
  const html = await fetchText('https://www.city.sumida.lg.jp/kurashi/allNewsList.html');
  for (const m of html.matchAll(/href="([^"]+)"[^>]*>([\s\S]{8,200}?)<\/a>/g)){
    const title = decode(m[2].replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ');
    if (title.length>=15 && !NAV.some(k=>title.includes(k)) && KEYWORDS.some(k => title.includes(k)))
      all.push({title, url: m[1].startsWith('http') ? m[1] : 'https://www.city.sumida.lg.jp'+m[1], source:'墨田区', date:null, official:true});
  }
} catch(e){ console.error('skip sumida', e.message); }

const seen = new Set(), items = [];
const ordered = [...all.filter(i=>i.official), ...all.filter(i=>!i.official).sort((a,b)=>(b.date||'').localeCompare(a.date||''))];
let officialCount = 0;
for (const it of ordered){
  if (it.official && officialCount >= 5) continue;
  const key = it.title.split(' - ')[0].replace(/\s+/g,'');
  if (seen.has(key)) continue;
  if (!KEYWORDS.some(k => it.title.includes(k))) continue;
  if (EXCLUDE.some(k => it.title.includes(k))) continue;
  seen.add(key); items.push(it); if (it.official) officialCount++;
  if (items.length >= 20) break;
}
if (!items.length){ console.error('no items; keep existing news.json'); process.exit(0); }
writeFileSync(new URL('../news.json', import.meta.url),
  JSON.stringify({updated: new Date().toISOString(), items}, null, 2) + '\n');
console.log('wrote', items.length, 'items');
