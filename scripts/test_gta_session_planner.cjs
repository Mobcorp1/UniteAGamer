'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(process.argv.includes('--built') ? 'build/web' : 'web');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const {plan} = require(path.join(root,'public-assets/gta-session-planner.js'));
const target = (name, minutes, priority) => ({name,minutes,priority});
test('examples use only player-entered estimates; reserve excluded', () => {
 const targets=[target('A',20,5),target('B',15,4),target('C',25,2)];
 assert.deepEqual(plan(45,5,targets),{minutes:35,priority:9,reserved:5,remaining:5,selected:targets.slice(0,2),deferred:targets.slice(2)});
});
test('handles no feasible target, exact fit, all targets, ties and duplicate names',()=>{
 const a=target('A',10,5),b=target('A',5,3),c=target('C',5,2);
 assert.deepEqual(plan(10,0,[a,b,c]).selected,[b,c]);
 assert.equal(plan(10,10,[a]).selected.length,0);
 assert.deepEqual(plan(20,0,[a,b,c]).selected,[a,b,c]);
 assert.deepEqual(plan(10,0,[a,target('D',9,5)]).selected,[target('D',9,5)]);
 assert.deepEqual(plan(10,0,[a,target('D',10,5)]).selected,[a]);
 assert.equal(plan(10,0,[target('single',2,5)]).priority,5);
});
test('rejects missing, fractional, non-finite and out-of-range input',()=>{
 const t=target('A',5,5);
 for(const [b,r,ts] of [[0,0,[t]],[721,0,[t]],[10,11,[t]],[10,-1,[t]],[10,1.2,[t]],[NaN,0,[t]],[10,0,[]],[10,0,[target(' ',5,5)]],[10,0,[target('A',0,5)]],[10,0,[target('A',1.2,5)]],[10,0,[target('A',5,6)]],[10,0,[target('A',5,Infinity)]],[10,0,Array(17).fill(t)]]) assert.throws(()=>plan(b,r,ts));
});
test('bounded dynamic programming matches independent exhaustive optima',()=>{
 let state=44;
 const rand=n=>(state=(Math.imul(state,1664525)+1013904223)>>>0)%n;
 for(let c=0;c<120;c++){
  const budget=1+rand(80),reserve=rand(budget+1),targets=Array.from({length:1+rand(9)},(_,i)=>target('T'+i,1+rand(25),1+rand(5)));
  const choices=[];
  for(let mask=0;mask<2**targets.length;mask++){
   const picks=targets.filter((_,i)=>mask&(1<<i)),m=picks.reduce((s,x)=>s+x.minutes,0),p=picks.reduce((s,x)=>s+x.priority,0);
   if(m<=budget-reserve)choices.push({m,p,picks});
  }
  choices.sort((a,b)=>b.p-a.p||b.picks.length-a.picks.length||a.m-b.m||a.picks.map(t=>t.name).join().localeCompare(b.picks.map(t=>t.name).join()));
  const actual=plan(budget,reserve,targets),expected=choices[0];
  assert.deepEqual(actual.selected,expected.picks);
  assert.equal(actual.minutes+actual.remaining+reserve,budget);
 }
});
test('verified publisher seller records are identical; crawler access retained',()=>{
 const line='google.com, pub-2994575443987525, DIRECT, f08c47fec0942fa0\n';
 assert.equal(read('ads.txt'),line);assert.equal(read('app-ads.txt'),line);
 assert.match(read('robots.txt'),/Allow: \/\s/);
});
test('public pages have unique titles, canonical URLs, substantive text and discovery links',()=>{
 const pages=['guides/gta-collectible-planning','guides/gta-performance-rankings','guides/gta-location-verification','tools/gta-session-planner'];
 const titles=new Set();
 for(const page of pages){
  const doc=read(page+'/index.html');
  assert.match(doc,/<main id="main"/);assert.equal((doc.match(/<h1>/g)||[]).length,1);
  assert.ok(doc.includes('https://uniteagamer.com/'+page+'/'));
  assert.ok(doc.includes('ca-pub-2994575443987525'));
  assert.ok(doc.includes('Independent, unofficial fan-made companion'));
  const title=doc.match(/<title>(.*?)<\/title>/)[1];assert.ok(!titles.has(title));titles.add(title);
  assert.ok(doc.replace(/<[^>]+>/g,' ').split(/\s+/).length>=300);
  assert.ok(read('index.html').includes('href="/'+page+'/"'));
  assert.ok(read('guides/index.html').includes('href="/'+page+'/"'));
  assert.ok(read('sitemap.xml').includes('<loc>https://uniteagamer.com/'+page+'/</loc>'));
 }
 assert.ok(read('tools/index.html').includes('href="/tools/gta-session-planner/"'));
 const source=read('public-assets/gta-session-planner.js');
 assert.doesNotMatch(source,/\b(?:fetch|XMLHttpRequest|localStorage|sessionStorage|innerHTML)\b/);
 assert.match(read('tools/gta-session-planner/index.html'),/<noscript>/);
});
