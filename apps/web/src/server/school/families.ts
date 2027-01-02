import "server-only";
import {
  childLinkSchema, childSummarySchema, childHomeSummarySchema, guardianDetailSchema, guardianSchema, studentSchema, studentDetailSchema,
  createFamilyInput, createFamilyChildInput, createdFamilySchema, familyGroupSummary, familyGroupDetail, type familyGroupQuery, type familyGroupEdit, type familyGroupAttach, type familyGroupChildInput, type familyGroupGuardianInput, familyOverviewSchema,
  type createGuardianInput, type createLinkInput, type createStudentInput, type changeLinkInput,
  type updateGuardianInput, type updateStudentInput, type familyQuerySchema,
} from "@madrasty/contracts";
import { z } from "zod";
import { requireCapability } from "@/server/access/policies";
import { commitCommand, hashCommand, requireRevision } from "@/server/db/commands";
import { appendAudit, appendEvent } from "@/server/db/outbox";
import { withActor, type ActorContext, type Transaction } from "@/server/db/scoped";
import { ApiError } from "@/server/http";
import { classRecord, yearRecord, insertEnrollment } from "./enrollments";
import { writeStudentMetadata } from "./student-metadata";

type Query = z.infer<typeof familyQuerySchema>;
const office = (ctx: ActorContext) => (tx: Transaction) => requireCapability(tx, ctx, "students.manage");
const accessError = () => new ApiError("not_found");

async function student(tx: Transaction, id: string, lock = false) {
  const [row] = await tx`
    select s.id,s.student_number as "studentNumber",s.display_name as "displayName",s.state,s.revision,m.official_number as "officialNumber"
    from app.student s left join app.student_metadata m on m.student_id=s.id where s.id = ${id} ${lock ? tx`for update of s` : tx``}
  `;
  if (!row) throw accessError();
  return studentSchema.parse(row);
}

async function guardian(tx: Transaction, id: string, lock = false) {
  const [row] = await tx`
    select id, display_name as "displayName", contact_email as "contactEmail", contact_phone as "contactPhone",
      correspondence_locale as "correspondenceLocale", account_id is not null as "linkedAccount", revision
    from app.guardian_profile where id = ${id} ${lock ? tx`for update` : tx``}
  `;
  if (!row) throw accessError();
  return guardianSchema.parse(row);
}

async function link(tx: Transaction, id: string, lock = false) {
  const [row] = await tx`
    select l.id, l.guardian_id as "guardianId", l.student_id as "studentId", l.state, l.reason, l.revision, l.relationship,
      s.display_name as "studentName", s.student_number as "studentNumber"
    from app.child_link l join app.student s on s.id = l.student_id where l.id = ${id}
    ${lock ? tx`for update of l` : tx``}
  `;
  if (!row) throw accessError();
  return childLinkSchema.parse(row);
}

function slice<T extends { id: string }>(rows: T[], limit: number) {
  return { rows: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : undefined };
}

export function listStudents(ctx: ActorContext, query: Query) {
  return withActor(ctx, async (tx) => {
    await office(ctx)(tx);
    const term = (query.query ?? "").toLowerCase();
    const rows=await tx`
      select s.id,s.student_number as "studentNumber",s.display_name as "displayName",s.state,s.revision,m.official_number as "officialNumber",c.value as "currentClass"
      from app.student s left join app.student_metadata m on m.student_id=s.id
      left join lateral (select jsonb_build_object('id',cl.id,'code',cl.code,'nameAr',cl.name_ar,'nameDe',cl.name_de) as value
        from app.enrollment e join app.school_class cl on cl.id=e.class_id
        where e.student_id=s.id and e.voided_at is null and app.school_today()>=e.effective_from and app.school_today()<e.effective_until limit 1) c on true
      where (${query.cursor??null}::uuid is null or ${query.sort==="name"?tx`(lower(s.display_name),s.id) > (select lower(display_name),id from app.student where id=${query.cursor??null}::uuid)`:tx`s.id>${query.cursor??null}::uuid`})
        and (${term}='' or strpos(lower(s.display_name),${term})>0 or strpos(lower(s.student_number),${term})>0 or strpos(lower(m.official_number),${term})>0
          or exists(select 1 from app.child_link l join app.guardian_profile g on g.id=l.guardian_id
            where l.student_id=s.id and l.state in ('approved','pending') and strpos(lower(g.display_name),${term})>0))
        and (${query.state??null}::text is null or s.state=${query.state??null})
        and (${query.classId===undefined?tx`true`:query.classId==="none"?tx`c.value is null`:tx`c.value->>'id'=${query.classId}`})
      order by ${query.sort==="name"?tx`lower(s.display_name),s.id`:tx`s.id`} limit ${query.limit+1}
    `;
    return slice(studentSchema.array().parse(rows), query.limit);
  });
}

