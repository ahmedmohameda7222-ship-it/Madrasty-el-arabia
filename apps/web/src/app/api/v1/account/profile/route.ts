import { accountProfilePatch } from "@madrasty/contracts";
import { api,data,readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { readProfile,saveProfile } from "@/server/identity/profile";
import { requestCredential } from "@/server/identity/session";
import { providerRequest } from "@/server/identity/provider-request";
import { z } from "zod";

export const GET=api(async(request,context)=>{
  const profile=await readProfile(await requireActor(request,context));
  if(new URL(request.url).searchParams.get("summary")==="1")return data(profile);
  const {email}=z.object({email:z.email()}).parse(await providerRequest("/user",requestCredential(request).token));
  return data({...profile,loginEmail:email});
});
export const PATCH=api(async(request,context)=>{
  const actor=await requireActor(request,context);
  const input=await readJson(request,accountProfilePatch);
  return data((await saveProfile(actor,request.headers.get("idempotency-key"),input)).data);
});
