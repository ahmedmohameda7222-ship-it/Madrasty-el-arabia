type ViewportGeometry=Pick<VisualViewport,"height"|"offsetTop"|"scale"|"addEventListener"|"removeEventListener">;
type ViewportStyles=Pick<CSSStyleDeclaration,"setProperty"|"removeProperty">;

export function trackChatViewport(style:ViewportStyles,viewport:ViewportGeometry){
  const height="--chat-viewport-height", top="--chat-viewport-top";
  const clear=()=>{style.removeProperty(height);style.removeProperty(top);};
  const sync=()=>{
    if(viewport.scale!==1||!Number.isFinite(viewport.height)||viewport.height<=0||!Number.isFinite(viewport.offsetTop)){
      clear();return;
    }
    // iOS can pan the visual viewport as well as shrink it when focusing
    // the composer. Both values are relative to the same layout viewport.
    style.setProperty(height,`${Math.round(viewport.height)}px`);
    style.setProperty(top,`${Math.max(0,Math.round(viewport.offsetTop))}px`);
  };
  sync();
  viewport.addEventListener("resize",sync);
  viewport.addEventListener("scroll",sync);
  return ()=>{
    viewport.removeEventListener("resize",sync);
    viewport.removeEventListener("scroll",sync);
    clear();
  };
}