export function readStudent(ctx: ActorContext, id: string) {
  return withActor(ctx, async (tx) => {
    await office(ctx)(tx);
    const [row]=await tx`
      select s.id,s.student_number as "studentNumber",s.display_name as "displayName",s.state,s.revision,
        s.birth_date::text as "birthDate",m.official_number as "officialNumber",m.given_name as "givenName",m.family_name as "familyName",
        m.nationality,m.gender,m.home_language as "homeLanguage",m.authorized_pickup_note as "authorizedPickupNote",m.raw_father_name as "rawFatherName",m.raw_mother_name as "rawMotherName",m.raw_address as "rawAddress",m.raw_contact_emails as "rawContactEmails",m.raw_contact_phones as "rawContactPhones",m.contact_emails as "contactEmails",m.contact_phones as "contactPhones",
        (select jsonb_build_object('id',cl.id,'code',cl.code,'nameAr',cl.name_ar,'nameDe',cl.name_de)
          from app.enrollment e join app.school_class cl on cl.id=e.class_id
          where e.student_id=s.id and e.voided_at is null and app.school_today()>=e.effective_from and app.school_today()<e.effective_until
          limit 1) as "currentClass",
        coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'guardianId',l.guardian_id,'studentId',l.student_id,
          'state',l.state,'reason',l.reason,'revision',l.revision,'relationship',l.relationship,
          'guardianName',g.display_name,'studentName',s.display_name,'studentNumber',s.student_number) order by l.created_at desc,l.id)
          from app.child_link l join app.guardian_profile g on g.id=l.guardian_id where l.student_id=s.id),'[]'::jsonb) as "guardianRelationships",
        coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'displayName',f.display_name) order by f.display_name,f.id)
          from app.family_group_student m join app.family_group f on f.id=m.family_id where m.student_id=s.id),'[]'::jsonb) as "familyGroups"
      from app.student s left join app.student_metadata m on m.student_id=s.id where s.id=${id}
    `;
    if(!row)throw accessError();
    return studentDetailSchema.parse(row);
  });
}

export function createStudent(ctx: ActorContext, key: string | null, input: z.infer<typeof createStudentInput>) {
  return commitCommand(ctx, "school.student.create", key, hashCommand(input), {
    authorize: office(ctx),
    mutate: async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        insert into app.student (display_name, source_namespace, external_key,birth_date)
        values (${input.displayName}, ${input.source?.namespace ?? null}, ${input.source?.key ?? null},${input.birthDate??null}::date) returning id
      `;
      await writeStudentMetadata(tx,row.id,input);
      await appendAudit(tx, { action: "school.student_created", aggregateId: row.id });
      return student(tx, row.id);
    },
  });
}

export function updateStudent(ctx: ActorContext, id: string, key: string | null, input: z.infer<typeof updateStudentInput>) {
  return commitCommand(ctx, "school.student.update", key, hashCommand({ id, ...input }), {
    authorize: async (tx) => { await office(ctx)(tx); await student(tx, id); },
    mutate: async (tx) => {
      const current = await student(tx, id, true);
      requireRevision(current.revision, input.revision);
      await tx`
        update app.student set display_name = ${input.displayName}, state = ${input.state},
          birth_date=case when ${input.birthDate!==undefined} then ${input.birthDate??null}::date else birth_date end,
          revision = revision + 1 where id = ${id}
      `;
      await writeStudentMetadata(tx,id,input);
      await appendAudit(tx, { action: "school.student_updated", aggregateId: id, metadata: { revision: current.revision + 1 } });
      return student(tx, id);
    },
  });
}

export function listGuardians(ctx: ActorContext, query: Query) {
  return withActor(ctx, async (tx) => {
    await office(ctx)(tx);
    const term = (query.query ?? "").toLowerCase();
    const rows=await tx`
      select g.id,g.display_name as "displayName",g.contact_email as "contactEmail",g.contact_phone as "contactPhone",
        g.correspondence_locale as "correspondenceLocale",g.account_id is not null as "linkedAccount",g.revision
      from app.guardian_profile g
      where (${query.cursor??null}::uuid is null or ${query.sort==="name"?tx`(lower(g.display_name),g.id)>(select lower(display_name),id from app.guardian_profile where id=${query.cursor??null}::uuid)`:tx`g.id>${query.cursor??null}::uuid`})
      and (${term}='' or strpos(lower(g.display_name),${term})>0)
      and (${query.ungrouped!=="true"} or not exists(select 1 from app.family_group_guardian m where m.guardian_id=g.id))
      order by ${query.sort==="name"?tx`lower(g.display_name),g.id`:tx`g.id`} limit ${query.limit+1}`;
    return slice(guardianSchema.array().parse(rows), query.limit);
  });
}

export function readGuardian(ctx: ActorContext, id: string) {
  return withActor(ctx, async (tx) => {
    await office(ctx)(tx);
    const [row]=await tx`
      select g.id,g.display_name as "displayName",g.contact_email as "contactEmail",g.contact_phone as "contactPhone",
        g.correspondence_locale as "correspondenceLocale",g.account_id is not null as "linkedAccount",g.revision,
        g.birth_date::text as "birthDate",g.emergency_address as "emergencyAddress",
        (g.account_id is null and g.contact_email is not null and app.guardian_link_available(g.id)) as "invitationEligible",
        coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'guardianId',l.guardian_id,'studentId',l.student_id,
          'state',l.state,'reason',l.reason,'revision',l.revision,'relationship',l.relationship,
          'studentName',s.display_name,'studentNumber',s.student_number) order by l.created_at desc,l.id)
          from app.child_link l join app.student s on s.id=l.student_id where l.guardian_id=g.id),'[]'::jsonb) as links,
        coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'displayName',f.display_name) order by f.display_name,f.id)
          from app.family_group_guardian m join app.family_group f on f.id=m.family_id where m.guardian_id=g.id),'[]'::jsonb) as "familyGroups"
      from app.guardian_profile g where g.id=${id}
    `;
    if(!row)throw accessError();
    return guardianDetailSchema.parse(row);
  });
}

export function createGuardian(ctx: ActorContext, key: string | null, input: z.infer<typeof createGuardianInput>) {
  return commitCommand(ctx, "school.guardian.create", key, hashCommand(input), {
    authorize: office(ctx),
    mutate: async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        insert into app.guardian_profile (display_name, contact_email, contact_phone, correspondence_locale, source_namespace, external_key)
        values (${input.displayName}, ${input.contactEmail}, ${input.contactPhone}, ${input.correspondenceLocale},
          ${input.source?.namespace ?? null}, ${input.source?.key ?? null}) returning id
      `;
      await appendAudit(tx, { action: "school.guardian_created", aggregateId: row.id });
      return guardian(tx, row.id);
    },
  });
}

