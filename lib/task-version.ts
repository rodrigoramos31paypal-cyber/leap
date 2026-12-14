/** PostgreSQL versions retain microseconds; Date.parse alone loses their order. */
export function compareTaskVersions(a:string,b:string){
 const first=Date.parse(a),second=Date.parse(b);
 if(!Number.isFinite(first)||!Number.isFinite(second))return a===b?0:a.localeCompare(b);
 if(first!==second)return first<second?-1:1;
 const fraction=(value:string)=>(value.match(/\.(\d+)/)?.[1]??'').padEnd(6,'0').slice(3,6);
 return fraction(a).localeCompare(fraction(b));
}
