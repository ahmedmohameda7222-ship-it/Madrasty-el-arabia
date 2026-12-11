import "server-only";
import {createHash,randomBytes} from "node:crypto";
import {isValidIBAN} from "ibantools";
import {z} from "zod";
import {
  bankChangeReceipt,bankStepUpProof,schoolBank,type BankProposal,
  type bankPasswordInput,type bankUpdate,
} from "@madrasty/contracts";
import {requireCapability} from "@/server/access/policies";
import {commitCommand,hashCommand} from "@/server/db/commands";
import {appendAudit} from "@/server/db/outbox";
import {withActor,type ActorContext,type Transaction} from "@/server/db/scoped";
import {ApiError} from "@/server/http";
import {withPasswordProof} from "@/server/identity/password-proof";

const timestamp="YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"";
const digest=(value:string)=>createHash("sha256").update(value).digest("hex");

function bankFingerprint(input:BankProposal){
  return hashCommand({purpose:"bank.configure",beneficiary:input.beneficiary,iban:input.iban,revision:input.revision});
}
function validateIban(iban:string){
  if(!isValidIBAN(iban))throw new ApiError("validation",{iban:"error.validation"});
}
async function activeSettings(tx:Transaction){
  const [{revision,versionId,beneficiary,iban,effectiveAt}]=await tx`
    select revision,version_id as "versionId",beneficiary,iban,
      to_char(effective_at at time zone 'UTC',${timestamp}) as "effectiveAt"
    from app.collection_bank_settings()`;
  return schoolBank.parse({revision,active:versionId?{versionId,beneficiary,iban,effectiveAt}:null});
}
export function readBank(actor:ActorContext){
  return withActor(actor,async(tx)=>{
    await requireCapability(tx,actor,"bank.configure");
    return activeSettings(tx);
  });
}
export async function previewBank(actor:ActorContext,input:BankProposal){
  const current=await readBank(actor);
  if(current.revision!==input.revision)throw new ApiError("stale_revision");
  validateIban(input.iban);
  return input;
}

export async function verifyBankPassword(request:Request,actor:ActorContext,access:string,input:z.infer<typeof bankPasswordInput>){
  const {currentPassword,...proposal}=input;
  await previewBank(actor,proposal);
  return withPasswordProof(request,access,currentPassword,async()=>{
    const secret=randomBytes(32).toString("base64url");
    return withActor(actor,async(tx)=>{
      await requireCapability(tx,actor,"bank.configure");
      const [row]=await tx<{expiresAt:string}[]>`select to_char(app.record_bank_password_proof(
        ${bankFingerprint(proposal)},${digest(secret)}) at time zone 'UTC',${timestamp}) as "expiresAt"`;
      return bankStepUpProof.parse({stepUpProof:secret,expiresAt:row.expiresAt});
    });
  });
}

export async function changeBank(actor:ActorContext,key:string|null,input:z.infer<typeof bankUpdate>){
  const {stepUpProof,...proposal}=input,fingerprint=bankFingerprint(proposal);
  const result=await commitCommand(actor,"finance.bank.change",key,fingerprint,{
    authorize:(tx)=>requireCapability(tx,actor,"bank.configure"),
    mutate:async(tx)=>{
      validateIban(proposal.iban);
      const [row]=await tx`
        select version_id as "versionId",old_version_id as "previousVersionId",revision,
          to_char(effective_at at time zone 'UTC',${timestamp}) as "effectiveAt",masked_iban as "maskedIban"
        from app.change_collection_bank(${proposal.beneficiary},${proposal.iban},${proposal.revision},${fingerprint},${digest(stepUpProof)})`;
      if(!row)throw new ApiError("stale_revision");
      const saved=bankChangeReceipt.parse(row);
      await appendAudit(tx,{action:"finance.bank_changed",aggregateId:saved.versionId,metadata:{
        oldVersionId:saved.previousVersionId,newVersionId:saved.versionId,revision:saved.revision,maskedIban:saved.maskedIban,
      }});
      return saved;
    },
  });
  return result.data;
}
