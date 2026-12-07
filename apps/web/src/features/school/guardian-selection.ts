export function authorizedChild<T extends {id:string}>(items:readonly T[]|undefined,requested?:string,remembered?:string):T|undefined {
  if(!items)return undefined;
  return items.find(item=>item.id===requested)??items.find(item=>item.id===remembered)??items[0];
}
