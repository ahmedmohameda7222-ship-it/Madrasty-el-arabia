import {bankPasswordInput} from "@madrasty/contracts";
import {verifyBankPassword} from "@/server/finance/bank";
import {api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {requestCredential} from "@/server/identity/session";

export const POST=api(async(request,context)=>{
  const actor=await requireActor(request,context);
  const input=await readJson(request,bankPasswordInput,4096);
  return data(await verifyBankPassword(request,actor,requestCredential(request).token,input),201);
});
