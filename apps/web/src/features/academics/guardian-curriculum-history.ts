import type {CurriculumLesson} from "@madrasty/contracts";
const phases={upcoming:0,delivered:1,published:2} as const;
type HistoryLesson=CurriculumLesson&{guardianHistoryState:keyof typeof phases;guardianHistoryDate:string};

function validHistoryRow(row:CurriculumLesson):row is HistoryLesson{
  const {guardianHistoryState:state,guardianHistoryDate:date}=row;
  if(!state||!date||!row.publicationId||!row.publishedAt||row.publishedRevision!==row.revision||row.canEdit||row.canPublish)return false;
  if(state==="delivered")return row.latestDeliveryDate===date;
  if(row.latestDeliveryDate!==null)return false;
  return state==="upcoming"?row.plannedDate===date:row.publishedAt.slice(0,10)===date;
}

const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
function order(a:HistoryLesson,b:HistoryLesson){
  return phases[a.guardianHistoryState]-phases[b.guardianHistoryState]||
    (a.guardianHistoryState==="upcoming"?compare(a.guardianHistoryDate,b.guardianHistoryDate):
      compare(b.guardianHistoryDate,a.guardianHistoryDate))||compare(a.id,b.id);
}

// Do not sort partial client pages into a misleading history. The server
// supplies the complete keyset order; mismatched/stale scope fails closed.
export function guardianHistoryRows(rows:CurriculumLesson[],offering:string):HistoryLesson[]|undefined{
  const current=new Map<string,HistoryLesson>();
  for(const row of rows){
    if(row.offeringId!==offering||!validHistoryRow(row))return undefined;
    const previous=current.get(row.id);
    if(previous&&(previous.publicationId!==row.publicationId||previous.publishedRevision!==row.publishedRevision||
      previous.guardianHistoryState!==row.guardianHistoryState||previous.guardianHistoryDate!==row.guardianHistoryDate))return undefined;
    if(!previous)current.set(row.id,row);
  }
  const exact=[...current.values()];
  if(exact.some((row,index)=>index>0&&order(exact[index-1],row)>0))return undefined;
  return exact;
}
