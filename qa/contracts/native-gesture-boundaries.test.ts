import assert from "node:assert/strict";
import {test} from "node:test";
import {gestureAxis,inboxReveal,recentGestureSamples,releaseHorizontal,sheetRelease} from "../../apps/web/src/ui/NativeMotion.ts";

test("D10 leaves sub-threshold and ambiguous pointer intent unassigned",()=>{
  assert.equal(gestureAxis(9,0),undefined);
  assert.equal(gestureAxis(15,14),undefined);
  assert.equal(gestureAxis(15,10),"horizontal");
  assert.equal(gestureAxis(-10,-15),"vertical");
});

test("D10 opens at half the measured reveal width and limits overshoot",()=>{
  assert.equal(releaseHorizontal(47,[],48,10),false);
  assert.equal(releaseHorizontal(48,[],48,10),true);
  assert.equal(inboxReveal(-80,96),0);
  assert.equal(inboxReveal(116,96),100);
  assert.equal(inboxReveal(1000,96),120);
});

test("D10 measures genuine positive elapsed samples inside 80ms, with minimum distance and matching direction",()=>{
  assert.equal(releaseHorizontal(10,[{x:0,time:100},{x:10,time:106}],48,10),true);
  assert.equal(releaseHorizontal(10,[{x:0,time:100},{x:10,time:100}],48,10),false);
  assert.equal(releaseHorizontal(10,[{x:0,time:100},{x:10,time:99}],48,10),false);
  assert.equal(releaseHorizontal(10,[{x:0,time:100},{x:10,time:181}],48,10),false);
  assert.equal(releaseHorizontal(10,[{x:10,time:100},{x:0,time:110}],48,10),false);
  assert.equal(releaseHorizontal(9,[{x:0,time:100},{x:9,time:106}],48,10),false);
  assert.equal(releaseHorizontal(32,[{x:0,time:100},{x:32,time:140}],64,32),true);
  assert.equal(releaseHorizontal(-32,[{x:0,time:100},{x:-32,time:140}],64,32),true);
  assert.deepEqual(recentGestureSamples([{x:0,time:19},{x:10,time:20},{x:30,time:100}],{x:35,time:100}),
    [{x:10,time:20},{x:35,time:100}]);
});


test("D08 sheet advances at the quarter-height boundary and only one available detent",()=>{
  assert.equal(sheetRelease("medium", -49, 200, [], true, true), "medium");
  assert.equal(sheetRelease("medium", -50, 200, [], true, true), "expanded");
  assert.equal(sheetRelease("expanded", 500, 300, [], true, true), "medium");
  assert.equal(sheetRelease("medium", 50, 200, [], true, true), "dismiss");
  assert.equal(sheetRelease("expanded", 75, 300, [], false, true), "dismiss");
  assert.equal(sheetRelease("medium", -50, 200, [], true, false), "medium");
});

test("D08 sheet fling requires axial motion, >=800 velocity and >=10 displacement",()=>{
  assert.equal(sheetRelease("expanded", 10, 300, [{x:0,time:100},{x:10,time:112.5}], true, true), "medium");
  assert.equal(sheetRelease("expanded", 10, 300, [{x:0,time:100},{x:10,time:112.51}], true, true), "expanded");
  assert.equal(sheetRelease("medium", -10, 300, [{x:0,time:100},{x:10,time:110}], true, true), "medium");
  assert.equal(sheetRelease("medium", -9, 300, [{x:0,time:100},{x:-9,time:101}], true, true), "medium");
  assert.equal(sheetRelease("medium", 0, 0, [], true, true), "medium");
});
