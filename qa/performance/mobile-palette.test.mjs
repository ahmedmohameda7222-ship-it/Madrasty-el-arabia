import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

const root = new URL("../../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const web = read("apps/web/src/app/native-polish.css");
const base = read("apps/web/src/app/school.css");
const android = read("apps/android/app/src/main/java/de/madrasty/app/ui/SchoolTheme.kt");
const rgb = hex => [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
function luminance(hex) {
  const values=rgb(hex).map(v=>{const c=v/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
  return values[0]*.2126+values[1]*.7152+values[2]*.0722;
}
const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);
const lightCss=web.match(/\.school-shell:is\(\[data-persona="guardian"\], \[data-persona="teacher"\]\):is\(\[data-platform="ios"\], \[data-platform="android"\]\) \{([^}]+)\}/)[1];
const webToken=(name)=>lightCss.match(new RegExp("--"+name+":\\s*#([a-f0-9]{6})","i"))[1].toUpperCase();
const androidLight=android.match(/else -> colors\.copy\(([\s\S]*?)\n\s*\)/)[1];
const androidToken=name=>androidLight.match(new RegExp(name+" = Color\\(0xFF([a-f0-9]{6})\\)","i"))[1].toUpperCase();

test("parent/teacher mobile light surfaces are neutral, not warm cream, and consistent across clients",()=>{
  for(const [w,a] of [["canvas","background"],["inset","surfaceVariant"],["rule","outlineVariant"]]){
    const color=webToken(w), [r,g,b]=rgb(color);
    assert.ok(b>=r && Math.max(r,g,b)-Math.min(r,g,b)<=12, w+" should be neutral near-gray");
    assert.equal(androidToken(a),color,w+" matches native client");
  }
  assert.ok(luminance(webToken("canvas"))>=.9,"light canvas remains near-white");
});
test("foreground and accent retain accessible contrast on the mobile light canvas and inset",()=>{
  const ink=base.match(/--ink:\s*#([a-f0-9]{6})/i)[1];
  const primary=base.match(/--primary:\s*#([a-f0-9]{6})/i)[1];
  for(const surface of [webToken("canvas"),webToken("inset"),"FFFFFF"]){
    assert.ok(contrast(surface,ink)>=4.5);
    assert.ok(contrast(surface,primary)>=4.5);
  }
});
