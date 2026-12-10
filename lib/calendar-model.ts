// Presentation only: source records remain intact. Never group personal commitments or different trainers.
export function groupGenericBlocks<T extends {id:string;trainer_id:string;starts_at:string;ends_at:string;private_detail?:any}>(blocks:T[]):Array<T&{members?:T[]}>{const personal=blocks.filter(b=>b.private_detail?.kind==='personal');const generic=blocks.filter(b=>!personal.includes(b)).sort((a,b)=>a.trainer_id.localeCompare(b.trainer_id)||(Date.parse(a.starts_at)-Date.parse(b.starts_at)));const result:Array<T&{members?:T[]}>=[];for(const b of generic){const prev=result[result.length-1];if(prev&&prev.trainer_id===b.trainer_id&&Date.parse(b.starts_at)<Date.parse(prev.ends_at)){prev.members=[...(prev.members??[{...prev}]),b];prev.ends_at=Date.parse(prev.ends_at)>Date.parse(b.ends_at)?prev.ends_at:b.ends_at;}else result.push({...b});}return [...result,...personal];}
export function recurringSkipped(skips:Array<{trainer_id?:string;skip_date?:string;recurring_id?:string|null}>,rule:{id:string;trainer_id?:string},date:string){return skips.some(s=>(!s.trainer_id||s.trainer_id===rule.trainer_id)&&(!s.skip_date||s.skip_date===date)&&(!s.recurring_id||s.recurring_id===rule.id));}

// Pure presentation helpers; no mutation or persistence.
export function unavailableWindows(windows:Array<[number,number]>):Array<[number,number]> {
 const result:Array<[number,number]>=[];let end=0;
 for(const [a,b] of [...windows].sort((a,b)=>a[0]-b[0])){if(a>end)result.push([end,a]);end=Math.max(end,b);}
 if(end<1440)result.push([end,1440]);return result;
}
