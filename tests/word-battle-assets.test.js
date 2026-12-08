import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appendFileSync,cpSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {stampWordBattle} from '../scripts/stamp-word-battle.mjs';

const source=fileURLToPath(new URL('../dist/word-battle/',import.meta.url));

test('word battle release has a versioned HTML, main module and model chain',()=>{
  stampWordBattle(source,{check:true});
});

test('a changed model cannot reuse cached main or model URLs',()=>{
  const copy=mkdtempSync(join(tmpdir(),'word-battle-assets-'));
  try{
    cpSync(source,copy,{recursive:true});
    const main=()=>readFileSync(join(copy,'main.js'),'utf8');
    const html=()=>readFileSync(join(copy,'index.html'),'utf8');
    const previousModule=html().match(/src="(main\.js\?v=[a-f0-9]+)"/)[1];
    const previousModel=main().match(/'(\.\/model\.js\?v=[a-f0-9]+)'/)[1];
    appendFileSync(join(copy,'model.js'),'\n// Simulate a new model release.\n');
    assert.throws(()=>stampWordBattle(copy,{check:true}),/stale/);
    stampWordBattle(copy);
    assert.ok(!html().includes(previousModule));
    assert.ok(!main().includes(previousModel));
    stampWordBattle(copy,{check:true});
  }finally{rmSync(copy,{recursive:true,force:true});}
});
