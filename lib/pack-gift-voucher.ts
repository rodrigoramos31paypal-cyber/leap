import "server-only";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {PDFDocument,StandardFonts,rgb,degrees,PDFName,PDFString,type PDFFont,type PDFPage} from "pdf-lib";

export type GiftVoucherInput={
 giftId:string;
 recipientName:string;
 buyerName?:string|null;
 message?:string|null;
 sessions:number;
 sessionType:"individual"|"dupla"|"tripla";
 packName:string;
 issuedAt:string;
 preview?:boolean;
};

export const GIFT_VOUCHER_REGISTRATION_URL="https://leapfitnesstudio.com/registar";
export const GIFT_VOUCHER_ADDRESS="Av. Amália Rodrigues, 2620-520 Jardim da Amoreira, Ramada";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const W=595.276,H=419.528;
const ink=rgb(0.065,0.07,0.065),cream=rgb(0.969,0.957,0.922),gold=rgb(0.69,0.56,0.29),muted=rgb(0.39,0.39,0.35);

// This identifies the gift for the team. It is never a claim token or a bearer credential.
export function giftVoucherReference(giftId:string){
 if(!UUID.test(giftId))throw new Error("Identificador de oferta inválido.");
 return `LEAP-${giftId.slice(0,8).toUpperCase()}-${giftId.slice(-12).toUpperCase()}`;
}

function safeText(value:string|null|undefined,max:number,font:PDFFont){
 const raw=String(value??"").normalize("NFKC")
  .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g," ")
  .replace(/[\u2010-\u2015\u2212]/g,"-")
  .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"")
  .replace(/(?:https?:\/\/|www\.)\S+/gi,"")
  .replace(/(?:\+|00)?\d[\d\s().-]{7,}\d/g,"")
  .replace(/(?:€|EUR)\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*(?:€|EUR)/gi,"");
 const supported=new Set(font.getCharacterSet());
 const printable=Array.from(raw).map(char=>{
  if(supported.has(char.codePointAt(0)!))return char;
  return Array.from(char.normalize("NFKD")).filter(part=>supported.has(part.codePointAt(0)!)).join("");
 }).join("").replace(/\s+/g," ").trim();
 return Array.from(printable).slice(0,max).join("");
}

function wrap(text:string,font:PDFFont,size:number,width:number){
 const lines:string[]=[];let current="";
 for(const word of text.split(/\s+/).filter(Boolean)){
  if(font.widthOfTextAtSize(current?`${current} ${word}`:word,size)<=width){current=current?`${current} ${word}`:word;continue;}
  if(current){lines.push(current);current="";}
  for(const char of Array.from(word)){
   if(current&&font.widthOfTextAtSize(current+char,size)>width){lines.push(current);current="";}
   current+=char;
  }
 }
 if(current)lines.push(current);return lines;
}

function fit(text:string,font:PDFFont,size:number,min:number,width:number,maxLines:number){
 let lines=wrap(text,font,size,width);
 while(lines.length>maxLines&&size>min){size=Math.max(min,size-0.5);lines=wrap(text,font,size,width);}
 if(lines.length>maxLines){
  lines=lines.slice(0,maxLines);let last=lines[maxLines-1];
  while(last&&font.widthOfTextAtSize(last+"...",size)>width)last=last.slice(0,-1);
  lines[maxLines-1]=last+"...";
 }
 return {lines,size};
}

function drawLines(page:PDFPage,text:string,font:PDFFont,x:number,top:number,width:number,size:number,min:number,maxLines:number,color=ink,lineHeight=size*1.24){
 const fitted=fit(text,font,size,min,width,maxLines);
 fitted.lines.forEach((line,index)=>page.drawText(line,{x,y:top-index*lineHeight,font,size:fitted.size,color}));
}

