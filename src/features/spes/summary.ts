export function summarizeSpes(rows:readonly {directory:string;status:string|null;count:number}[],status="all") {
 const counts=new Map<string,number>();
 for(const row of rows){const recorded=row.status??"Not recorded";if(status!=="all"&&status!==recorded)continue;const key=`${row.directory} · ${recorded}`;counts.set(key,(counts.get(key)??0)+row.count);}
 return {total:[...counts.values()].reduce((a,b)=>a+b,0),counts:[...counts].map(([status,count])=>({status,count}))};
}
