// Advisory only: this date's visible enrollment count, not a reservation or
// permission to transfer. The server validates the entire interval on write.
export type TransferSeatScope={classId:string;yearId:string;date:string};
export type TransferSeatPage={schoolClass:{id:string;yearId:string;capacity:number|null;revision:number};date:string;
  rows:{enrollment:{studentId:string;classId:string;yearId:string;effectiveFrom:string;effectiveUntil:string;voided:boolean}}[]};
export type TransferSeats={capacity:number|null;occupied:number;available:number|null};
export const transferSeatPageLimit=100;
const maxPages=10; // finite class capacity is capped at 1000
const canonical=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);
function invalid():never{throw new Error("Unconfirmed destination roster");}

export async function countTransferSeats(scope:TransferSeatScope,read:(cursor?:string)=>Promise<{data:TransferSeatPage;nextCursor?:string}>,signal:AbortSignal):Promise<TransferSeats>{
 let cursor:string|undefined,revision:number|undefined,capacity:number|null= null,occupied=0,previous="";
 for(let index=0;index<maxPages;index++){
  if(signal.aborted)invalid();
  const {data:page,nextCursor}=await read(cursor);if(signal.aborted)invalid();
  const klass=page.schoolClass;
  if(klass.id!==scope.classId||klass.yearId!==scope.yearId||page.date!==scope.date||page.rows.length>transferSeatPageLimit||
      !Number.isInteger(klass.revision)||klass.revision<1||(klass.capacity!==null&&(!Number.isInteger(klass.capacity)||klass.capacity<1||klass.capacity>1000)))invalid();
  if(index===0){revision=klass.revision;capacity=klass.capacity;}
  else if(klass.revision!==revision||klass.capacity!==capacity)invalid();
  for(const {enrollment:e} of page.rows){
   const id=e.studentId.toLowerCase();
   if(!canonical(id)||id<=previous||e.classId!==scope.classId||e.yearId!==scope.yearId||e.voided||e.effectiveFrom>scope.date||e.effectiveUntil<=scope.date)invalid();
   previous=id;occupied++;
  }
  if(!nextCursor){
   if(capacity!==null&&occupied>capacity)invalid();
   return {capacity,occupied,available:capacity===null?null:capacity-occupied};
  }
  if(page.rows.length!==transferSeatPageLimit||nextCursor.toLowerCase()!==previous||!canonical(nextCursor.toLowerCase())||nextCursor===cursor)invalid();
  cursor=nextCursor;
 }
 // No partial result, even if the server provided a cursor beyond the bound.
 return invalid();
}
