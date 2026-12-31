import "server-only";
import { studentMetadataShape, type StudentMetadata } from "@madrasty/contracts";
import type { Transaction } from "@/server/db/scoped";

// Only callers that already hold students.manage may use this helper.
// A missing field retains its previous value; explicit null clears it.
// Student row lock/revision is owned by the existing enclosing mutation.
export async function writeStudentMetadata(tx:Transaction,studentId:string,input:StudentMetadata){
  if(!Object.keys(studentMetadataShape).some(key=>input[key as keyof StudentMetadata]!==undefined))return;
  await tx`insert into app.student_metadata(student_id,official_number,given_name,family_name,nationality,gender,home_language,authorized_pickup_note,raw_father_name,raw_mother_name,raw_address,raw_contact_emails,raw_contact_phones,contact_emails,contact_phones)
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
}
