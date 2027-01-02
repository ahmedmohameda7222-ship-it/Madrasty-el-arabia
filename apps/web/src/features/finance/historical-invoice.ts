import type {payerProfile} from "@madrasty/contracts";
import type {z} from "zod";
type Profile=z.infer<typeof payerProfile>;
// A historical obligation may use a current effective payer ONLY when no
// historical designation exists. Never silently replace a recorded payer.
export function historicalInvoicePayer(profile:Profile,period:string,schoolMonth:string){
  const sorted=[...profile.designations].sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision);
  const recorded=sorted.find(row=>row.effectiveFromMonth<=period);
  const designation=recorded??sorted.find(row=>row.effectiveFromMonth<=schoolMonth);
  if(!designation)return undefined;
  const choice=profile.choices.find(row=>row.id===designation.guardianId);
  return choice?{id:choice.id,name:choice.displayName,effectiveFrom:designation.effectiveFromMonth,historical:!!recorded,activeAccount:choice.activeAccount}:undefined;
}
