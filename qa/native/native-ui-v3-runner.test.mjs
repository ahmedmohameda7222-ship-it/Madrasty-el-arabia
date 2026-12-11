import assert from "node:assert/strict";
import {test} from "node:test";
import {nativeJourneys,selectedJourneys,verifyNativeXml,verifyNativeInstrumentation} from "./native-shards.mjs";

// Synthetic runner-protocol fixture, not a registered executable UI scene.
const legacyClass="de.madrasty.app.qa.AuthenticatedJourneyTest";
const v3Class="de.madrasty.app.qa.NativeV2JourneyTest";
const method="uiT0301Fixture";
const xml=(klass,name)=>`<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="${name}" classname="${klass}"/></testsuite></testsuites>`;
const raw=(klass,name)=>[1,0].map(code=>`INSTRUMENTATION_STATUS: class=${klass}\nINSTRUMENTATION_STATUS: test=${name}\nINSTRUMENTATION_STATUS: numtests=1\nINSTRUMENTATION_STATUS_CODE: ${code}\n`).join("")+"OK (1 test)\nINSTRUMENTATION_CODE: -1\n";

test("V3 exact XML verifier accepts the selected V3 class and method",()=>{
  assert.deepEqual(verifyNativeXml(xml(v3Class,method),[method],v3Class),[method]);
});
test("V3 instrumentation verifier accepts exactly one selected V3 method",()=>{
  const result=verifyNativeInstrumentation(raw(v3Class,method),method,v3Class);
  assert.deepEqual(verifyNativeXml(result,[method],v3Class),[method]);
});
test("V3 evidence refuses wrong class, method, extra results and failed or skipped results",()=>{
  const good=xml(v3Class,method);
  for(const bad of [xml(legacyClass,method),xml(v3Class,"uiT0302Fixture"),good.replace('tests="1"','tests="2"'),good.replace('</testsuite>',`<testcase name="extra" classname="${legacyClass}"/></testsuite>`),good.replace('failures="0"','failures="1"'),good.replace('skipped="0"','skipped="1"')]){
    assert.throws(()=>verifyNativeXml(bad,[method],v3Class));
  }
  const stream=raw(v3Class,method);
  for(const bad of [raw(legacyClass,method),raw(v3Class,"uiT0302Fixture"),stream.replace("STATUS_CODE: 0","STATUS_CODE: -2"),stream.replace("STATUS_CODE: 0","STATUS_CODE: -3"),stream.replace("numtests=1","numtests=2"),stream.replace("OK (1 test)","FAILURES!!!"),stream+stream]){
    assert.throws(()=>verifyNativeInstrumentation(bad,method,v3Class));
  }
});
test("legacy defaults retain exact selected method and reject V3 class",()=>{
  const name=nativeJourneys[0];
  assert.deepEqual(selectedJourneys(undefined),nativeJourneys);
  assert.deepEqual(selectedJourneys(name),[name]);
  assert.throws(()=>selectedJourneys(method));
  assert.deepEqual(verifyNativeXml(verifyNativeInstrumentation(raw(legacyClass,name),name),[name]),[name]);
  assert.throws(()=>verifyNativeXml(xml(v3Class,name),[name]));
  assert.throws(()=>verifyNativeInstrumentation(raw(v3Class,name),name));
});
test("verifiers reject arbitrary classes even with matching evidence",()=>{
  const klass="de.madrasty.app.qa.UnapprovedTest";
  assert.throws(()=>verifyNativeXml(xml(klass,method),[method],klass));
  assert.throws(()=>verifyNativeInstrumentation(raw(klass,method),method,klass));
});
