// Presentation-only credential return. The existing profileReturn sanitizer
// still owns the actual caller URL; neither action nor offset grants access.
export type ProfileCredentialReturn = {action:"email"|"password";offset:number|null;childKey?:string};
const childReturnKey=(value:unknown):value is string=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
export function parseProfileCredentialReturn(action:string|null|undefined,offset:string|null|undefined,childKey?:string|null):ProfileCredentialReturn|null{
  if(action!=="email"&&action!=="password")return null;
  const value=typeof offset==="string"&&/^\d{1,10}$/.test(offset)?Number(offset):null;
  return {action,offset:value!==null&&Number.isSafeInteger(value)?value:null,...(childReturnKey(childKey)?{childKey}:{})};
}
export function profileCredentialReturnParams(origin:ProfileCredentialReturn){
  const params=new URLSearchParams({profileOrigin:origin.action});
  if(origin.offset!==null&&Number.isSafeInteger(origin.offset)&&origin.offset>=0&&origin.offset<=9999999999)params.set("profileOffset",String(origin.offset));
  if(childReturnKey(origin.childKey))params.set("profileChildReturn",origin.childKey);
  return params;
}

// Only client navigation writes this transient slot. No child ID is sent in
// the URL, stored on disk, or allowed to substitute for an authorized read.
type ChildProfileReturn={key:string;scope:string;action:ProfileCredentialReturn["action"];childId:string;listAnchor:{top:number;opener:string}|null};
let pendingChildProfileReturn:ChildProfileReturn|null=null;
export function rememberChildProfileReturn(value:ChildProfileReturn){pendingChildProfileReturn=value;}
export function takeChildProfileReturn(key:string,scope:string,action:ProfileCredentialReturn["action"]):ChildProfileReturn|null{
  const saved=pendingChildProfileReturn;
  if(!saved||saved.key!==key)return null;
  if(saved.scope!==scope){pendingChildProfileReturn=null;return null;}
  if(saved.action!==action)return null;
  pendingChildProfileReturn=null;
  return saved;
}

// Own-profile credential links use ordinary Next Link navigation. Keep their
// optional scroll/focus return data only in this document, scoped to the exact
// authenticated account/session/persona, locale and sanitized caller route.
type OwnCredentialReturn={scope:string;caller:string;value:ProfileCredentialReturn};
let pendingOwnCredentialReturn:OwnCredentialReturn|null=null;
export function rememberOwnCredentialReturn(scope:string,caller:string,value:ProfileCredentialReturn){
  pendingOwnCredentialReturn={scope,caller,value:{action:value.action,offset:value.offset}};
}
export function takeOwnCredentialReturn(scope:string,caller:string,action?:ProfileCredentialReturn["action"]):ProfileCredentialReturn|null{
  const saved=pendingOwnCredentialReturn;
  if(!saved)return null;
  pendingOwnCredentialReturn=null;
  if(saved.scope!==scope||saved.caller!==caller||action&&saved.value.action!==action)return null;
  return saved.value;
}
