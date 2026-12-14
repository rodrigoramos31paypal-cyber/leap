import {taskReadableText} from '@/lib/task-readable-text';

/** Plain React text only: saved content never becomes HTML, Markdown or an automatic action. */
export function TaskReadableText({value,empty='',className=''}:{value:string;empty?:string;className?:string}){
 const content=value||empty;
 const blocks=taskReadableText(content).filter(block=>block.kind!=='gap');
 return <div data-task-readable-text className={'space-y-3 break-words text-sm leading-6 [overflow-wrap:anywhere] '+(!value?'text-ink-500 ':'')+className}>
  {blocks.map((block,index)=>{
   if(block.kind==='list'){
    const List=block.ordered?'ol':'ul';
    return <List role="list" key={index} className="space-y-2.5" data-task-text-list={block.ordered?'ordered':'unordered'}>{block.items.map((item,itemIndex)=><li key={itemIndex} className="flex items-start gap-2"><span aria-hidden="true" className="shrink-0 tabular-nums">{item.marker}</span><span className="min-w-0 whitespace-pre-wrap">{item.content}</span></li>)}</List>;
   }
   if(block.kind==='heading')return <h3 key={index} className="whitespace-pre-wrap font-semibold">{block.source}</h3>;
   return <p key={index} className="whitespace-pre-wrap">{block.source}</p>;
  })}
 </div>;
}
