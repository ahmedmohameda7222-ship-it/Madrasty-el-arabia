import { z } from "zod";
import { localeSchema, pageQuerySchema, revisionSchema, schoolDateSchema } from "../http";

const name = z.string().trim().min(1).max(200);
const reason = z.string().trim().min(1).max(400);
const source = z.object({ namespace: z.string().trim().min(1).max(80), key: z.string().trim().min(1).max(160) });
const studentState = z.enum(["active", "inactive"]);
const birthday = z.iso.date().refine(value=>value>="1900-01-01"&&value<=new Date().toISOString().slice(0,10)).nullable().optional();
const familyReference=z.object({id:z.uuid(),displayName:name});
const optionalText=(max:number)=>z.string().trim().min(1).max(max).nullable().optional();
const officialNumber=optionalText(80);
/** Comparison only; never use this key to rewrite the displayed reference. */
const westernDigits=(value:string)=>value.replace(/[٠-٩۰-۹]/g,digit=>String("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹".indexOf(digit)%10));
export function officialStudentNumberKey(value:string){
  const trimmed=value.trim(),translated=westernDigits(trimmed);
  return /^[0-9]+$/.test(translated)?"n:"+(translated.replace(/^0+/,"")||"0"):"t:"+trimmed;
}
export function reservedOfficialStudentNumber(value:string){return /^MA-[0-9]{6,}$/i.test(westernDigits(value.trim()));}
export const officialNumberAvailabilityInput=z.object({officialNumbers:z.array(z.string().trim().min(1).max(80)).min(1).max(50)}).strict();
export const officialNumberAvailabilitySchema=z.object({available:z.array(z.boolean()).min(1).max(50)}).strict();

const unambiguousEmails=z.array(z.string().trim().pipe(z.email().max(254)).transform(value=>value.toLowerCase())).min(1).max(8)
  .refine(values=>new Set(values).size===values.length).nullable().optional();
const unambiguousPhones=z.array(z.string().trim().min(3).max(48).regex(/^[+]?[0-9(). -]+$/).refine(value=>{const digits=value.replace(/[^0-9]/g,"");return digits.length>=3&&digits.length<=20;})).min(1).max(8)
  .refine(values=>new Set(values).size===values.length).nullable().optional();
export const studentMetadataShape={
  officialNumber, givenName:optionalText(200), familyName:optionalText(200), nationality:optionalText(100),
  gender:optionalText(50), homeLanguage:optionalText(100), authorizedPickupNote:optionalText(500),rawFatherName:optionalText(200),rawMotherName:optionalText(200),rawAddress:optionalText(1000),rawContactEmails:optionalText(1000),rawContactPhones:optionalText(1000),
  contactEmails:unambiguousEmails,contactPhones:unambiguousPhones,
};
export const studentMetadataSchema=z.object(studentMetadataShape);
export type StudentMetadata=z.infer<typeof studentMetadataSchema>;

export const studentSchema = z.object({
  id: z.uuid(), studentNumber: z.string().regex(/^MA-\d{6,}$/), displayName: name,
  state: studentState, revision: revisionSchema, officialNumber, birthDate: z.iso.date().nullable().optional(),
  currentClass:z.object({id:z.uuid(),code:z.string(),nameAr:z.string(),nameDe:z.string()}).nullable().optional(),
});
export const createStudentInput = z.object({ displayName: name, source: source.optional(), birthDate:birthday,...studentMetadataShape });
export const updateStudentInput = z.object({ displayName: name, state: studentState, revision: revisionSchema,birthDate:birthday,...studentMetadataShape });

