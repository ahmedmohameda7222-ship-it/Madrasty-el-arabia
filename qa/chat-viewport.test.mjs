import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {trackChatViewport} from "../apps/web/src/ui/chat-viewport.ts";

class Viewport extends EventTarget {
  height=844;
  offsetTop=0;
  scale=1;
}
const height="--chat-viewport-height", top="--chat-viewport-top";

test("chat follows both halves of a keyboard pan and resets when the keyboard closes",()=>{
  const viewport=new Viewport(), values=new Map();
  const off=trackChatViewport({setProperty:(name,value)=>values.set(name,value),removeProperty:name=>values.delete(name)},viewport);
  assert.deepEqual([...values],[[height,"844px"],[top,"0px"]]);
  viewport.height=430.4;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(values.get(height),"430px");
  viewport.offsetTop=252.5;
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(values.get(top),"253px");
  viewport.offsetTop=-7;
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(values.get(top),"0px");
  viewport.height=844;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(values.get(height),"844px");
  off();
  assert.equal(values.size,0);
  viewport.dispatchEvent(new Event("resize"));
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(values.size,0);
});

test("pinch zoom and transient invalid measurements do not force chat viewport sizing",()=>{
  const viewport=new Viewport(),values=new Map();
  const off=trackChatViewport({setProperty:(name,value)=>values.set(name,value),removeProperty:name=>values.delete(name)},viewport);
  viewport.scale=1.5;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(values.size,0);
  viewport.scale=1;
  viewport.height=0;
  viewport.dispatchEvent(new Event("resize"));
  assert.equal(values.size,0);
  viewport.height=390;
  viewport.offsetTop=165;
  viewport.dispatchEvent(new Event("resize"));
  assert.deepEqual([...values],[[height,"390px"],[top,"165px"]]);
  off();
});

test("both real iOS chat owners use the same fixed visual origin without pinning the ordinary directory",()=>{
  const sheet=readFileSync(new URL("../apps/web/src/app/school.css",import.meta.url),"utf8");
  const shell=readFileSync(new URL("../apps/web/src/ui/Shell.tsx",import.meta.url),"utf8");
  assert.match(shell,/return trackChatViewport\(node\.style,viewport\)/);
  assert.match(sheet,/\.school-shell\[data-platform="ios"\]:is\(\[data-view="thread"\],:has\(\.comms-directory\[data-compose="true"\]\)\)\s*\{[^}]*position:fixed;[^}]*inset-block-start:var\(--chat-viewport-top,0px\);/);
});
