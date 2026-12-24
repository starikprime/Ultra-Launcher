import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm';
import assert from 'node:assert/strict'; import test from 'node:test'; import ts from 'typescript';
const load=(f,fn,c)=>(vm.runInNewContext(ts.transpileModule(ts.createSourceFile(f,fs.readFileSync(new URL('../src/'+f,import.meta.url),'utf8'),ts.ScriptTarget.Latest,true).statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===fn).getText().replace(/^export /,''),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+'\n'+fn,c));
for(const [ru,gtx] of [[true,false],[true,true],[false,false],[false,true]])test('R3 Home and Settings Play selection '+(ru?'RU':'EN')+' '+(gtx?'GTX':'RTX'),()=>{
const state={config:gtx?{gtx10:{scale:'balanced',spare:true}}:{},hardware:{gpu:'NVIDIA GeForce',vramBytes:8*2**30}};
const panel={innerHTML:'',addEventListener(){},querySelector(){return null}};
const c={state,document:{createElement:()=>panel},getLanguage:()=>ru?'ru':'en',ultraIcon:()=>'',esc:String,t:String,renderPresetRow:()=>({hint:'',control:''}),compactGpuName:String,settingValue:()=>'',segmentedTitleControls:{display_mode:[],frame_rate:[]},formatChoiceLabel:String,quickSelect:()=>'',getFieldDimState:()=>({disabled:false}),runtimeNote:()=>'',renderResolutionSelectHtml:()=>'',scalerSelect:()=>'',renderSegmentedHtml:()=>'',frameGenerationOptions:()=>[],renderFitHint:()=>''};
const page=load('pages/play.ts','renderQuickGraphicsInner',c)();const settings=load('pages/settings/gtx10.ts','gtxPanel',c)().innerHTML;
assert.match(page,gtx?/<b>Ultra Core GTX · Series S<\/b>/:/<b>Ultra Core<\/b>/);assert.doesNotMatch(page,/vodka|UltraCore/iu);assert.match(settings,/Ultra Core GTX · GeForce GTX 10/);assert.match(settings,/Ultra Core[.!]/);assert.equal(settings.includes(" checked"),gtx);
});
