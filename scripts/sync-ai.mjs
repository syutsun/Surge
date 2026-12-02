// Sync ConnersHua/RuleGo AI rules while preserving personal provider sections.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const SOURCE='https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Extra/AI.list';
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
// Proxy mixes AI products with unrelated services from the same companies.
const productDomains = {
  'chatpdf.com':'ChatPDF', 'civitai.com':'Civitai', 'cutout.pro':'Cutout.Pro',
  'devv.ai':'Devv', 'dify.ai':'Dify', 'generated.photos':'Generated Photos',
  'glarity.app':'Glarity', 'huggingface.co':'Hugging Face', 'monica.im':'Monica',
  'podwise.ai':'Podwise', 'poe.com':'Poe', 'typeset.io':'SciSpace',
  'writesonic.com':'Writesonic', 'you.com':'You.com',
  'grok.com':'xAI', 'x.ai':'xAI', 'meta.ai':'Meta', 'copilot.microsoft.com':'Copilot',
  'perplexity.ai':'Perplexity'
};
const aiOnlyGroups = new Set(['OpenAI','ChatGPT','OpenRouter','Anthropic','Claude',
  'GitHub Copilot','Copilot','Perplexity','Cursor','Groq', ...Object.values(productDomains)]);
aiOnlyGroups.delete('xAI');
aiOnlyGroups.delete('Meta');

export function supplementFromProxy(ai, proxy) {
  const lines = ai.trimEnd().split('\n');
  const active = lines.filter(line => line.startsWith('DOMAIN')).map(line => line.toLowerCase().split(','));
  const disabled = new Set(lines.filter(line => /^#\s*DOMAIN/.test(line)).map(line => line.replace(/^#\s*/, '').toLowerCase()));
  const additions = new Map();
  let group = '';
  for (const raw of proxy.split(/\r?\n/)) {
    const line = raw.split(' //')[0].trim();
    if (line.startsWith('#')) {
      if (!/^#\s*(?:DOMAIN|IP-|USER-AGENT)/.test(line)) group = line.match(/^# > (.+)$/)?.[1] || '';
      continue;
    }
    const [kind, value, option] = line.toLowerCase().split(',');
    if (!['domain','domain-suffix','domain-keyword','domain-wildcard'].includes(kind)) continue;
    const root = Object.keys(productDomains).find(domain => value === domain || value.endsWith('.' + domain));
    const service = root ? productDomains[root] : aiOnlyGroups.has(group) ? group : null;
    if (!service || disabled.has(line.toLowerCase())) continue;
    const covered = active.some(([type, host, flag]) => (!option || option === flag) && (
      (type === kind && host === value) ||
      (type === 'domain-keyword' && value.includes(host)) ||
      (type === 'domain-suffix' && ['domain','domain-suffix'].includes(kind) && (value === host || value.endsWith('.'+host)))
    ));
    if (covered) continue;
    if (!additions.has(service)) additions.set(service, []);
    additions.get(service).push(line);
    active.push([kind,value,option]);
  }
  if (!additions.size) return ai;
  for (const [service, rules] of additions) {
    const header = lines.findIndex(line => [`# ${service}`,`# > ${service}`].includes(line));
    if (header < 0) { lines.push('', '# > ' + service, ...rules); continue; }
    let end = header + 1;
    while (end < lines.length && !/^# (?!DOMAIN[^,]*,)/.test(lines[end])) end++;
    while (end > header + 1 && !lines[end-1].trim()) end--;
    lines.splice(end, 0, ...rules);
  }
  return lines.join('\n')+'\n';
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
  const [personal, upstream, proxy] = await Promise.all([
    readFile(PERSONAL,'utf8'), download(SOURCE),
    download('https://raw.githubusercontent.com/ConnersHua/RuleGo/master/Surge/Ruleset/Proxy.list')
  ]);
  if (!proxy.startsWith('# Proxy') || proxy.split('\n').filter(line => line.startsWith('DOMAIN')).length < 100)
    throw new Error('Invalid upstream Proxy rules');
  const result=supplementFromProxy(mergeRules(upstream,personal),proxy);
  const output='Ruleset/AI.list';
  await writeFile(output+'.tmp',result);
  await rename(output+'.tmp',output);
  const sha=createHash('sha256').update(upstream).digest('hex');
  console.log('Synced '+sections(result).parts.length+' providers; preserved personal OpenAI and OpenRouter. Upstream SHA-256: '+sha);
}
if(globalThis.process?.argv?.[1] && import.meta.url===pathToFileURL(globalThis.process.argv[1]).href) await main();
