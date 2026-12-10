type Page<T>={data:T[];meta?:{nextCursor?:string}};

export async function collectChildPages<T extends {id:string}>(path:`/${string}`,read:(path:`/${string}`)=>Promise<Page<T>>):Promise<T[]>{
  const children=new Map<string,T>();
  const cursors=new Set<string>();
  let next=path;
  while(true){
    const page=await read(next);
    for(const child of page.data)children.set(child.id,child);
    const cursor=page.meta?.nextCursor;
    if(!cursor)return [...children.values()];
    if(cursors.has(cursor))throw Error("Repeated child list cursor");
    cursors.add(cursor);
    next=`${path}&cursor=${encodeURIComponent(cursor)}`;
  }
}
