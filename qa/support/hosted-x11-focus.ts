import {execFileSync,spawn,type ChildProcess} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {chromium,type Browser,type CDPSession,type Page} from "@playwright/test";

// Do not ask Playwright to switch tab focus: its Chromium-created contexts
// force-focus every page. This standalone profile attaches without overrides.
const focusX11=String.raw`
import ctypes as c, sys
x=c.CDLL("libX11.so.6")
D,W,P=c.c_void_p,c.c_ulong,c.POINTER
class Text(c.Structure):
  _fields_=[("value",D),("encoding",W),("format",c.c_int),("nitems",W)]
for name,args,restype in [
  ("XOpenDisplay",[c.c_char_p],D), ("XDefaultRootWindow",[D],W),
  ("XQueryTree",[D,W,P(W),P(W),P(P(W)),P(c.c_uint)],c.c_int),
  ("XInternAtom",[D,c.c_char_p,c.c_int],W),
  ("XGetTextProperty",[D,W,P(Text),W],c.c_int),("XFree",[D],c.c_int),
  ("XRaiseWindow",[D,W],c.c_int),("XSetInputFocus",[D,W,c.c_int,W],c.c_int),
  ("XSync",[D,c.c_int],c.c_int),("XGetInputFocus",[D,P(W),P(c.c_int)],c.c_int),
  ("XCloseDisplay",[D],c.c_int),
]:
  f=getattr(x,name)
  f.argtypes,f.restype=args,restype
display=x.XOpenDisplay(None)
assert display, "no X11 display"
label=sys.argv[1]
def children(parent):
  rr,pr,entries,n=W(),W(),P(W)(),c.c_uint()
  if not x.XQueryTree(display,parent,c.byref(rr),c.byref(pr),c.byref(entries),c.byref(n)): return []
  try: return list(entries[:n.value]) if entries else []
  finally:
    if entries: x.XFree(entries)
utf8=x.XInternAtom(display,b"UTF8_STRING",0)
atoms=[x.XInternAtom(display,field,0) for field in (b"_NET_WM_NAME",b"WM_NAME")]
def matches(window):
  for atom in atoms:
    title=Text()
    if not x.XGetTextProperty(display,window,c.byref(title),atom) or not title.value: continue
    try:
      # Chromium writes UTF8_STRING, which legacy XFetchName rejects.
      # Use only bounded UTF8 or legacy XA_STRING (ASCII markers for both).
      if title.encoding not in (utf8,31) or title.format!=8 or not 0<title.nitems<=1024: continue
      text=c.string_at(title.value,title.nitems).decode("utf-8","replace")
      if text==label or text.startswith(label+" - "): return True
    finally: x.XFree(title.value)
  return False
def entries(window,depth):
  if matches(window): yield window
  if depth:
    for child in children(window): yield from entries(child,depth-1)
hits=list(entries(x.XDefaultRootWindow(display),4))
assert len(hits)==1, "expected exactly one tagged Chromium X11 window"
target=hits[0]
x.XRaiseWindow(display,target)
x.XSetInputFocus(display,target,1,0) # native FocusIn/FocusOut through X server
x.XSync(display,0)
focused,revert=W(),c.c_int()
x.XGetInputFocus(display,c.byref(focused),c.byref(revert))
assert focused.value==target, "X11 input focus did not transfer to exact window"
print(hex(focused.value))
x.XCloseDisplay(display)
`;

export async function activateHostedWindow(label:string){
  if(!/^QA-(?:Inbox|Control)-[a-f0-9]{12}$/.test(label))throw Error("Invalid isolated X11 window marker");
  let error:unknown;
  for(let i=0;i<20;i++){
    try{
      const window=execFileSync("python3",["-c",focusX11,label],{encoding:"utf8",timeout:1000,stdio:["ignore","pipe","pipe"]}).trim();
      if(!/^0x[0-9a-f]+$/.test(window))throw Error("X11 window focus was not confirmed");
      return window;
    }catch(cause){error=cause;await delay(100);}
  }
  throw Error("Could not activate uniquely identified isolated hosted Chromium X11 window",{cause:error});
}

export async function hostedChromiumFocus(userAgent:string,viewport:{width:number;height:number},origin:string){
  if(process.platform!=="linux"||!process.env.DISPLAY||process.env.WAYLAND_DISPLAY)
    throw Error("Trusted focus test requires an isolated hosted Linux X11 display (xvfb-run)");
  if(new URL(origin).hostname!=="127.0.0.1")throw Error("Focus test is restricted to the isolated loopback app");
  const profile=mkdtempSync(join(tmpdir(),"madrasty-hosted-focus-"));
  let child:ChildProcess|undefined,browser:Browser|undefined;
  const close=async()=>{
    try{await browser?.close();}
    finally{
      if(child?.pid&&child.exitCode===null&&child.signalCode===null){
        child.kill("SIGTERM");
        for(let i=0;i<20&&child.exitCode===null&&child.signalCode===null;i++)await delay(50);
        if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");
      }
      rmSync(profile,{recursive:true,force:true});
    }
  };
  try{
    let launchError:Error|undefined;
    child=spawn(chromium.executablePath(),[
      "--no-sandbox","--ozone-platform=x11","--disable-gpu","--disable-dev-shm-usage","--disable-background-networking",
      "--no-first-run","--no-default-browser-check","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0",
      "--user-data-dir="+profile,"about:blank",
    ],{stdio:"ignore"});
    child.on("error",error=>{launchError=error;});
    let endpoint="";
    for(let i=0;i<100&&!endpoint;i++){
      if(launchError||child.exitCode!==null||child.signalCode!==null)
        throw Error("Standalone pinned headful Chromium could not start on hosted X11",{cause:launchError});
      try{
        const [port,path]=readFileSync(join(profile,"DevToolsActivePort"),"utf8").trim().split("\n");
        if(/^[1-9]\d{0,4}$/.test(port)&&Number(port)<=65535&&/^\/devtools\/browser\/[a-f0-9-]+$/.test(path))
          endpoint=`ws://127.0.0.1:${port}${path}`;
      }catch{/* Profile is not ready yet. */}
      if(!endpoint)await delay(100);
    }
    if(!endpoint)throw Error("Standalone Chromium did not advertise a loopback CDP endpoint");
    browser=await chromium.connectOverCDP(endpoint,{noDefaults:true,timeout:10_000});
    const [context]=browser.contexts();
    const [page]=context.pages();
    if(!page)throw Error("Standalone Chromium did not open an initial window");
    const cdp=await context.newCDPSession(page);
    await page.setViewportSize(viewport);
    await page.emulateMedia({reducedMotion:"reduce",colorScheme:"light"});
    await cdp.send("Emulation.setUserAgentOverride",{userAgent});
    await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
    await cdp.send("Network.setBypassServiceWorker",{bypass:true});
    const root=await browser.newBrowserCDPSession();
    async function control(label:string):Promise<Page>{
      const created=context.waitForEvent("page",{timeout:10_000});
      await root.send("Target.createTarget",{url:"about:blank",newWindow:true});
      const second=await created;
      await second.goto("data:text/html,"+encodeURIComponent("<title>"+label+"</title>"));
      return second;
    }
    return {context,page,cdp:cdp as CDPSession,control,close};
  }catch(error){await close();throw error;}
}
