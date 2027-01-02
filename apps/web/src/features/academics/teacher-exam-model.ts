/** Exact server-authorized occurrence key; recurring slot IDs alone are not unique by date. */
export const examOccurrenceKey=(value:{slotId:string;date:string})=>`${value.slotId}/${value.date}`;
export const exactExamOccurrence=<T extends {slotId:string;date:string}>(values:readonly T[],key:string)=>key?values.find(item=>examOccurrenceKey(item)===key):undefined;
export function examOptionsValid(options:{dates:readonly string[];occurrences:readonly {slotId:string;date:string}[]}){
 return new Set(options.dates).size===options.dates.length&&new Set(options.occurrences.map(examOccurrenceKey)).size===options.occurrences.length&&options.occurrences.every(value=>options.dates.includes(value.date));
}
