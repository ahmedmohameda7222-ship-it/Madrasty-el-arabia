export function clearSignedOutTabStorage(
  storage: Pick<Storage,"key"|"length"|"removeItem">,
  session: Readonly<{accountId:string;sessionId:string}>,
  allDevices: boolean,
):void {
  const {accountId,sessionId}=session;
  // Match the existing account/session (and role) key formats; no new
  // persistent data and no clearing another account's browser settings.
  const scope=allDevices?[accountId]:[accountId,sessionId];
  const selectionPrefix="madrasty:guardian-child:"+JSON.stringify(scope).slice(0,-1)+",";
  const navigationPrefix="workspace-navigation:"+scope.join(":")+":";
  for(let index=storage.length-1;index>=0;index--){
    const key=storage.key(index);
    if(key&&(key.startsWith(selectionPrefix)||key.startsWith(navigationPrefix)))storage.removeItem(key);
  }
}