export function updateGuardian(ctx: ActorContext, id: string, key: string | null, input: z.infer<typeof updateGuardianInput>) {
  return commitCommand(ctx, "school.guardian.update", key, hashCommand({ id, ...input }), {
    authorize: async (tx) => { await office(ctx)(tx); await guardian(tx, id); },
    mutate: async (tx) => {
      const current = await guardian(tx, id, true);
      requireRevision(current.revision, input.revision);
      if (current.linkedAccount && current.contactEmail !== input.contactEmail) {
        throw new ApiError("validation", { contactEmail: "error.validation" });
      }
      await tx`
        update app.guardian_profile set display_name = ${input.displayName}, contact_email = ${input.contactEmail},
          contact_phone = ${input.contactPhone}, correspondence_locale = ${input.correspondenceLocale},
          birth_date=case when ${input.birthDate!==undefined} then ${input.birthDate??null}::date else birth_date end,
          emergency_address=case when ${input.emergencyAddress!==undefined} then ${input.emergencyAddress??null} else emergency_address end,
          revision = revision + 1 where id = ${id}
      `;
      await appendAudit(tx, { action: "school.guardian_updated", aggregateId: id, metadata: { revision: current.revision + 1 } });
      return guardian(tx, id);
    },
  });
}

async function publishLinkEvent(tx: Transaction, ctx: ActorContext, id: string) {
  const saved = await link(tx, id);
  await appendAudit(tx, { action: `family.link_${saved.state}`, aggregateId: id, metadata: { revision: saved.revision } });
  const adult = await guardian(tx, saved.guardianId);
  if (saved.state === "revoked" || (saved.state === "approved" && adult.linkedAccount)) {
    await appendEvent(tx, { type: `family.link_${saved.state}`, actorId: ctx.accountId, aggregateId: id,
      payload: { revision: saved.revision, studentId: saved.studentId, guardianId: saved.guardianId } });
  }
  return saved;
}

export function createLink(ctx: ActorContext, key: string | null, input: z.infer<typeof createLinkInput>) {
  return commitCommand(ctx, "school.guardian_link.create", key, hashCommand(input), {
    authorize: async (tx) => {
      await office(ctx)(tx);
      await guardian(tx, input.guardianId);
      await student(tx, input.studentId);
    },
    mutate: async (tx) => {
      const child = await student(tx, input.studentId, true);
      if (child.state !== "active") throw new ApiError("validation");
      const approved = input.approvalReason !== undefined;
      const [row] = await tx<{ id: string }[]>`
        insert into app.child_link (guardian_id, student_id, state, effective_from, changed_by, reason)
        values (${input.guardianId}, ${input.studentId}, ${approved ? "approved" : "pending"},
          case when ${approved} then now() else null end, ${ctx.accountId}, ${input.approvalReason ?? ""}) returning id
      `;
      return publishLinkEvent(tx, ctx, row.id);
    },
  });
}

