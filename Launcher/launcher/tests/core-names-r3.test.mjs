import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
import assert from 'node:assert/strict'; import test from 'node:test'; import ts from 'typescript';
const load=(f,fn,c)=>(vm.runInNewContext(ts.transpileModule(ts.createSourceFile(f,fs.readFileSync(new URL('../src/'+f,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true).statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===fn).getText().replace(/^export /,''),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\n'+fn,c));
for(const ru of [true,false])test('Ultra Core home '+(ru?'RU':'EN'),()=>{
const state={config:{},hardware:{gpu:'NVIDIA GeForce',vramBytes:8*2**30}};
const panel={innerHTML:'',addEventListener(){},querySelector(){return null}};
const c={state,document:{createElement:()=>panel},getLanguage:()=>ru?'ru':'en',ultraIcon:()=>'',esc:String,t:String,renderPresetRow:()=>({hint:'',control:''}),compactGpuName:String,settingValue:()=>'',segmentedTitleControls:{display_mode:[],frame_rate:[]},formatChoiceLabel:String,quickSelect:()=>'',getFieldDimState:()=>({disabled:false}),runtimeNote:()=>'',renderResolutionSelectHtml:()=>'',scalerSelect:()=>'',renderSegmentedHtml:()=>'',frameGenerationOptions:()=>[],renderFitHint:()=>''};
const page=load('pages/play.ts','renderQuickGraphicsInner',c)();
assert.match(page,/<b>Ultra Core<\/b>/);assert.doesNotMatch(page,/UltraCore|\.exe\b/iu);
});