/** Deterministic A5 landscape voucher. Call only after the application's paid-gift check. */
export async function generateGiftVoucher(input:GiftVoucherInput):Promise<Uint8Array>{
 const reference=giftVoucherReference(input.giftId);
 if(!Number.isInteger(input.sessions)||input.sessions<1||input.sessions>999)throw new Error("Número de sessões inválido.");
 if(!["individual","dupla","tripla"].includes(input.sessionType))throw new Error("Modalidade inválida.");
 const issuedAt=new Date(input.issuedAt);
 if(!/^\d{4}-\d{2}-\d{2}T/.test(input.issuedAt)||Number.isNaN(issuedAt.getTime()))throw new Error("Data de emissão inválida.");
 const pdf=await PDFDocument.create({updateMetadata:false});
 pdf.setTitle(input.preview?"Pré-visualização do vale LEAP":"Vale de oferta LEAP");
 pdf.setAuthor("LEAP Fitness Studio");pdf.setCreator("LEAP Fitness Studio");pdf.setProducer("LEAP Fitness Studio");
 pdf.setCreationDate(issuedAt);pdf.setModificationDate(issuedAt);pdf.setLanguage("pt-PT");
 const [regular,bold,italic]=await Promise.all([pdf.embedFont(StandardFonts.Helvetica),pdf.embedFont(StandardFonts.HelveticaBold),pdf.embedFont(StandardFonts.HelveticaOblique)]);
 const recipient=safeText(input.recipientName,100,bold);
 if(!recipient)throw new Error("Indica o nome de quem recebe a oferta.");
 const buyer=safeText(input.buyerName,100,italic),message=safeText(input.message,350,regular);
 const [logoBytes,letteringBytes]=await Promise.all([readFile(path.join(process.cwd(),"public/images/email-logo.png")),readFile(path.join(process.cwd(),"public/images/studio/lettering.png"))]);
 const [logo,lettering]=await Promise.all([pdf.embedPng(logoBytes),pdf.embedPng(letteringBytes)]);
 const page=pdf.addPage([W,H]);
 page.drawRectangle({x:0,y:0,width:W,height:H,color:cream});
 page.drawRectangle({x:0,y:0,width:178,height:H,color:ink});
 page.drawRectangle({x:30,y:385,width:42,height:2,color:gold});
 page.drawImage(logo,{x:48,y:296,width:82,height:82*logo.height/logo.width});
 page.drawImage(lettering,{x:28,y:277,width:122,height:122*lettering.height/lettering.width});
 page.drawText("Oferece",{x:29,y:222,font:bold,size:28,color:cream});
 page.drawText("saúde.",{x:29,y:189,font:bold,size:28,color:cream});
 page.drawText("Treinar muda dias.",{x:30,y:145,font:regular,size:10.1,color:cream});
 page.drawText("Partilhar muda tudo.",{x:30,y:129,font:regular,size:10.1,color:cream});
 page.drawLine({start:{x:30,y:102},end:{x:66,y:102},thickness:0.8,color:gold});
 page.drawText("VALE OFERTA",{x:30,y:69,font:bold,size:8.5,color:gold});
 page.drawText("LEAP FITNESS STUDIO",{x:30,y:53,font:regular,size:6.8,color:cream});

 const x=210,width=353;
 page.drawText("UM PRESENTE PARA",{x,y:375,font:bold,size:8,color:gold});
 drawLines(page,recipient,bold,x,349,width,21,17,3,ink,24);
 const kind=input.sessionType==="individual"?(input.sessions===1?"individual":"individuais"):input.sessionType==="dupla"?"em dupla":"em trio";
 page.drawText(`${input.sessions} ${input.sessions===1?"sessão":"sessões"} ${kind}`,{x,y:252,font:bold,size:19,color:ink});
 if(message)drawLines(page,`“${message}”`,regular,x,198,width,11,9.5,5,ink,13.4);
 if(buyer)drawLines(page,`Com carinho, ${buyer}`,italic,x,125,width,10,9,2,muted,11);
 page.drawLine({start:{x,y:105},end:{x:W-32,y:105},thickness:0.65,color:gold,opacity:0.55});
 page.drawText("Av. Amália Rodrigues, 2620-520",{x,y:87,font:regular,size:8.1,color:muted});
 page.drawText("Jardim da Amoreira, Ramada",{x,y:75,font:regular,size:8.1,color:muted});
 const registrationText="Começa em leapfitnesstudio.com/registar";
 page.drawText(registrationText,{x,y:57,font:bold,size:8.2,color:ink});
 const annotation=pdf.context.obj({Type:"Annot",Subtype:"Link",Rect:[x,54,x+bold.widthOfTextAtSize(registrationText,8.2),66],Border:[0,0,0],A:{Type:"Action",S:"URI",URI:PDFString.of(GIFT_VOUCHER_REGISTRATION_URL)}});
 page.node.set(PDFName.of("Annots"),pdf.context.obj([pdf.context.register(annotation)]));
 page.drawText(reference,{x,y:34,font:regular,size:7.1,color:muted});
 page.drawText(`Emitido em ${issuedAt.toLocaleDateString("pt-PT",{timeZone:"Europe/Lisbon"})}`,{x,y:23,font:regular,size:6.8,color:muted});
 if(input.preview){
  page.drawText("PRÉ-VISUALIZAÇÃO · SEM VALIDADE",{x:213,y:159,font:bold,size:17,rotate:degrees(19),color:gold,opacity:0.24});
  page.drawText("PRÉ-VISUALIZAÇÃO · SEM VALIDADE",{x,y:10,font:bold,size:6.5,color:gold});
 }
 return pdf.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
}