export function changeLink(
  ctx: ActorContext, id: string, action: "approve" | "revoke", key: string | null, input: z.infer<typeof changeLinkInput>,
) {
  return commitCommand(ctx, `school.guardian_link.${action}`, key, hashCommand({ id, ...input }), {
    authorize: async (tx) => { await office(ctx)(tx); await link(tx, id); },
    mutate: async (tx) => {
      const current = await link(tx, id, true);
      requireRevision(current.revision, input.revision);
      if (current.state === "revoked" || (action === "approve" && current.state !== "pending")) throw new ApiError("conflict");
      if (action === "approve" && (await student(tx, current.studentId, true)).state !== "active") throw new ApiError("validation");
      await tx`
        update app.child_link set state = ${action === "approve" ? "approved" : "revoked"},
          effective_from = case when ${action === "approve"} then now() else effective_from end,
          effective_until = case when ${action === "revoke"} then greatest(now(), effective_from) else null end,
          changed_by = ${ctx.accountId}, reason = ${input.reason}, revision = revision + 1 where id = ${id}
      `;
      return publishLinkEvent(tx, ctx, id);
    },
  });
}

// At most twelve authorized child IDs per opt-in page. These existing runtime-granted
// projections apply the same linked child, published academic, approved attendance and
// payer-visible invoice boundaries as their dedicated routes. No drafts, unread messages,
// completion assumptions or per-family balance totals are inferred. Visible item count
// includes upcoming homework/exams and payer-visible open invoices, not completion status.
const homePageLimit=12;
async function homeSummaries(tx:Transaction,ids:string[]){
  if(!ids.length)return new Map<string,z.infer<typeof childHomeSummarySchema>>();
  try{
    const rows=await tx.savepoint(async scoped=>{
      // The adapter's established actor transaction has an 8s statement timeout.
      // Bound the optional work and rollback its failure without losing the list.
      await scoped`select set_config('statement_timeout','2000ms',true)`;
      return scoped`
        with linked as materialized (
          select child.id from unnest(${scoped.array(ids)}::uuid[]) as child(id) where app.has_child_link(child.id)
        ), clock as (select app.school_today() as day),
        recent_notices as materialized (
          select id,template_key,created_at from app.notice_inbox()
          where not superseded and template_key in ('attendance_unexcused','attendance_corrected','arrival_confirmed','exam_scheduled','homework_assigned','homework_updated','result_published','result_corrected')
          order by created_at desc,id desc limit 20
        ), current_notice_targets as materialized (
          select n.template_key,n.created_at,n.id,target.item from recent_notices n
          cross join lateral app.open_school_notice(n.id) destination
          cross join lateral jsonb_array_elements(destination.targets) target(item)
          where target.item ? 'childId'
        )
        select linked.id,
          case when clock.day is null then jsonb_build_object('state','unavailable')
          else jsonb_build_object(
            'state','ready','schoolDate',clock.day::text,
            'checkedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
            'visibleItemCount',coalesce(h.total,0)+coalesce(e.total,0)+coalesce(f.total,0),
            'recentChildNotice',n.value,
            'attendance',case when a.total=0 then jsonb_build_object('state','not_recorded')
              when a.total<>1 then jsonb_build_object('state','unavailable')
              when a.cancelled then jsonb_build_object('state','cancelled')
              when a.status is not null then jsonb_build_object('state','recorded','status',a.status)
              else jsonb_build_object('state','unavailable') end,
            'homework',coalesce(h.value,jsonb_build_object('state','none')),
            'exam',coalesce(e.value,jsonb_build_object('state','none')),
            'fee',coalesce(f.value,jsonb_build_object('state','no_visible_open_invoice'))
          ) end as summary
        from linked cross join clock
        left join lateral (
          select count(*)::int as total,bool_or(recent.cancelled) as cancelled,max(recent.status::text) as status
          from (select status,cancelled from app.approved_attendance_rows(linked.id,null,clock.day,clock.day,null,true)
            where clock.day is not null limit 2) recent
        ) a on true
        left join lateral (
          select jsonb_build_object('state','upcoming','id',p.id,'title',p.title,'dueDate',p.due_on::text) as value,count(*) over()::int as total
          from app.homework_projection(linked.id,null,null,null) p
          where clock.day is not null and p.issued_on<=clock.day and p.due_on>=clock.day
          order by p.due_on,p.id limit 1
        ) h on true
        left join lateral (
          select jsonb_build_object('state','upcoming','id',p.id,'title',p.title,'date',p.announced_date::text,'time',left(p.announced_time::text,5)) as value,count(*) over()::int as total
          from app.exam_projection(linked.id,null,null,null) p
          where clock.day is not null and p.announcement_id is not null and p.result_id is null
            and (p.announced_date>clock.day or (p.announced_date=clock.day and (p.announced_time is null or p.announced_time>=(now() at time zone (select timezone from app.timetable_week_info(null)))::time)))
          order by p.announced_date,p.announced_time nulls last,p.id limit 1
        ) e on true
        left join lateral (
          select jsonb_build_object('state','open','id',p.id,'dueDate',p.due_date::text,'currency',p.currency,'balanceMinor',p.balance_minor::float8) as value,count(*) over()::int as total
          from app.invoice_rows(null,null,linked.id,null,false) p
          where clock.day is not null and p.student_id=linked.id and p.state in ('unpaid','partial') and p.balance_minor>0
          order by p.due_date,p.id limit 1
        ) f on true
        left join lateral (
          select jsonb_build_object('template',template_key,'createdAt',to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) as value
          from current_notice_targets where item->>'childId'=linked.id::text
          order by created_at desc,id desc limit 1
        ) n on true
      `;
    });
    return new Map(rows.map(row=>[z.uuid().parse(row.id),childHomeSummarySchema.parse(row.summary)]));
  }catch(error){
    // Permission denial is not an empty or unavailable child scope.
    if(error&&typeof error==="object"&&"code" in error&&error.code==="42501")throw error;
    return undefined;
  }
}
export function listChildren(ctx: ActorContext, query: Pick<Query, "cursor" | "limit">&{home?:"1"}) {
  if (ctx.persona !== "guardian") throw new ApiError("forbidden");
  return withActor(ctx, async (tx) => {
    const limit=query.home==="1"?Math.min(query.limit,homePageLimit):query.limit;
    const rows = await tx`
      select id, student_number as "studentNumber", display_name as "displayName", app.child_official_number(id) as "officialNumber", app.child_current_class(id) as "currentClass"
      from app.student where app.has_child_link(id)
        and (${query.cursor ?? null}::uuid is null or id > ${query.cursor ?? null}::uuid)
      order by id limit ${limit + 1}
    `;
    const found=slice(childSummarySchema.array().parse(rows),limit);
    if(query.home!=="1"||!found.rows.length)return found;
    const summary=await homeSummaries(tx,found.rows.map(row=>row.id));
    if(!summary)return {...found,rows:found.rows.map(row=>({...row,homeSummary:{state:"unavailable" as const}}))};
    // A revoked child omitted from the second authoritative projection cannot be
    // resurrected by the initial list, while the original cursor still advances.
    return {...found,rows:found.rows.flatMap(row=>{const homeSummary=summary.get(row.id);return homeSummary?[{...row,homeSummary}]:[];})};
  });
}

