import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const revision=contents=>createHash('sha256').update(contents).digest('hex').slice(0,16);
const replaceLink=(text,pattern,replacement)=>{
  if(!pattern.test(text)) throw new Error('Missing word-battle asset reference: '+pattern);
  return text.replace(pattern,replacement);
};

export function stampWordBattle(directory,{check=false}={}){
  const read=name=>readFileSync(join(directory,name),'utf8');
  const main=read('main.js'), html=read('index.html');
  const nextMain=replaceLink(main,/from '\.\/model\.js(?:\?v=[a-f0-9]+)?';/,`from './model.js?v=${revision(read('model.js'))}';`);
  const updatedHtml=replaceLink(html,/src="main\.js(?:\?v=[a-f0-9]+)?"/,`src="main.js?v=${revision(nextMain)}"`);
  const nextHtml=replaceLink(updatedHtml,/href="style\.css(?:\?v=[a-f0-9]+)?"/,`href="style.css?v=${revision(read('style.css'))}"`);
  for(const [name,before,after] of [['main.js',main,nextMain],['index.html',html,nextHtml]]){
    if(before===after) continue;
    if(check) throw new Error(name+' has stale word-battle asset versions; run node scripts/stamp-word-battle.mjs');
    writeFileSync(join(directory,name),after);
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  stampWordBattle(fileURLToPath(new URL('../dist/word-battle/',import.meta.url)),{check:process.argv.includes('--check')});
}
