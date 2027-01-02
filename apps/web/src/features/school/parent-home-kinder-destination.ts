import {z} from "zod";

/** Only Parent Home owns this tab handoff. A parked Kinder child from an earlier
 * browse must not supersede the latest remembered child. The destination itself
 * still performs the signed child roster validation before displaying data. */
export function parentHomeKinderDestination(root:string,persona:string,pathname:string,tab:string,ready:boolean,childId?:string):string|undefined {
  if(persona!=="guardian"||pathname!==root+"/home"||tab!=="children")return undefined;
  const target=`${root}/children`;
  return ready&&z.uuid().safeParse(childId).success?`${target}?child=${encodeURIComponent(childId!)}`:target;
}