export function readChild(ctx: ActorContext, id: string) {
  if (ctx.persona !== "guardian") throw new ApiError("forbidden");
  return withActor(ctx, async (tx) => {
    const [row] = await tx`
      select id, student_number as "studentNumber", display_name as "displayName", app.child_official_number(id) as "officialNumber", app.child_current_class(id) as "currentClass"
      from app.student where id = ${id} and app.has_child_link(id)
    `;
    if (!row) throw accessError();
    return childSummarySchema.parse(row);
  });
}

/**
 * Class placement is optional per child. A selected class starts on the
 * first eligible day of its school year, or today if already in progress.
 * The existing enrollment trigger enforces capacity and non-overlap.
 */
async function placeFamilyChild(tx: Transaction, studentId: string, classId: string | null | undefined) {
  if (!classId) return;
  const classroom = await classRecord(tx, classId);
  const year = await yearRecord(tx, classroom.yearId);
  const [school] = await tx<{ today: string }[]>`select app.school_today()::text as today`;
  const from = school.today < year.starts ? year.starts : school.today;
  if (year.state === "closed" || from >= year.ends) throw new ApiError("validation", { classId: "error.validation" });
  const placed=await insertEnrollment(tx, studentId, classId, classroom.yearId, from, year.ends);
  return {classId:placed.classId,code:classroom.code,nameAr:classroom.nameAr,nameDe:classroom.nameDe,effectiveFrom:placed.effectiveFrom,effectiveUntil:placed.effectiveUntil};
}

