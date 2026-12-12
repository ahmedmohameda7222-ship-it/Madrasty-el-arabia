const iosUserAgent="Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const androidUserAgent="Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
const requested=process.env.QA_V3_EDITOR_WEB_PROFILE;
if(requested&&!["android","web","ios"].includes(requested))throw Error("Unknown synthetic editor browser profile");
export const editorPlatform=requested;
export const editorBrowserOptions={
  userAgent:requested==="web"?undefined:requested==="android"?androidUserAgent:iosUserAgent,
  viewport:requested==="web"?{width:1280,height:900}:{width:390,height:844},
  hasTouch:requested!=="web",
  reducedMotion:"reduce" as const,
  colorScheme:"light" as const,
};
