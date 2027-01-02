import "server-only";
import { officialNumberAvailabilitySchema, studentMetadataShape, type StudentMetadata } from "@madrasty/contracts";
import { withActor,type ActorContext,type Transaction } from "@/server/db/scoped";
import { requireCapability } from "@/server/access/policies";
import { ApiError } from "@/server/http";

// Only callers that already hold students.manage may use this helper.
// A missing field retains its previous value; explicit null clears other metadata only.
// An assigned official number cannot be changed or cleared.
// Student row lock/revision is owned by the existing enclosing mutation.
export async function writeStudentMetadata(tx:Transaction,studentId:string,input:StudentMetadata){
  if(!Object.keys(studentMetadataShape).some(key=>input[key as keyof StudentMetadata]!==undefined))return;
  try{await tx`insert into app.student_metadata(student_id,official_number,given_name,family_name,nationality,gender,home_language,authorized_pickup_note,raw_father_name,raw_mother_name,raw_address,raw_contact_emails,raw_contact_phones,contact_emails,contact_phones)
    values(${studentId},${input.officialNumber??null},${input.givenName??null},${input.familyName??null},${input.nationality??null},${input.gender??null},${input.homeLanguage??null},${input.authorizedPickupNote??null},${input.rawFatherName??null},${input.rawMotherName??null},${input.rawAddress??null},${input.rawContactEmails??null},${input.rawContactPhones??null},${input.contactEmails?tx.array(input.contactEmails):null}::text[],${input.contactPhones?tx.array(input.contactPhones):null}::text[])
    on conflict(student_id) do update set
      official_number=case when ${input.officialNumber!==undefined} then excluded.official_number else student_metadata.official_number end,
      given_name=case when ${input.givenName!==undefined} then excluded.given_name else student_metadata.given_name end,
      family_name=case when ${input.familyName!==undefined} then excluded.family_name else student_metadata.family_name end,
      nationality=case when ${input.nationality!==undefined} then excluded.nationality else student_metadata.nationality end,
      gender=case when ${input.gender!==undefined} then excluded.gender else student_metadata.gender end,
      home_language=case when ${input.homeLanguage!==undefined} then excluded.home_language else student_metadata.home_language end,
      authorized_pickup_note=case when ${input.authorizedPickupNote!==undefined} then excluded.authorized_pickup_note else student_metadata.authorized_pickup_note end,
      raw_father_name=case when ${input.rawFatherName!==undefined} then excluded.raw_father_name else student_metadata.raw_father_name end,
      raw_mother_name=case when ${input.rawMotherName!==undefined} then excluded.raw_mother_name else student_metadata.raw_mother_name end,
      raw_address=case when ${input.rawAddress!==undefined} then excluded.raw_address else student_metadata.raw_address end,
      raw_contact_emails=case when ${input.rawContactEmails!==undefined} then excluded.raw_contact_emails else student_metadata.raw_contact_emails end,
      raw_contact_phones=case when ${input.rawContactPhones!==undefined} then excluded.raw_contact_phones else student_metadata.raw_contact_phones end,
      contact_emails=case when ${input.contactEmails!==undefined} then excluded.contact_emails else student_metadata.contact_emails end,
      contact_phones=case when ${input.contactPhones!==undefined} then excluded.contact_phones else student_metadata.contact_phones end`;
  }catch(error){
    const cause=error as {code?:string;constraint_name?:string;constraint?:string};
    const constraint=cause?.constraint_name??cause?.constraint;
    if(cause?.code==="23505"&&["student_metadata_official_number_key","student_metadata_canonical_official_number_uidx","student_metadata_official_number_reserved"].includes(constraint??""))
      throw new ApiError("conflict",{officialNumber:"error.student_number_taken"});
    if(cause?.code==="23514"&&constraint==="student_metadata_official_number_immutable")
      throw new ApiError("conflict",{officialNumber:"error.student_number_immutable"});
    throw error;
  }
}
export function readOfficialNumberAvailability(actor:ActorContext,numbers:string[]){
  return withActor(actor,async tx=>{
    await requireCapability(tx,actor,"students.manage");
    const [row]=await tx<{available:boolean[]}[]>`select app.student_official_numbers_available(${tx.array(numbers)}::text[]) as available`;
    const checked=officialNumberAvailabilitySchema.parse(row);
    if(checked.available.length!==numbers.length)throw new ApiError("unavailable");
    return checked;
  });
}