async function addFamilyStudent(tx: Transaction, actor: ActorContext, child: z.infer<typeof createFamilyChildInput>, guardianIds: string[], links?: z.infer<typeof createFamilyInput>["children"][number]["guardianLinks"],onPlacement?:(placement:NonNullable<Awaited<ReturnType<typeof placeFamilyChild>>>)=>void) {
  const [created] = await tx<{ id: string }[]>`
    insert into app.student(display_name,birth_date) values (${child.displayName},${child.birthDate??null}::date) returning id
  `;
  await writeStudentMetadata(tx,created.id,child);
  await assignFamilyLinks(tx,actor,created.id,guardianIds,links);
  const placement=await placeFamilyChild(tx, created.id, child.classId);
  if(placement)onPlacement?.(placement);
  await appendAudit(tx, { action: "school.student_created", aggregateId: created.id });
  return student(tx, created.id);
}
async function assignFamilyLinks(tx:Transaction,actor:ActorContext,studentId:string,guardianIds:string[],links?:z.infer<typeof createFamilyInput>["children"][number]["guardianLinks"]){
  const selected=links??guardianIds.map((_,guardianIndex)=>({guardianIndex,relationship:"unspecified" as const,approved:true}));
  for(const entry of selected){
    const guardianId=guardianIds[entry.guardianIndex];
    if(!guardianId)throw new ApiError("validation");
    const state=entry.approved?"approved":"pending";
    const [current]=await tx<{state:string}[]>`select state from app.child_link where guardian_id=${guardianId} and student_id=${studentId} and state<>'revoked' for update`;
    // Existing access must be changed only in the existing explicit approve/revoke workflow.
    if(current){if(current.state!==state)throw new ApiError("conflict");continue;}
    const [revoked]=await tx`select id from app.child_link where guardian_id=${guardianId} and student_id=${studentId} and state='revoked' limit 1`;
    if(revoked)throw new ApiError("conflict");
    const [relation]=await tx<{id:string}[]>`
      insert into app.child_link(guardian_id,student_id,state,effective_from,changed_by,reason,relationship)
      values (${guardianId},${studentId},${state},case when ${entry.approved} then now() else null end,${actor.accountId},'School registration',${entry.relationship}) returning id`;
    await publishLinkEvent(tx,actor,relation.id);
  }
}

export function createFamily(ctx: ActorContext, key: string | null, input: z.infer<typeof createFamilyInput>) {
  return commitCommand(ctx, "school.family.create", key, hashCommand(input), {
    authorize: async tx=>{await office(ctx)(tx);if(input.children.some(c=>c.payerGuardianIndex!==undefined))await requireCapability(tx,ctx,"finance.issue");},
    mutate: async (tx) => {
      // Duplicate contacts should be selected from existing family records, not cloned.
      for (const adult of input.guardians) {
        if(adult.existingId){await guardian(tx,adult.existingId,true);continue;}
        if (adult.contactEmail) {
          const existing = await tx`select id from app.guardian_profile where contact_email = ${adult.contactEmail}`;
          if (existing.length) throw new ApiError("conflict");
        }
      }
      const [family]=await tx<{id:string}[]>`insert into app.family_group(display_name,situation) values (${input.displayName??input.guardians[0].displayName},${input.situation??"unknown"}) returning id`;
      const guardianIds: string[] = [];
      for (const adult of input.guardians) {
        if(adult.existingId){guardianIds.push(adult.existingId);await tx`insert into app.family_group_guardian(family_id,guardian_id) values (${family.id},${adult.existingId})`;continue;}
        const [saved] = await tx<{ id: string }[]>`
          insert into app.guardian_profile(display_name,contact_email,contact_phone,correspondence_locale,birth_date,emergency_address)
          values (${adult.displayName},${adult.contactEmail},${adult.contactPhone},${adult.correspondenceLocale},${adult.birthDate??null}::date,${adult.emergencyAddress??null})
          returning id
        `;
        guardianIds.push(saved.id);
        await tx`insert into app.family_group_guardian(family_id,guardian_id) values (${family.id},${saved.id})`;
        await appendAudit(tx, { action: "school.guardian_created", aggregateId: saved.id });
      }
      const children = [];
      const registrationResults:NonNullable<z.infer<typeof createdFamilySchema>["registrationResults"]>=[];
      for (const child of input.children) {
        let placement:NonNullable<z.infer<typeof createdFamilySchema>["registrationResults"]>[number]["placement"]=null;
        const row=child.existingId?await student(tx,child.existingId,true):await addFamilyStudent(tx,ctx,child,guardianIds,child.guardianLinks,placed=>{placement=placed;});
        if(child.existingId){if(row.state!=="active")throw new ApiError("validation");await assignFamilyLinks(tx,ctx,row.id,guardianIds,child.guardianLinks);}
        if(child.payerGuardianIndex!==undefined){
          const [payer]=await tx<{revision:number|null}[]>`select app.set_billing_payer(${row.id},${guardianIds[child.payerGuardianIndex]},app.billing_school_month(),0) as revision`;
          if(payer.revision===null)throw new ApiError("stale_revision");
          await appendAudit(tx,{action:"finance.payer_designated",aggregateId:row.id,metadata:{revision:payer.revision}});
        }
        const [links]=await tx<{approved:number;pending:number}[]>`select (count(*) filter (where state='approved'))::int as approved,
          (count(*) filter (where state='pending'))::int as pending from app.child_link where student_id=${row.id} and guardian_id=any(${tx.array(guardianIds)}::uuid[])`;
        registrationResults.push({studentId:row.id,profile:child.existingId?"existing":"created",approvedLinks:links.approved,pendingLinks:links.pending,
          placement,payer:child.payerGuardianIndex!==undefined?"designated":"not_designated_in_registration",fees:"not_issued",invitation:"not_sent"});
        children.push(row);
        await tx`insert into app.family_group_student(family_id,student_id) values (${family.id},${row.id})`;
      }
      await appendAudit(tx,{action:"school.family_created",aggregateId:family.id});
      return createdFamilySchema.parse({familyId:family.id,guardianIds,children,registrationResults});
    },
  });
}

