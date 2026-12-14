export function normalizeGiftPhone(value:string){const digits=value.replace(/\D/g,"");return digits.length===12&&digits.startsWith("351")?digits.slice(3):digits.length===14&&digits.startsWith("00351")?digits.slice(5):digits;}
export function giftPriceCents(original:number){return Math.floor((original*90+50)/100);}
export const selfGiftMessage="Indica o e-mail de quem vai receber a oferta. Tem de ser diferente do teu.";
export function giftRecipientIsBuyer(recipientEmail:string,buyerEmail:string){return !!buyerEmail.trim()&&recipientEmail.trim().toLowerCase()===buyerEmail.trim().toLowerCase();}
export function giftRecipientInput(form:FormData){
 const name=String(form.get("recipient_name")??"").trim();const email=String(form.get("recipient_email")??"").trim().toLowerCase();const phone=normalizeGiftPhone(String(form.get("recipient_phone")??""));const message=String(form.get("message")??"").trim();
 if(name.length<2||name.length>100||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!/^\d{9,15}$/.test(phone)||message.length>500)return null;
 return {name,email,phone,message};
}
