import Link from "next/link";
import {Medal} from "lucide-react";

export function RecordHolderBadge({href,name}:{href:string;name:string}){
 return <Link href={href} prefetch={false} aria-label={`Ver recordes atuais de ${name}`} className="relative z-10 inline-flex h-6 w-5 shrink-0 items-center justify-center rounded text-gold-700 hover:text-gold-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold-500 dark:text-gold-300 before:absolute before:-inset-x-3 before:-inset-y-2"><Medal size={12} aria-hidden="true"/></Link>;
}