export function createFamilyChild(ctx: ActorContext, guardianId: string, key: string | null, input: z.infer<typeof createFamilyChildInput>) {
  return commitCommand(ctx, "school.family.child.create", key, hashCommand({ guardianId, ...input }), {
    authorize: async (tx) => { await office(ctx)(tx); await guardian(tx, guardianId); },
    mutate: async (tx) => {
      // Do not guess co-guardian links from siblings: blended families may
      // have different adults. New links require explicit verified selection.
      return addFamilyStudent(tx, ctx, input, [guardianId]);
    },
  });
}

// These office-only records deliberately do not use membership to authorize child access.
export function listFamilyGroups(ctx:ActorContext,query:z.infer<typeof familyGroupQuery>){
  return withActor(ctx,async tx=>{
    await office(ctx)(tx);
    const term=(query.query??"").toLowerCase();
    const rows=familyGroupSummary.array().parse(await tx`
      select f.id,f.display_name as "displayName",f.revision,
      (select count(*)::int from app.family_group_guardian g where g.family_id=f.id) as "guardianCount",
      (select count(*)::int from app.family_group_student c where c.family_id=f.id) as "childCount"
      from app.family_group f
      where (${query.cursor??null}::uuid is null or (lower(f.display_name),f.id) > (select lower(display_name),id from app.family_group where id=${query.cursor??null}::uuid))
      and (${term}='' or strpos(lower(f.display_name),${term})>0
        or exists(select 1 from app.family_group_guardian m join app.guardian_profile g on g.id=m.guardian_id where m.family_id=f.id and strpos(lower(g.display_name),${term})>0)
        or exists(select 1 from app.family_group_student m join app.student s on s.id=m.student_id where m.family_id=f.id and strpos(lower(s.display_name),${term})>0))
      order by lower(f.display_name),f.id limit ${query.limit+1}`);
    return slice(rows,query.limit);
  });
}
export function readFamilyGroup(ctx:ActorContext,id:string){
  return withActor(ctx,async tx=>{
    await office(ctx)(tx);
    const [family]=await tx`select id,display_name as "displayName",situation,revision from app.family_group where id=${id}`;
    if(!family)throw accessError();
    const guardians=guardianSchema.array().parse(await tx`select g.id,g.display_name as "displayName",g.contact_email as "contactEmail",g.contact_phone as "contactPhone",g.correspondence_locale as "correspondenceLocale",g.account_id is not null as "linkedAccount",g.revision from app.family_group_guardian m join app.guardian_profile g on g.id=m.guardian_id where m.family_id=${id} order by g.display_name,g.id`);
    const children=studentSchema.array().parse(await tx`select s.id,s.student_number as "studentNumber",s.display_name as "displayName",s.state,s.revision,meta.official_number as "officialNumber" from app.family_group_student m join app.student s on s.id=m.student_id left join app.student_metadata meta on meta.student_id=s.id where m.family_id=${id} order by s.display_name,s.id`);
    const links=childLinkSchema.array().parse(await tx`select l.id,l.guardian_id as "guardianId",l.student_id as "studentId",l.state,l.reason,l.revision,l.relationship,s.display_name as "studentName",s.student_number as "studentNumber"
    from app.child_link l join app.student s on s.id=l.student_id join app.family_group_student c on c.student_id=l.student_id and c.family_id=${id}
    join app.family_group_guardian g on g.guardian_id=l.guardian_id and g.family_id=${id} order by l.created_at desc,l.id`);
    return familyGroupDetail.parse({...family,guardians,children,links,guardianCount:guardians.length,childCount:children.length});
  });
}

