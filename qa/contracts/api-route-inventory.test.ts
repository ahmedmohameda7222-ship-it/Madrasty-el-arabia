import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { test } from "node:test";
import { createRequire } from "node:module";
import { parse } from "yaml";

const requireContracts = createRequire(new URL("../../packages/contracts/package.json", import.meta.url));
const ts = requireContracts("typescript") as typeof import("typescript");
const root = resolve("apps/web/src/app/api/v1");
const httpMethods = new Set(["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"]);
function walk(dir: string): string[] {
  return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(join(dir,entry.name)):entry.name==="route.ts"?[join(dir,entry.name)]:[]);
}
function methods(file:string) {
  const tree=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
  const names:string[]=[];
  for(const node of tree.statements){
    if(ts.isExportDeclaration(node)&&node.exportClause&&ts.isNamedExports(node.exportClause)){
      names.push(...node.exportClause.elements.map(e=>e.name.text)); continue;
    }
    if(!ts.canHaveModifiers(node)||!ts.getModifiers(node)?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))continue;
    if(ts.isVariableStatement(node))for(const d of node.declarationList.declarations)if(ts.isIdentifier(d.name))names.push(d.name.text);
    if(ts.isFunctionDeclaration(node)&&node.name)names.push(node.name.text);
  }
  return names.filter(n=>httpMethods.has(n));
}
const actionRoutes = new Map([
  ["/school/enrollments/{id}/{action}",["transfer","withdraw"]],
  ["/school/guardian-links/{id}/{action}",["approve","revoke"]],
]);
test("all concrete v1 handler operations have an OpenAPI operation and no stale path",()=>{
  const concrete:string[]=[];
  for(const file of walk(root)){
    const path="/"+relative(root,file).replace(/\\/g,"/").replace(/\/route\.ts$/,"").replace(/\[([^\]]+)\]/g,"{$1}");
    for(const method of methods(file)){
      const actions=actionRoutes.get(path);
      if(actions){
        const source=readFileSync(file,"utf8");
        for(const action of actions)assert.ok(source.includes('"'+action+'"'),"action missing from handler: "+path+" "+action);
        concrete.push(...actions.map(action=>method+" "+path.replace("{action}",action)));
      }else concrete.push(method+" "+path);
    }
  }
  const doc=parse(readFileSync("packages/contracts/openapi.yaml","utf8"));
  const declared=Object.entries(doc.paths).flatMap(([path,ops])=>Object.keys(ops as object).filter(m=>httpMethods.has(m.toUpperCase())).map(m=>m.toUpperCase()+" "+path));
  // Parameter names are semantic identifiers in the document, not route matching differences.
  const normalize=(key:string)=>key.replace(/\{[^}]+\}/g,"{}");
  const actualSet=new Set(concrete.map(normalize)), declaredSet=new Set(declared.map(normalize));
  assert.equal(actualSet.size,concrete.length,"duplicate handler operation");
  assert.equal(declaredSet.size,declared.length,"duplicate OpenAPI operation");
  assert.deepEqual(concrete.filter(k=>!declaredSet.has(normalize(k))).sort(),[],"undocumented handlers");
  assert.deepEqual(declared.filter(k=>!actualSet.has(normalize(k))).sort(),[],"documented operations without handlers");
});
