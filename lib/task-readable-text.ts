export type TaskTextItem={marker:string;content:string;source:string};
export type TaskTextBlock=
 | {kind:'paragraph'|'heading'|'gap';source:string}
 | {kind:'list';ordered:boolean;items:TaskTextItem[];source:string};

/** Presentation only. Every source character is retained; no sentences or steps are invented. */
export function taskReadableText(value:string):TaskTextBlock[]{
 const lines=value.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g)??[];
 const blocks:TaskTextBlock[]=[];
 for(const source of lines){
  const line=source.replace(/(?:\r\n|\r|\n)$/,'');
  if(!line.trim()){
   const previous=blocks.at(-1);
   if(previous?.kind==='gap')previous.source+=source;
   else blocks.push({kind:'gap',source});
   continue;
  }
  // Only an explicit marker at the beginning of a line is a step. Decimal values,
  // times, URLs and numbers within ordinary prose must remain ordinary text.
  const item=line.match(/^[ \t]*([-*\u2022]|\d{1,2}[.)])([ \t]+)(\S.*)$/);
  if(item){
   const ordered=/^\d/.test(item[1]);
   const previous=blocks.at(-1);
   const entry={marker:item[1],content:item[3],source};
   if(previous?.kind==='list'&&previous.ordered===ordered){previous.items.push(entry);previous.source+=source;}
   else blocks.push({kind:'list',ordered,items:[entry],source});
   continue;
  }
  const previous=blocks.at(-1);
  // An indented continuation belongs to the preceding explicit item, preserving
  // its line break. Unindented prose is never reclassified as a list item.
  if(previous?.kind==='list'&&/^(?: {2,}|\t)/.test(line)){
   const last=previous.items.at(-1)!;
   const lastLineBreak=last.source.match(/(?:\r\n|\r|\n)$/)?.[0]??'';
   last.content+=lastLineBreak+line;
   last.source+=source;previous.source+=source;
   continue;
  }
  const trimmed=line.trim();
  // A short, standalone label ending in ':' is an explicit heading. Do not
  // interpret HTML, Markdown, URL-like text or punctuation inside a paragraph.
  const heading=trimmed.length<=80&&trimmed.endsWith(':')&&!trimmed.includes('://')&&!/[<>]/.test(trimmed);
  if(heading)blocks.push({kind:'heading',source});
  else if(previous?.kind==='paragraph')previous.source+=source;
  else blocks.push({kind:'paragraph',source});
 }
 return blocks;
}
