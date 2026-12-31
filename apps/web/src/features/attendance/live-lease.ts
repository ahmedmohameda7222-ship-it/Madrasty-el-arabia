/** Transport lease only; never authorizes rendering or mutations. */
export function attendanceLiveLease(previous:string|null,key:string|null,confirmed:boolean,lost:boolean):string|null {
  if(lost||!key)return null;
  return confirmed||previous===key?key:null;
}
