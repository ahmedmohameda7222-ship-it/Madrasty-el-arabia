import { officialNumberAvailabilityInput } from "@madrasty/contracts";
import { api,data,readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { readOfficialNumberAvailability } from "@/server/school/student-metadata";

export const POST=api(async(request,context)=>{
  const actor=await requireActor(request,context);
  const input=await readJson(request,officialNumberAvailabilityInput,16*1024);
  return data(await readOfficialNumberAvailability(actor,input.officialNumbers));
});