async function groupRecord(tx:Transaction,id:string,lock=false){
 const [row]=await tx<{id:string;revision:number}[]>`select id,revision from app.family_group where id=${id} ${lock?tx`for update`:tx``}`;
 if(!row)throw accessError();return row;
}
export async function editFamilyGroup(ctx:ActorContext,id:string,key:string|null,input:z.infer<typeof familyGroupEdit>){
 await commitCommand(ctx,"school.family.edit",key,hashCommand({id,...input}),{authorize:async tx=>{await office(ctx)(tx);await groupRecord(tx,id);},mutate:async tx=>{const row=await groupRecord(tx,id,true);requireRevision(row.revision,input.revision);
 await tx`update app.family_group set display_name=${input.displayName},situation=${input.situation},revision=revision+1 where id=${id}`;
 await appendAudit(tx,{action:"school.family_updated",aggregateId:id});return {id};}});
 return readFamilyGroup(ctx,id);
}
export async function attachFamilyMember(ctx:ActorContext,id:string,key:string|null,input:z.infer<typeof familyGroupAttach>){
 await commitCommand(ctx,"school.family.attach",key,hashCommand({id,...input}),{authorize:async tx=>{await office(ctx)(tx);await groupRecord(tx,id);},mutate:async tx=>{const row=await groupRecord(tx,id,true);requireRevision(row.revision,input.revision);
 if(input.kind==="guardian"){await guardian(tx,input.personId);await tx`insert into app.family_group_guardian(family_id,guardian_id) values (${id},${input.personId}) on conflict do nothing`;}
 else{await student(tx,input.personId);await tx`insert into app.family_group_student(family_id,student_id) values (${id},${input.personId}) on conflict do nothing`;}
 await tx`update app.family_group set revision=revision+1 where id=${id}`;
 await appendAudit(tx,{action:"school.family_member_attached",aggregateId:id,metadata:{kind:input.kind,personId:input.personId}});return {id};}});
 return readFamilyGroup(ctx,id);
}
export function createGroupChild(ctx:ActorContext,id:string,key:string|null,input:z.infer<typeof familyGroupChildInput>){
 return commitCommand(ctx,"school.family.group_child",key,hashCommand({id,...input}),{authorize:async tx=>{await office(ctx)(tx);await groupRecord(tx,id);},mutate:async tx=>{
 const row=await groupRecord(tx,id,true);requireRevision(row.revision,input.revision);
 const ids=input.guardianLinks.map(l=>l.guardianId);
 for(const guardianId of ids){const [member]=await tx`select guardian_id from app.family_group_guardian where family_id=${id} and guardian_id=${guardianId}`;if(!member)throw accessError();}
 const child=await addFamilyStudent(tx,ctx,input,ids,input.guardianLinks.map((l,guardianIndex)=>({guardianIndex,relationship:l.relationship,approved:l.approved})));
 await tx`insert into app.family_group_student(family_id,student_id) values (${id},${child.id})`;
 await tx`update app.family_group set revision=revision+1 where id=${id}`;
 await appendAudit(tx,{action:"school.family_member_attached",aggregateId:id,metadata:{kind:"student",personId:child.id}});return child;
 }});
}

export function readFamilyOverview(ctx:ActorContext){
 return withActor(ctx,async tx=>{await office(ctx)(tx);const [row]=await tx`select (select count(*)::int from app.student where state='active') as "activeStudents",(select count(*)::int from app.family_group) as families,(select count(*)::int from app.guardian_profile g where not exists(select 1 from app.family_group_guardian m where m.guardian_id=g.id)) as "ungroupedGuardians"`;return familyOverviewSchema.parse(row);});
}
export function createGroupGuardian(ctx:ActorContext,id:string,key:string|null,input:z.infer<typeof familyGroupGuardianInput>){
 return commitCommand(ctx,"school.family.group_guardian",key,hashCommand({id,...input}),{authorize:async tx=>{await office(ctx)(tx);await groupRecord(tx,id);},mutate:async tx=>{
 const family=await groupRecord(tx,id,true);requireRevision(family.revision,input.revision);
 if(input.contactEmail){const existing=await tx`select id from app.guardian_profile where contact_email=${input.contactEmail}`;if(existing.length)throw new ApiError("conflict");}
 const [g]=await tx<{id:string}[]>`insert into app.guardian_profile(display_name,contact_email,contact_phone,correspondence_locale,birth_date,emergency_address)
 values(${input.displayName},${input.contactEmail},${input.contactPhone},${input.correspondenceLocale},${input.birthDate??null}::date,${input.emergencyAddress??null}) returning id`;
 await tx`insert into app.family_group_guardian(family_id,guardian_id) values(${id},${g.id})`;
 await tx`update app.family_group set revision=revision+1 where id=${id}`;
 await appendAudit(tx,{action:"school.guardian_created",aggregateId:g.id});return guardian(tx,g.id);
 }});
}
