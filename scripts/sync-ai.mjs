// Sync ConnersHua/RuleGo AI rules while preserving personal provider sections.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const SOURCE='https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Extra/AI.list';
const GEOSITE_AI = 'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/classical/category-ai-!cn.list';
export const PERSONAL='config/AI-personal.list';
const HEADERS=['OpenAI','OpenRouter'];
export function sections(text) {
  const normalized=text.replace(/\r\n/g,'\n');
  const matches=[...normalized.matchAll(/^# ([^>\n][^\n]*)$/gm)].filter(m=>!/^(?:DOMAIN|DOMAIN-SUFFIX|DOMAIN-KEYWORD|DOMAIN-WILDCARD)\s*,/.test(m[1]));
  if(!matches.length) throw new Error('No provider section headers');
  return {
    prefix:normalized.slice(0,matches[0].index),
    parts:matches.map((m,i)=>({
      name:m[1].trim(),
      text:normalized.slice(m.index,matches[i+1]?.index ?? normalized.length)
    }))
  };
}
function validateLines(text) {
  if(/<!doctype|<html/i.test(text)) throw new Error('Unexpected HTML');
  for(const line of text.split('\n')) {
    const value=line.trim();
    if(!value || value.startsWith('#')) continue;
    if(!/^(DOMAIN|DOMAIN-SUFFIX|DOMAIN-KEYWORD|DOMAIN-WILDCARD),[^,\s]+(?:,extended-matching)?$/.test(value)) {
      throw new Error('Unexpected rule syntax: '+line);
    }
  }
}
export function mergeRules(upstream,personal) {
  validateLines(upstream);
  validateLines(personal);
  const source=sections(upstream),custom=sections(personal);
  if(upstream.split('\n').filter(line=>/^(DOMAIN|DOMAIN-SUFFIX|DOMAIN-KEYWORD|DOMAIN-WILDCARD),/.test(line)).length<30) {
    throw new Error('Unexpectedly small upstream rule set');
  }
  if(custom.prefix.trim() || custom.parts.length!==2 ||
    HEADERS.some(name=>custom.parts.filter(s=>s.name===name).length!==1)) throw new Error('Personal file must contain only OpenAI and OpenRouter sections');
  const replacements=new Map(custom.parts.map(part=>[part.name,part.text.trimEnd()+'\n\n']));
  for(const name of HEADERS) {
    if(source.parts.filter(part=>part.name===name).length!==1) throw new Error('Missing or duplicate upstream section: '+name);
  }
  const merged=source.prefix+source.parts.map(part=>replacements.get(part.name) ?? part.text).join('');
  const output=sections(merged);
  // Validate the unchanged text of every other section, including future additions.
  for(let i=0;i<source.parts.length;i++) {
    const before=source.parts[i],after=output.parts[i];
    if(!after || before.name!==after.name) throw new Error('Provider order mismatch');
    if(!HEADERS.includes(before.name) && before.text!==after.text) throw new Error('Non-personal section changed: '+before.name);
    if(HEADERS.includes(before.name) && after.text!==replacements.get(before.name)) throw new Error('Personal section mismatch: '+before.name);
  }
  if(output.parts.length!==source.parts.length) throw new Error('Unexpected provider sections');
  return merged;
}
// More specific product labels for the otherwise flat source groups.
function product(provider, rule) {
  const host = rule.split(',')[1].toLowerCase();
  if (provider === 'Alphabet') {
    if (host === 'apigee.com') return 'Apigee';
    if (host === 'appspot.com') return 'App Engine';
    if (['blogger.com','.blogspot.'].includes(host)) return 'Blogger';
    if (host === 'tenor.com') return 'Tenor';
    if (['go.dev','golang.org'].includes(host)) return 'Go';
    if (host === 'gmail') return 'Gmail';
    return 'Google';
  }
  if (provider === 'Meta') {
    if (host.includes('instagram')) return 'Instagram';
    if (host.includes('whatsapp')) return 'WhatsApp';
    if (host.startsWith('threads.')) return 'Threads';
    if (['m.me','messenger.com'].includes(host)) return 'Messenger';
    if (host.includes('oculus')) return 'Oculus';
    if (/^(fb|facebook|\.facebook)/.test(host)) return 'Facebook';
  }
  if (provider === 'Microsoft') {
    if (host.includes('github')) return 'GitHub';
    if (host.includes('xboxlive')) return 'Xbox';
    if (host.includes('onedrive')) return 'OneDrive';
    if (host === 'bing.com') return 'Bing';
    if (['linkedin.com','licdn.com'].includes(host)) return 'LinkedIn';
    if (host === 'msn.com') return 'MSN';
  }
  if (provider === 'xAI' && /^(periscope\.tv|pscp\.tv|t\.co|tweetdeck\.com|twimg\.(co|com)|twitpic\.com|twitter\.(com|jp)|vine\.co|x\.com)$/.test(host)) return 'X (Twitter)';
  return provider;
}

// The unlabeled Proxy prefix uses service names where known and the exact host otherwise.
const prefixLabels = new Map();
for (const row of `
Z-Library|singlelogin.me
Lianhe Zaobao|zaobao.com zaobao.com.sg
500px|500px.com
9GAG|9gag.com 9cache.com
ABC|abc.com
Anchor|anchor.fm
Anna's Archive|annas-archive.org
Alliance for Open Media|aomedia.org
APKMirror|apkmirror.com
APKPure|apkpure.com
Internet Archive|archive.org
Archive of Our Own|archiveofourown.org
ArtStation|artstation.com
AVG|avg.com
Axios|axios.com
Bandcamp|bandcamp.com
BandwagonHost|bandwagonhost.com
BBC|bbc.com
Behance|behance.net
Bitly|bit.ly
BitTorrent|bittorrent.com
Box|box.com
Brave|brave.com
Bluesky|bsky.app bsky.network bsky.social
CacheFly|cachefly.com cachefly.net
ChatPDF|chatpdf.com
Civitai|civitai.com
CloudCone|cloudcone.com
Course Hero|coursehero.com
C-SPAN|c-span.org
Dailymotion|dailymotion.com
Dashlane|dashlane.com
DeviantArt|deviantart.com deviantart.net
Dify|dify.ai
Docker|docker.com docker.io
Dow Jones|dowjones.com
DuckDuckGo|duckduckgo.com
edX|edx-cdn.org
F-Droid|f-droid.org
Feedly|feedly.com
Flickr|flickr.com
Flipboard|flipboard.com
Forbes|forbes.com
Foreign Affairs|foreignaffairs.com
Foreign Policy|foreignpolicy.com
Generated Photos|generated.photos
GitHub|git.io
GitLab|gitlab.com
GoDaddy|godaddy.com x.co
GraphQL|graphql.org
Heroku|heroku.com herokuapp.com
Hugging Face|huggingface.co
Imgur|imgur.com
Inoreader|inoreader.com
Mastodon|joinmastodon.org
Listen Notes|listennotes.com
MEGA|mega.co.nz mega.io mega.nz
MetaMask|metamask.io
Myspace|myspace.com myspacecdn.com
NBC News|nbcnews.com
New Statesman|newstatesman.com
The New Yorker|newyorker.com
OpenVPN|openvpn.net
Pocket Casts|pocketcasts.com
Poe|poe.com
Proton|proton.me
qBittorrent|qbittorrent.org
Quora|quora.com quoracdn.net
Resilio|getsync.com resilio.com
RSSHub|rsshub.app
RustDesk|rustdesk.com
Signal|signal.org
South China Morning Post|scmp.com
Speaker Deck|speakerdeck.com
The Guardian|theguardian.com
The Movie Database|themoviedb.org
TheTVDB|thetvdb.com
Tor Project|torproject.org
TradingView|tradingview.com
Trust Wallet|trustwallet.com
V2EX|v2ex.com
Vercel|vercel.app
WireGuard|wireguard.com
The Wall Street Journal|wsj.com wsj.net
jsDelivr|cdn.jsdelivr.net
Statically|cdn.statically.io
Sukka|lab.skk.moe
Let's Encrypt|ocsp.int-x3.letsencrypt.org
Arc|search.arc.net
`.trim().split('\n')) {
  const [name, hosts] = row.split('|');
  for (const host of hosts.split(' ')) prefixLabels.set(host,name);
}

export function supplement(ai, google, proxy, paypal, tiktok, tmobile, youtubeRules = new Set(), proxyOnly = new Set()) {
  const parsed = sections(ai.replace(/^# Google$/m, '# Alphabet'));
  parsed.parts = parsed.parts.filter(part => part.name !== 'Doubao');
  const known = new Set(ai.split(/\r?\n/).map(line => line.trim().replace(/^#\s*/, '').toLowerCase()));
  const anthropic = parsed.parts.find(part => part.name === 'Anthropic');
  const claudeHeader = /^# > Claude$/m;
  if (!anthropic || !claudeHeader.test(anthropic.text)) throw new Error('Missing Claude section');
  const captchaRule = 'DOMAIN-SUFFIX,hcaptcha.com';
  if (!anthropic.text.split('\n').some(line => line.trim().toLowerCase() === captchaRule.toLowerCase())) {
    anthropic.text = anthropic.text.replace(claudeHeader, '# > Claude\n' + captchaRule);
  }
  known.add(captchaRule.toLowerCase());
  const groups = new Map(['Alphabet','Meta','Microsoft','xAI'].map(name => [name,new Map()]));
  const extraGroups = new Map();
  function add(provider, raw, destination = groups.get(provider)) {
    const rule = raw.split(/\s+\/\//)[0].trim();
    if (!rule || rule.startsWith('#') || known.has(rule.toLowerCase()) || proxyOnly.has(rule.toLowerCase())) return;
    if (!/^[A-Z][A-Z0-9-]*,[^\s,]+(?:,[^\s,]+)*$/.test(rule)) throw new Error('Invalid supplement: ' + rule);
    const label = product(provider,rule);
    const additions = destination;
    if (!additions.has(label)) additions.set(label,[]);
    additions.get(label).push(rule);
    known.add(rule.toLowerCase());
  }
  for (const [name,header,source] of [
    ['PayPal','# > PayPal',paypal],
    ['TikTok','# > TikTok',tiktok],
    ['T-Mobile','# > T-Mobile / Ultra Mobile',tmobile]
  ]) {
    const imported = new Map();
    for (const line of source.split(/\r?\n/)) add(name,line,imported);
    const rules = imported.get(name);
    if (rules) parsed.parts.push({name,text:[header,...rules].join('\n')});
  }
  for (const line of google.split(/\r?\n/)) {
    if (!youtubeRules.has(line.trim().toLowerCase())) add('Alphabet',line);
  }
  let group, inTail = false, inTelegram = false;
  for (const line of proxy.split(/\r?\n/)) {
    const header = line.match(/^#\s*>\s*(.+?)\s*$/);
    const category = line.match(/^#\s*---\((.+?)\)---\s*$/);
    if (header) {
      group = header[1];
      if (group === 'Akamai') inTail = true;
    } else if (category) {
      group = category[1];
      inTelegram = group === 'Telegram';
    } else if (/^#\s*-{3,}\s*$/.test(line)) {
      group = undefined;
      inTelegram = false;
    } else if (/^# [^,]+$/.test(line)) {
      group = line.slice(2).trim().replace(/^\((.*)\)$/, '$1');
    } else if (!inTelegram && groups.has(group)) {
      add(group,line);
    } else if (inTail && group && !inTelegram && group !== 'Telegram') {
      const host = line.split(/\s+\/\//)[0].trim().split(',')[1];
      add(prefixLabels.get(host) || group,line,extraGroups);
    }
  }
  if (!inTail) throw new Error('Missing Proxy group: Akamai');
  for (const [name, additions] of groups) {
    if (!additions.size) continue;
    const part = parsed.parts.find(p => p.name === name);
    if (!part) throw new Error('Missing Intelligence provider: ' + name);
    const lines = part.text.trimEnd().split('\n');
    for (const [label,rules] of additions) {
      const header = '# > ' + label;
      const start = lines.indexOf(header);
      if (start < 0) lines.push(header,...rules);
      else {
        let end = start + 1;
        while (end < lines.length && !lines[end].startsWith('# > ')) end++;
        lines.splice(end,0,...rules);
      }
    }
    part.text = lines.join('\n') + (part === parsed.parts.at(-1) ? '\n' : '\n\n');
  }
  const meta = parsed.parts.find(part => part.name === 'Meta');
  if (meta) {
    const lines = meta.text.trimEnd().split('\n').slice(1);
    const muse = ['muse.ai','accountkit.com','f8.com','meta.com','readyatdawn.com','rocksdb.org']
      .map(host => 'DOMAIN-SUFFIX,' + host).filter(rule => lines.includes(rule));
    const rest = lines.filter(line => !muse.includes(line));
    // Drop subsection titles emptied by regrouping.
    const body = rest.filter((line,i) => !line.startsWith('# > ') ||
      (rest[i+1] && !rest[i+1].startsWith('# > ')));
    if (muse.length && body.length && !body[0].startsWith('#')) body.unshift('# > Meta');
    meta.text = ['# Meta', ...(muse.length ? ['# > Muse', ...muse] : []), ...body].join('\n')
      + (meta === parsed.parts.at(-1) ? '\n' : '\n\n');
  }
  const prefixGroups = new Map();
  for (const raw of proxy.split(/\r?\n/)) {
    if (raw.trim() === '# > Akamai') break;
    const rule = raw.split(/\s+\/\//)[0].trim();
    if (!rule || rule.startsWith('#') || known.has(rule.toLowerCase())) continue;
    const host = rule.split(',')[1];
    add(prefixLabels.get(host) || host, rule, prefixGroups);
  }
  // Prefer a service's existing location over a newly imported group.
  for (const [label, rules] of prefixGroups) {
    const existing = [...extraGroups.keys()].find(name => name.toLowerCase() === label.toLowerCase());
    if (existing) {
      extraGroups.get(existing).push(...rules);
      prefixGroups.delete(label);
    }
  }
  for (const incoming of [extraGroups, prefixGroups]) {
    for (const [label, rules] of incoming) {
      for (const part of parsed.parts) {
        const lines = part.text.trimEnd().split('\n');
        let start = lines.findIndex(line => line.toLowerCase() === '# > ' + label.toLowerCase());
        if (start < 0 && part.name.toLowerCase() === label.toLowerCase()) start = 0;
        if (start < 0) continue;
        let end = start + 1;
        while (end < lines.length && !lines[end].startsWith('# > ')) end++;
        lines.splice(end,0,...rules);
        part.text = lines.join('\n') + (part === parsed.parts.at(-1) ? '\n' : '\n\n');
        incoming.delete(label);
        break;
      }
    }
  }
  // Keep the user's Apple and Amazon blocks together before Anthropic.
  const apple = parsed.parts.find(part => part.name === 'Apple Intelligence');
  if (!apple) throw new Error('Missing Apple Intelligence insertion point');
  let appleText = '# Apple\n' + apple.text.trimEnd();
  for (const label of ['Apple','News','Amazon']) {
    const rules = extraGroups.get(label);
    if (!rules) continue;
    appleText += (label === 'Amazon' ? '\n\n' : '\n') + ['# > ' + label,...rules].join('\n');
    extraGroups.delete(label);
  }
  apple.text = appleText + '\n\n';
  if (prefixGroups.size) {
    const ordered = [...prefixGroups].sort(([a],[b]) => a.localeCompare(b,'en'));
    const prefix = ordered.map(([label,rules]) => ['# > ' + label,...rules].join('\n')).join('\n\n');
    apple.text = prefix + '\n\n' + apple.text;
  }
  const preferred = ['Apple Intelligence','Anthropic','OpenAI','OpenRouter','Alphabet','Meta',
    'Microsoft','xAI','Cloudflare','PayPal','TikTok','T-Mobile','Cursor','Zed','Groq','JetBrains AI','Perplexity'];
  const rank = new Map(preferred.map((name,index) => [name,index]));
  parsed.parts.sort((a,b) => (rank.get(a.name) ?? preferred.length) - (rank.get(b.name) ?? preferred.length));
  const base = parsed.prefix + parsed.parts.map(part => part.text.trimEnd()).join('\n\n') + '\n';
  if (!extraGroups.size) return base;
  const sorted = [...extraGroups].sort(([a],[b]) => a.localeCompare(b,'en'));
  return base.trimEnd() + '\n\n' + sorted.map(([label,rules]) =>
    ['# > ' + label,...rules].join('\n')).join('\n\n') + '\n';
}
function missingDomainRules(text, rules) {
  const existing = text.split('\n').filter(line => line && !line.startsWith('#')).map(line => line.toLowerCase().split(','));
  const missing = [];
  for (const rule of rules) {
    const [kind, host, option] = rule.toLowerCase().split(',');
    const covered = existing.some(([type, value, flag]) => (!option || option === flag) && (
      (type === kind && value === host) ||
      (['domain','domain-suffix'].includes(kind) && (
        (type === 'domain-keyword' && host.includes(value)) ||
        (type === 'domain-suffix' && (host === value || host.endsWith('.' + value)))
      ))
    ));
    if (!covered) {
      missing.push(rule);
      existing.push([kind,host,option]);
    }
  }
  return missing;
}

// Match the Geosite2Surge approximation. Surge wildcards cannot require digits.
const chatgptPattern = String.raw`DOMAIN-REGEX,^chatgpt-async-webps-prod-\S+-\d+\.webpubsub\.azure\.com$`;
export function insertGeositeAI(text, source) {
  const disabled = new Set(text.split(/\r?\n/)
    .filter(line => /^#\s*DOMAIN/.test(line))
    .map(line => line.replace(/^#\s*/, '').trim().toLowerCase()));
  const rules = [];
  for (const raw of source.split(/\r?\n/)) {
    const rule = raw.trim();
    if (!rule || rule.startsWith('#')) continue;
    if (rule === chatgptPattern) {
      rules.push('DOMAIN-WILDCARD,chatgpt-async-webps-prod-?*-?*.webpubsub.azure.com');
    } else if (/^DOMAIN(?:-SUFFIX)?,[a-z0-9_-]+(?:\.[a-z0-9_-]+)+$/i.test(rule)) {
      rules.push(rule);
    } else {
      throw new Error('Unsupported category-ai-!cn rule: ' + rule);
    }
  }
  const missing = missingDomainRules(text, rules.filter(rule => !disabled.has(rule.toLowerCase())));
  if (!missing.length) return text;
  return text.trimEnd() + '\n\n# > Geosite category-ai-!cn\n' + missing.join('\n') + '\n';
}

export function insertYouTube(text, source) {
  validateLines(source);
  const rules = source.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
  if (!rules.length || !source.startsWith('# > YouTube')) throw new Error('Invalid YouTube ruleset');
  const missing = missingDomainRules(text, rules);
  if (!missing.length) return text;
  const parts = sections(text);
  const alphabet = parts.parts.find(part => part.name === 'Alphabet');
  if (!alphabet) throw new Error('Missing Alphabet section');
  const lines = alphabet.text.trimEnd().split('\n');
  const gmail = lines.indexOf('# > Gmail');
  lines.splice(gmail < 0 ? lines.length : gmail, 0, '# > YouTube', ...missing);
  alphabet.text = lines.join('\n') + (alphabet === parts.parts.at(-1) ? '\n' : '\n\n');
  return parts.prefix + parts.parts.map(part => part.text).join('');
}
async function download(url) {
  let upstream,last;
  for(let attempt=0;attempt<3;attempt++) {
    try {
      const response=await fetch(url,{headers:{'User-Agent':'Surge'},signal:AbortSignal.timeout(30000)});
      if(!response.ok) throw new Error('HTTP '+response.status);
      upstream=await response.text();
      break;
    } catch(error) {last=error;}
  }
  if(!upstream) throw last || new Error('Empty upstream');
  return upstream;
}

export async function main() {
  const manifest = JSON.parse(await readFile('config/Upstream-mirrors.json','utf8'));
  const proxySpec = manifest.find(spec => spec.path === 'Ruleset/Proxy.list');
  const paypalSpec = manifest.find(spec => spec.path === 'Ruleset/PayPal.list');
  const [upstream,personal,google,proxy,paypal,tmobile,youtube,streaming,geosite] = await Promise.all([
    download(SOURCE),readFile(PERSONAL,'utf8'),readFile('Ruleset/Google.list','utf8'),download(proxySpec.url),download(paypalSpec.url),
    readFile('Ruleset/T-Mobile.list','utf8'),readFile('Ruleset/Streaming/YouTube.list','utf8'),
    download('https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Extra/Streaming/!CN.list'),
    download(GEOSITE_AI)
  ]);
  if (proxy.split(/\r?\n/,1)[0] !== proxySpec.header ||
      proxy.split(/\r?\n/).filter(line => line.startsWith('DOMAIN')).length < proxySpec.minimum)
    throw new Error('Invalid upstream Proxy rules');
  if (paypal.split(/\r?\n/,1)[0] !== paypalSpec.header ||
      !paypal.split(/\r?\n/).some(line => /^(?:USER-AGENT|DOMAIN(?:-SUFFIX)?),/.test(line)))
    throw new Error('Invalid upstream PayPal rules');
  const youtubeRules = new Set(youtube.split(/\r?\n/).map(line => line.trim().toLowerCase()));
  const proxyOnly = new Set(Object.values(proxySpec.before_telegram).map(rule => rule.toLowerCase()));
  const tiktokSections = streaming.split(/^(?=# (?:> |\())/m)
    .filter(block => /^# > TikTok[ \t]*\r?$/m.test(block));
  if (tiktokSections.length !== 1 || !/^DOMAIN(?:-[A-Z]+)?,/m.test(tiktokSections[0]))
    throw new Error('Missing, empty or duplicate upstream TikTok section');
  const base=supplement(mergeRules(upstream,personal),google,proxy,paypal,tiktokSections[0],tmobile,youtubeRules,proxyOnly);
  if (geosite.split(/\r?\n/).filter(line => line.startsWith('DOMAIN')).length < 100)
    throw new Error('Unexpectedly small category-ai-!cn list');
  const result = insertGeositeAI(insertYouTube(base,youtube), geosite);
  const output='Ruleset/Intelligence.list';
  await writeFile(output+'.tmp',result);
  await rename(output+'.tmp',output);
  const sha=createHash('sha256').update(upstream).digest('hex');
  console.log('Synced '+sections(result).parts.length+' providers; preserved personal OpenAI and OpenRouter. Upstream SHA-256: '+sha);
}
if(globalThis.process?.argv?.[1] && import.meta.url===pathToFileURL(globalThis.process.argv[1]).href) await main();
