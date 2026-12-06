/** Mechanical source discovery only. A row is NOT proof of runtime access or behavior.
 * Run from repository root after pnpm install. No network or fixture credentials. */
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
const requireContracts=createRequire(new URL("../../packages/contracts/package.json",import.meta.url));
const ts=requireContracts("typescript");
const root=process.cwd();
const webRoot="apps/web/src";
const nativeRoot="apps/android/app/src/main/java/";
const output=process.argv[2]??"qa-artifacts/readiness";
const files=execFileSync("git",["ls-files"],{encoding:"utf8"}).trim().split("\n");
const web=files.filter(f=>f.startsWith(webRoot+"/")&&/\.tsx?$/.test(f));
const native=files.filter(f=>f.startsWith(nativeRoot)&&f.endsWith(".kt"));
const trees=new Map(web.map(f=>[f,ts.createSourceFile(f,fs.readFileSync(f,"utf8"),ts.ScriptTarget.Latest,true)]));
const pages=web.filter(f=>f.startsWith(webRoot+"/app/")&&f.endsWith("/page.tsx"));
const imports=new Map();
for(const [file,tree] of trees){
 const targets=[];
 for(const node of tree.statements){
  if(!(ts.isImportDeclaration(node)||ts.isExportDeclaration(node))||!node.moduleSpecifier||!ts.isStringLiteral(node.moduleSpecifier)||node.isTypeOnly||node.importClause?.isTypeOnly)continue;
  const name=node.moduleSpecifier.text;
  const resolved=name.startsWith("@/")?path.posix.join(webRoot,name.slice(2)):name.startsWith(".")?path.posix.normalize(path.posix.join(path.posix.dirname(file),name)):null;
  if(!resolved)continue;
  const target=[resolved,resolved+".ts",resolved+".tsx",resolved+"/index.ts",resolved+"/index.tsx"].find(f=>trees.has(f));
  if(target)targets.push(target);
 }
 imports.set(file,targets);
}
const sources=new Map();
for(const page of pages){
 const route="/"+page.slice((webRoot+"/app/").length,-"/page.tsx".length).replace(/\/\([^/]+\)/g,"");
 const visited=new Set(),stack=[page];
 // Layouts are part of each route's reachable source graph.
 for(let dir=path.posix.dirname(page);dir.startsWith(webRoot+"/app");dir=path.posix.dirname(dir)){
  const layout=dir+"/layout.tsx";if(trees.has(layout))stack.push(layout);
  if(dir===webRoot+"/app")break;
 }
 while(stack.length){const file=stack.pop();if(visited.has(file))continue;visited.add(file);if(!sources.has(file))sources.set(file,new Set());sources.get(file).add(route);stack.push(...(imports.get(file)??[]));}
}
const rows=[];
const controls=/^(button|a|input|select|textarea|form|dialog|details|summary|Link|SchoolLink|ScopeSheet|AsyncSurface|AcademicReadError|.*(?:Button|Picker|Sheet|Dialog|Form|Selector))$/;
const reads=/^(?:requestApi|requestInitialRead|useAcademicRead|useAcademicPage|useTimetableRead|useAdminCommand|command|cmd|fetch)$/;
const clean=s=>String(s??"").replace(/\s+/g," ").trim().slice(0,180);
function append(platform,file,line,column,route,action,api="",expected="Manual functional verification required"){
 rows.push({id:platform+":"+file+":"+line+":"+column,role:"DYNAMIC — verify route and policy",platform,route:route||"UNMAPPED — inspect runtime linkage",action,expected,api,actual:"NOT VERIFIED BY SOURCE DISCOVERY",evidence:file+":"+line,severity:"UNASSESSED",fixStatus:"OPEN"});
}
for(const [file,tree] of trees){
 if(file.includes("/app/api/")||file.includes("/server/"))continue;
 const route=[...(sources.get(file)??[])].sort().join(" | ");
 const visit=node=>{
  const loc=tree.getLineAndCharacterOfPosition(node.getStart(tree));
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   const tag=node.tagName.getText(tree);
   const attrs=node.attributes.properties.filter(ts.isJsxAttribute).filter(a=>/^(onClick|onSubmit|onChange|onInput|onSelect|onClose|href|action|name|aria-label|disabled|type)$/.test(a.name.getText(tree)));
   if(controls.test(tag)||attrs.some(a=>/^on/.test(a.name.getText(tree))))append("web",file,loc.line+1,loc.character+1,route,tag+" "+attrs.map(a=>clean(a.getText(tree))).join("; "));
  }
  if(ts.isCallExpression(node)){
   const name=node.expression.getText(tree);
   if(reads.test(name)||/\.requestApi$/.test(name))append("web",file,loc.line+1,loc.character+1,route,"API call "+name,clean(node.arguments[0]?.getText(tree)));
  }
  ts.forEachChild(node,visit);
 };
 visit(tree);
}
const compose=/\b(?:Button|OutlinedButton|TextButton|IconButton|FloatingActionButton|OutlinedTextField|TextField|Checkbox|RadioButton|Switch|DropdownMenu|DropdownMenuItem|AlertDialog|ModalBottomSheet|BackHandler|PolishRow|PolishGroup|PolishScopeSelector|AsyncSurface|clickable|combinedClickable|selectable)\s*\(/g;
const nativeCalls=/\b(?:request|read|command|mutate|academicRead|academicPages|loadAccountSurface|api\.get|api\.post|api\.put|api\.patch|api\.delete)\s*\(/g;
for(const file of native){
 const lines=fs.readFileSync(file,"utf8").split("\n");let screen="";let inBlock=false;
 for(let i=0;i<lines.length;i++){
  const line=lines[i];if(line.trim().startsWith("//"))continue;
  if(line.includes("/*"))inBlock=true;if(inBlock){if(line.includes("*/"))inBlock=false;continue;}
  const fn=line.match(/\bfun\s+(\w+(?:Screen|Workspace|Body|Dialog|Panel|Sheet|Grid|Directory|Hub|Home))\s*\(/);
  if(fn)screen=fn[1];
  for(const match of line.matchAll(compose))append("android",file,i+1,match.index+1,screen,clean(match[0]+line.slice(match.index+match[0].length)));
  for(const match of line.matchAll(nativeCalls))append("android",file,i+1,match.index+1,screen,"API candidate "+match[0],clean(line.slice(match.index+match[0].length)));
 }
}
rows.sort((a,b)=>a.evidence.localeCompare(b.evidence)||a.id.localeCompare(b.id));
const fields=["id","role","platform","route","action","expected","api","actual","evidence","severity","fixStatus"];
fs.mkdirSync(output,{recursive:true});
const cell=v=>String(v).replace(/[\t\r\n]/g," ");
fs.writeFileSync(path.join(output,"source-actions.tsv"),fields.join("\t")+"\n"+rows.map(row=>fields.map(k=>cell(row[k])).join("\t")).join("\n")+"\n");
const summary={head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),workingTreeDirty:!!execFileSync("git",["diff","--name-only"],{encoding:"utf8"}).trim(),webPages:pages.length,webSourceFiles:web.length,nativeSourceFiles:native.length,webActionCandidates:rows.filter(r=>r.platform==="web").length,nativeActionCandidates:rows.filter(r=>r.platform==="android").length,limitations:["Static JSX and call-expression detection; dynamic route/role values need runtime enumeration.","Kotlin candidates are lexical, not a Compose compiler or exhaustive interactive semantics tree.","Repeated shared sources are one source candidate with potential page paths, not separate role/action execution results.","No functional pass or severity inferred."]};
fs.writeFileSync(path.join(output,"source-summary.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify(summary,null,2));
