import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRules,sections,insertGeositeAI } from './sync-ai.mjs';
const upstream='# First\n'+Array.from({length:30},(_,i)=>'DOMAIN,host'+i+'.test').join('\n')+'\n\n# OpenAI\nDOMAIN,upstream-openai.test\n\n# OpenRouter\nDOMAIN,upstream-router.test\n\n# Last\nDOMAIN,tail.test\n';
const personal='# OpenAI\n#DOMAIN,disabled.test\n# DOMAIN,disabled-with-space.test\nDOMAIN,personal-openai.test\n# OpenRouter\nDOMAIN,personal-router.test\n';
test('replaces only the two personal sections, preserving comments',()=>{
 const result=mergeRules(upstream,personal);
 assert.ok(result.includes('#DOMAIN,disabled.test'));
 assert.ok(result.includes('DOMAIN,personal-openai.test'));
 assert.ok(!result.includes('upstream-openai.test'));
 assert.ok(!result.includes('upstream-router.test'));
 const before=sections(upstream).parts,after=sections(result).parts;
 for(let i=0;i<before.length;i++)if(['First','Last'].includes(before[i].name))assert.equal(before[i].text,after[i].text);
 assert.equal(mergeRules(upstream,personal),result);
});
test('new upstream provider and changed non-personal rules sync automatically',()=>{
 const next=upstream.replace('DOMAIN,tail.test','DOMAIN,new-tail.test')+'\n# Future Provider\nDOMAIN,new-provider.test\n';
 const result=mergeRules(next,personal);
 assert.ok(result.endsWith('# Future Provider\nDOMAIN,new-provider.test\n'));
 assert.ok(result.includes('DOMAIN,new-tail.test'));
 assert.ok(result.includes('DOMAIN,personal-router.test'));
});
test('a provider inserted between the personal sections is not swallowed',()=>{
 const next=upstream.replace('# OpenRouter','# New Between\nDOMAIN,between.test\n\n# OpenRouter');
 assert.ok(mergeRules(next,personal).includes('# New Between\nDOMAIN,between.test\n\n'));
});
test('missing or duplicate boundary fails instead of overwriting personal rules',()=>{
 assert.throws(()=>mergeRules(upstream.replace('# OpenAI','# Renamed'),personal),/Missing or duplicate/);
 assert.throws(()=>mergeRules(upstream+'\n# OpenAI\nDOMAIN,duplicate.test\n',personal),/Missing or duplicate/);
});
test('invalid personal scope, HTTP error pages, and partial downloads fail',()=>{
 assert.throws(()=>mergeRules(upstream,personal+'\n# Extra\nDOMAIN,extra.test\n'),/Personal file/);
 assert.throws(()=>mergeRules('<html>Error</html>',personal),/HTML/);
 assert.throws(()=>mergeRules('# OpenAI\nDOMAIN,short.test',personal),/small upstream/);
});
test('personal edits become the new preserved values',()=>{
 const changed=personal.replace('personal-openai.test','new-personal.test');
 const result=mergeRules(upstream,changed);
 assert.ok(result.includes('DOMAIN,new-personal.test'));
 assert.ok(!result.includes('DOMAIN,personal-openai.test'));
});

test('Geosite supplements preserve exclusions and distinguish hosts from suffixes', () => {
  const base = 'DOMAIN,example.org\nDOMAIN-SUFFIX,existing.net\nDOMAIN-KEYWORD,google\n# DOMAIN,disabled.example\n';
  const rules = ['DOMAIN-SUFFIX,example.org','DOMAIN,api.existing.net','DOMAIN-SUFFIX,gemini.google.com',
    'DOMAIN,disabled.example','DOMAIN-SUFFIX,muse.ai','DOMAIN-SUFFIX,muse.ai'].join('\n');
  const result = insertGeositeAI(base, rules);
  assert.equal(result, base + '\n# > example.org\nDOMAIN-SUFFIX,example.org\n\n# > muse.ai\nDOMAIN-SUFFIX,muse.ai\n');
  assert.equal(insertGeositeAI(result, rules), result);
});

test('Geosite converts the ChatGPT pattern and rejects unexpected rules', () => {
  const pattern = String.raw`DOMAIN-REGEX,^chatgpt-async-webps-prod-\S+-\d+\.webpubsub\.azure\.com$`;
  assert.match(insertGeositeAI('', pattern), /DOMAIN-WILDCARD,chatgpt-async-webps-prod-\?\*-\?\*\.webpubsub\.azure\.com/);
  for (const line of ['DOMAIN-REGEX,^unknown$', 'DOMAIN,host.example,REJECT', '<html>']) {
    assert.throws(() => insertGeositeAI('', line), /Unsupported/);
  }
});

test('Geosite reuses product and provider headings and respects Proxy ownership', () => {
  const base = '# Anthropic\n# > Claude\nDOMAIN-SUFFIX,claude.ai\n\n# Meta\n# > Muse\nDOMAIN-SUFFIX,muse.ai\n# > Meta\nDOMAIN-SUFFIX,meta.ai\n\n# xAI\nDOMAIN-SUFFIX,x.ai\n# > X (Twitter)\nDOMAIN-SUFFIX,x.com\n';
  const source = ['grokbot.com','llama.com','claude.app','dify.ai','api.claude.ai','claude.app','suno.com','suno.ai']
    .map(host => 'DOMAIN-SUFFIX,' + host).join('\n');
  const result = insertGeositeAI(base, source, ['DOMAIN-SUFFIX,dify.ai']);
  const expected = base.replace('claude.ai', 'claude.ai\nDOMAIN-SUFFIX,claude.app')
    .replace('meta.ai', 'meta.ai\nDOMAIN-SUFFIX,llama.com')
    .replace('x.ai', 'x.ai\nDOMAIN-SUFFIX,grokbot.com') + '\n# > Suno\nDOMAIN-SUFFIX,suno.com\nDOMAIN-SUFFIX,suno.ai\n';
  assert.equal(result, expected);
  assert.equal(insertGeositeAI(result, source, ['DOMAIN-SUFFIX,dify.ai']), result);
  assert.equal(insertGeositeAI(base, 'DOMAIN-SUFFIX,api.claude.ai'), base);
});
