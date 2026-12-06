import test from "node:test";
import assert from "node:assert/strict";

const origin=process.env.QA_LAUNCH_ORIGIN;
if(!origin || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw new Error("QA_LAUNCH_ORIGIN must be an isolated loopback web server");

for(const locale of ["ar","de"]){
  test("signed-out "+locale+" launch exposes the login form without a welcome step",async()=>{
    const result=await fetch(origin+"/"+locale);
    assert.equal(result.status,200);
    assert.equal(new URL(result.url).pathname,"/"+locale+"/account/sign-in");
    const html=await result.text();
    assert.match(html,/<input\b[^>]*\bname="email"/);
    assert.match(html,/<input\b[^>]*\bname="password"/);
    assert.ok(html.includes(`href="/${locale}/install"`),"installation remains optional on sign-in");
  });
}

test("the manifest root respects the saved German presentation language",async()=>{
  const result=await fetch(origin+"/",{headers:{cookie:"madrasty-ui-locale=de"}});
  assert.equal(result.status,200);
  assert.equal(new URL(result.url).pathname,"/de/account/sign-in");
});
test("unsupported locale does not redirect into a fabricated route",async()=>{
  const result=await fetch(origin+"/zz");
  assert.equal(result.status,404);
});
