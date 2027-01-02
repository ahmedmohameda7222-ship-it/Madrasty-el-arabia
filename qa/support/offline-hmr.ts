import type {Page} from "@playwright/test";

// Next 16 multiplexes React's per-request debug stream (binary frames) with
// hot reload on these sockets. A fake or dropped connection can prevent initial
// hydration. Relay the real server, including all handshake/debug/error frames.
const reloadMessages=new Set(["built","sync","reloadPage","serverComponentChanges","staticParamsChanged","addedPage","removedPage","turbopack-message"]);

export async function isolateOfflineDevHotReload(page:Page,offline:()=>boolean){
  await page.routeWebSocket(/\/_next\/(?:webpack-hmr|hmr)(?:\?|$)/,socket=>{
    const server=socket.connectToServer();
    server.onMessage(message=>{
      if(offline()&&typeof message==="string"){
        let event:unknown;
        try{event=JSON.parse(message);}catch{/* Forward unknown transport frames. */}
        if(event&&typeof event==="object"&&"type" in event&&typeof event.type==="string"&&reloadMessages.has(event.type)&&
          !("errors" in event&&Array.isArray(event.errors)&&event.errors.length>0))return;
      }
      socket.send(message);
    });
    // Client-to-server messages and closure use Playwright's normal proxy.
  });
}
