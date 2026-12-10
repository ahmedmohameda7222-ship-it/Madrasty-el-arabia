import "server-only";
import {
  chatMessage,messageReaction,threadReaderState,deliveryAckReceipt,type deliveryAckInput,
  type chatMessagesQuery,type postMessageInput,type reactionInput,type threadReaderInput,
} from "@madrasty/contracts";
import type { z } from "zod";
import { commitCommand,hashCommand } from "@/server/db/commands";
import { appendEvent } from "@/server/db/outbox";
import { withActor,type ActorContext,type Transaction } from "@/server/db/scoped";
import { ApiError } from "@/server/http";

const fields=(tx:Transaction)=>tx`m.id,thread_id as "threadId",sequence::text as sequence,source,author_name as "authorName",body,
  is_own as own,client_id as "clientMessageId",to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "createdAt",
  replyable,reply,attachments,reactions,counterpart_read as "counterpartRead",app.chat_counterpart_delivered(m.id) as "counterpartDelivered", b.broadcast_id as "broadcastId", b.title as "broadcastTitle",coalesce(b.historical,false) as "broadcastHistorical"`;
async function requireThread(tx:Transaction,id:string,reply=false){
  const [row]=await tx<{allowed:boolean;canReply:boolean}[]>`select app.thread_can_access(${id}) as allowed,
    ${reply} and app.thread_can_reply(${id}) as "canReply"`;
  if(!row.allowed)throw new ApiError("not_found");
  if(reply&&!row.canReply)throw new ApiError("conflict");
}
async function messageRecord(tx:Transaction,thread:string,id:string){
  const [row]=await tx`select ${fields(tx)} from app.chat_message_projection(${thread},${id},null) m left join lateral app.chat_broadcast_details(m.id) b on true`;
  if(!row)throw new ApiError("not_found");
  return chatMessage.parse(row);
}
export function listMessages(actor:ActorContext,thread:string,input:z.infer<typeof chatMessagesQuery>){
  return withActor(actor,async(tx)=>{
    await requireThread(tx,thread);
    const chronological=input.timeline===true&&input.after===undefined;
    const direction=input.after!==undefined?tx`asc`:tx`desc`;
    const anchor=chronological?input.before??input.at??null:null;
    // Keep sequence cursors for delivery; use the authorized timestamp and
    // sequence keyset for display. Legacy inboxes still expose old broadcasts.
    const rows=chatMessage.array().parse(await tx`
      with messages as materialized (select * from app.chat_message_projection(${thread},null,${input.q||null}::text)),
      cursor_message as (select created_at,sequence from messages where sequence=${anchor}::bigint)
      select ${fields(tx)} from messages m left join lateral app.chat_broadcast_details(m.id) b on true
      where (not ${chronological} or ${anchor}::bigint is null or exists(
        select 1 from cursor_message c where (m.created_at,m.sequence)<(c.created_at,c.sequence)
          or (${input.at!==undefined} and (m.created_at,m.sequence)=(c.created_at,c.sequence))))
        and (${chronological} or ${input.before??null}::bigint is null or m.sequence<${input.before??null}::bigint)
        and (${input.after??null}::bigint is null or m.sequence>${input.after??null}::bigint)
        and (${chronological} or not coalesce(b.historical,false)
          or (${input.before??null}::bigint is not null and m.sequence=(${input.before??null}::bigint-1)))
        and (not ${input.mediaOnly??false} or jsonb_array_length(m.attachments)>0)
      order by case when ${chronological} then m.created_at end desc,m.sequence ${direction} limit ${input.limit+1}`);
    const items=rows.slice(0,input.limit);
    return {items,nextCursor:rows.length>input.limit?items.at(-1)?.sequence:undefined};
  });
}

export async function sendMessage(actor:ActorContext,thread:string,key:string|null,input:z.infer<typeof postMessageInput>){
  const requestHash=hashCommand({thread,...input});
  const {data:receipt}=await commitCommand(actor,"comms.message.send",key,requestHash,{
    authorize:(tx)=>requireThread(tx,thread,true),
    mutate:async(tx)=>{
      const [row]=await tx<{id:string;sequence:string;inserted:boolean}[]>`
        select message_id as id,sequence::text as sequence,inserted
        from app.post_thread_message(${thread},${input.clientMessageId},${requestHash},${input.body??null}::text,
          ${tx.array(input.attachmentIds??[])}::uuid[],${input.replyToId??null}::uuid)`;
      if(row.inserted)await appendEvent(tx,{type:"chat.message_created",aggregateId:thread,actorId:actor.accountId,
        payload:{threadId:thread,messageId:row.id,sequence:row.sequence,source:"human"}});
      return {id:row.id,sequence:row.sequence};
    },
  });
  return withActor(actor,(tx)=>messageRecord(tx,thread,receipt.id));
}
export function updateThreadState(actor:ActorContext,thread:string,input:z.infer<typeof threadReaderInput>){
  return withActor(actor,async(tx)=>{
    await requireThread(tx,thread);
    const [row]=await tx`select read_through::text as "readThroughSeq",last_sequence::text as "lastSequence",archived
      from app.change_thread_reader(${thread},${input.readThroughSeq??null}::bigint,${input.archived??null}::boolean)`;
    const [prefs]=input.pinned!==undefined||input.muted!==undefined
      ? await tx`select * from app.change_thread_preferences(${thread},${input.pinned??null}::boolean,${input.muted??null}::boolean)`
      : await tx`select * from app.thread_preferences(${thread})`;
    return threadReaderState.parse({...row,...prefs});
  });
}
export function reactToMessage(actor:ActorContext,thread:string,id:string,input:z.infer<typeof reactionInput>){
  return withActor(actor,async(tx)=>{
    await requireThread(tx,thread);
    const [row]=await tx`select app.put_chat_reaction(${thread},${id},${input.emoji}::text) as reactions`;
    return messageReaction.array().parse(row.reactions);
  });
}


export function acknowledgeMessageDelivery(actor:ActorContext,thread:string,input:z.infer<typeof deliveryAckInput>){
 return withActor(actor,async tx=>{
  await requireThread(tx,thread);
  try{
   const [row]=await tx`select app.ack_thread_delivery(${thread},${tx.array(input.messageIds)}::uuid[]) as accepted`;
   return deliveryAckReceipt.parse(row);
  }catch(error){
   if(error&&typeof error==="object"&&"code" in error&&error.code==="22023")throw new ApiError("validation");
   throw error;
  }
 });
}
