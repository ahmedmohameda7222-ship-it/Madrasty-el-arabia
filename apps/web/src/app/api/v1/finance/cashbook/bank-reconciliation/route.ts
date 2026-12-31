import {bankReconciliationInput} from "@madrasty/contracts";
import {declareBankReconciliation} from "@/server/finance/cashbook";
import {api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const POST=api(async(request,context)=>data(await declareBankReconciliation(await requireActor(request,context),request.headers.get("idempotency-key"),await readJson(request,bankReconciliationInput,4096)),201));