const contact = z.object({
  displayName: name,
  contactEmail: z.email().max(254).transform((value) => value.toLowerCase()).nullable(),
  contactPhone: z.string().trim().min(1).max(48).nullable(),
  correspondenceLocale: localeSchema,
});
export const guardianSchema = contact.extend({
  id: z.uuid(), linkedAccount: z.boolean(), revision: revisionSchema,
  birthDate: z.iso.date().nullable().optional(), emergencyAddress: z.string().nullable().optional(),
});
export const createGuardianInput = contact.extend({ source: source.optional() });
export const updateGuardianInput = contact.extend({ revision: revisionSchema,birthDate:birthday,emergencyAddress:z.string().trim().min(1).max(500).nullable().optional() });
/** Family-first registration: guardian(s) and at least one child are saved atomically. */
export const familySituation = z.enum(["unknown","together","separated","divorced","single","other"]);
export const familyRelationship = z.enum(["unspecified","father","mother","legal","other"]);
export const createFamilyChildInput = z.object({
  displayName: name,
  classId: z.uuid().nullable().optional(),
  birthDate: birthday,
  ...studentMetadataShape,
});
const familyGuardianInput = createGuardianInput.extend({
  existingId:z.uuid().optional(), birthDate: birthday, emergencyAddress: z.string().trim().min(1).max(500).nullable().optional(),
});
const familyChildInput = createFamilyChildInput.extend({
  existingId:z.uuid().optional(),
  payerGuardianIndex:z.int().min(0).max(7).optional(),
  guardianLinks: z.array(z.object({guardianIndex:z.int().min(0).max(7),relationship:familyRelationship,approved:z.boolean()})).min(1).max(8).optional(),
});
export const createFamilyInput = z.object({
  displayName: name.optional(),
  situation: familySituation.optional(),
  guardians: z.array(familyGuardianInput).min(1).max(8)
    .refine((items) => {
      const emails = items.map((item) => item.contactEmail).filter((email) => email !== null);
      return new Set(emails).size === emails.length;
    }, { message: "guardian e-mails must be distinct" }),
  children: z.array(familyChildInput).min(1).max(25),
}).refine(input => input.children.every(child => (!child.existingId||(!child.classId&&!child.birthDate&&Object.keys(studentMetadataShape).every(key=>child[key as keyof StudentMetadata]===undefined))) && (child.guardianLinks ? new Set(child.guardianLinks.map(link=>link.guardianIndex)).size===child.guardianLinks.length && child.guardianLinks.every(link=>link.guardianIndex<input.guardians.length) && child.guardianLinks.some(link=>link.approved) : !input.situation && !input.guardians.some(g=>g.existingId) && !child.existingId)),{message:"Each child needs an explicit, valid approved guardian"}).refine(input=>new Set(input.guardians.flatMap(g=>g.existingId?[g.existingId]:[])).size===input.guardians.filter(g=>g.existingId).length&&new Set(input.children.flatMap(c=>c.existingId?[c.existingId]:[])).size===input.children.filter(c=>c.existingId).length,{message:"Do not select a person twice"}).refine(input=>input.children.every(c=>c.payerGuardianIndex===undefined||(!c.existingId&&c.guardianLinks?.some(l=>l.guardianIndex===c.payerGuardianIndex&&l.approved))),{message:"Select an approved payer for a new child"});
export const createdFamilySchema = z.object({
  familyId: z.uuid().optional(),
  guardianIds: z.array(z.uuid()).min(1),
  children: z.array(studentSchema).min(1),
  registrationResults:z.array(z.object({studentId:z.uuid(),profile:z.enum(["created","existing"]),approvedLinks:z.int().nonnegative(),pendingLinks:z.int().nonnegative(),
    placement:z.object({classId:z.uuid(),code:z.string(),nameAr:z.string(),nameDe:z.string(),effectiveFrom:z.iso.date(),effectiveUntil:z.iso.date()}).nullable(),
    payer:z.enum(["designated","not_designated_in_registration"]),fees:z.literal("not_issued"),invitation:z.literal("not_sent")})).max(25).optional(),
});

export const childLinkSchema = z.object({
  id: z.uuid(), guardianId: z.uuid(), studentId: z.uuid(), state: z.enum(["pending", "approved", "revoked"]),
  studentName: name, studentNumber: z.string(), reason: z.string(), revision: revisionSchema,
  relationship: familyRelationship.optional(),
});
export const guardianDetailSchema = guardianSchema.extend({ links: childLinkSchema.array(),familyGroups:familyReference.array().optional(),invitationEligible:z.boolean().optional() }).refine(record=>record.links.every(link=>link.guardianId===record.id));
export const studentDetailSchema=studentSchema.extend({...studentMetadataShape,guardianRelationships:childLinkSchema.extend({guardianName:name}).array().optional(),familyGroups:familyReference.array().optional()});
export const createLinkInput = z.object({ guardianId: z.uuid(), studentId: z.uuid(), approvalReason: reason.optional() });
export const changeLinkInput = z.object({ revision: revisionSchema, reason });

