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
const tokens = JSON.parse(read("docs/design/madrasty-tokens.json")).colors;
function block(source, pattern, label) {
  const match=source.match(pattern);
  assert.ok(match, label+" should have a readable light palette");
  return match[1];
}
const mobile = block(web, /\.school-shell:is\(\[data-platform="ios"\], \[data-platform="android"\]\) \{([^}]+)\}/, "shared mobile");
const ios = block(web, /(?:^|\n)\s*\.school-shell\[data-platform="ios"\] \{([^}]+)\}/, "iOS adapter");
const androidLight = block(android, /private val light = lightColorScheme\(([\s\S]*?)\n\)/, "Android Material");
const webToken=(css,name)=>css.match(new RegExp("--"+name+":\\s*#([a-f0-9]{6})","i"))?.[1].toUpperCase();
const iosToken=name=>{
  const binding=ios.match(new RegExp("--"+name+":\\s*var\\(--(ios-[a-z]+)\\)"));
  assert.ok(binding, "iOS semantic alias "+name+" must resolve to an explicit palette");
  const rootLight=block(web, /(?:^|\n):root \{([^}]*--ios-canvas:[^}]+)\}/, "iOS root light");
  const color=webToken(rootLight,binding[1]);
  assert.ok(color, "iOS palette must contain "+binding[1]);
  return color;
};
const androidToken=name=>androidLight.match(new RegExp(name+" = Color\\(0xFF([a-f0-9]{6})\\)","i"))?.[1].toUpperCase();

test("native Android and the Android web adapter share the frozen surfaces",()=>{
  for(const [w,a,semantic] of [["canvas","background","canvas"],["inset","surfaceVariant","inset"],["rule","outlineVariant","separator"]]){
    const color=tokens[semantic+".android"].light.slice(1);
    assert.equal(webToken(mobile,w),color);
    assert.equal(androidToken(a),color);
    assert.equal(iosToken(w),tokens[semantic+".iOS"].light.slice(1));
  }
  assert.ok(luminance(webToken(mobile,"canvas"))>=.9,"light canvas remains near-white");
});
test("foreground and accent retain accessible contrast on both mobile light palettes",()=>{
  const ink=webToken(base,"ink");
  const primary=webToken(base,"primary");
  for(const palette of [name=>webToken(mobile,name),iosToken])for(const surface of [palette("canvas"),palette("inset"),"FFFFFF"]){
    assert.ok(contrast(surface,ink)>=4.5);
    assert.ok(contrast(surface,primary)>=4.5);
  }
});