export const familyQuerySchema = pageQuerySchema.extend({
  query: z.string().trim().max(120).optional(),
  cursor: z.uuid().optional(),
  sort:z.enum(["id","name"]).optional(),
  state:studentState.optional(),
  classId:z.union([z.uuid(),z.literal("none")]).optional(),
  ungrouped:z.literal("true").optional(),
});
/** Opt-in guardian Home projection, not a task-completion or all-family finance count. */
export const childHomeSummarySchema=z.discriminatedUnion("state",[
  z.object({state:z.literal("unavailable")}),
  z.object({state:z.literal("ready"),schoolDate:schoolDateSchema,checkedAt:z.iso.datetime(),
    visibleItemCount:z.int().nonnegative().optional(),
    recentChildNotice:z.object({template:z.enum(["attendance_unexcused","attendance_corrected","arrival_confirmed","exam_scheduled","homework_assigned","homework_updated","result_published","result_corrected"]),createdAt:z.iso.datetime()}).nullable().optional(),
    attendance:z.union([
      z.object({state:z.literal("recorded"),status:z.enum(["present","late","absent_unexcused","absent_excused"])}),
      z.object({state:z.enum(["not_recorded","cancelled","unavailable"])}),
    ]),
    homework:z.union([z.object({state:z.literal("upcoming"),id:z.uuid(),title:z.string().min(1).max(200),dueDate:schoolDateSchema}),z.object({state:z.literal("none")})]),
    exam:z.union([z.object({state:z.literal("upcoming"),id:z.uuid(),title:z.string().min(1).max(200),date:schoolDateSchema,time:z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/).nullable()}),z.object({state:z.literal("none")})]),
    fee:z.union([z.object({state:z.literal("open"),id:z.uuid(),dueDate:schoolDateSchema,currency:z.string().regex(/^[A-Z]{3}$/),balanceMinor:z.int().positive()}),z.object({state:z.literal("no_visible_open_invoice")})]),
  }),
]);
export type ChildHomeSummary=z.infer<typeof childHomeSummarySchema>;

export const childSummarySchema = studentSchema.pick({ id: true, studentNumber: true, officialNumber:true, displayName: true }).extend({
  currentClass: z.object({ id: z.uuid(), code: z.string(), nameAr: z.string(), nameDe: z.string() }).nullable().optional(),
  homeSummary:childHomeSummarySchema.optional(),
});

export type Student = z.infer<typeof studentSchema>;
export type Guardian = z.infer<typeof guardianSchema>;
export type ChildLink = z.infer<typeof childLinkSchema>;

export const familyGroupSummary = z.object({id:z.uuid(),displayName:name,guardianCount:z.int().nonnegative(),childCount:z.int().nonnegative(),revision:revisionSchema});
export const familyGroupDetail = familyGroupSummary.extend({situation:familySituation,guardians:guardianSchema.array(),children:studentSchema.array(),links:childLinkSchema.array()});
export const familyGroupQuery = z.object({query:z.string().trim().max(120).optional(),cursor:z.uuid().optional(),limit:z.coerce.number().int().min(1).max(100).default(50)});

export const familyGroupEdit=z.object({displayName:name,situation:familySituation,revision:revisionSchema});
export const familyGroupAttach=z.object({kind:z.enum(["guardian","student"]),personId:z.uuid(),revision:revisionSchema});
export const familyGroupChildInput=createFamilyChildInput.extend({guardianLinks:z.array(z.object({guardianId:z.uuid(),relationship:familyRelationship,approved:z.boolean()})).min(1).max(8),revision:revisionSchema}).refine(v=>v.guardianLinks.some(l=>l.approved)&&new Set(v.guardianLinks.map(l=>l.guardianId)).size===v.guardianLinks.length);

export const familyOverviewSchema=z.object({activeStudents:z.int().nonnegative(),families:z.int().nonnegative(),ungroupedGuardians:z.int().nonnegative()});
export const familyGroupGuardianInput=createGuardianInput.extend({birthDate:birthday,emergencyAddress:z.string().trim().min(1).max(500).nullable().optional(),revision:revisionSchema});
