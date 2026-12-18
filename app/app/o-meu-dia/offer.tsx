import Image from "next/image";
import Link from "next/link";
import {ArrowRight, BookOpen, CalendarDays, LockKeyholeOpen, Refrigerator, ShoppingBasket} from "lucide-react";
import {NUTRITION_PRICE_CENTS} from "@/lib/nutrition/price";
import type {Recipe} from "@/lib/nutrition/catalog-types";

const price=(amount:number)=>(amount/100).toLocaleString("pt-PT",{style:"currency",currency:"EUR"});
const benefits=[
  {icon:CalendarDays,heading:"Uma semana ao teu gosto",short:"Refeições ao teu gosto, com calorias e nutrientes por dose.",detail:"Escolhe três ou quatro refeições por dia, indica o que preferes evitar e troca qualquer prato."},
  {icon:BookOpen,heading:"Receitas dos dois livros do João",short:"Receitas dos dois livros do João, com vídeos e ideias para o que tens em casa.",detail:"Guarda as tuas favoritas, vê os vídeos disponíveis e pesquisa por ingrediente ou tempo de preparação."},
  {icon:ShoppingBasket,heading:"Compras por dia ou por semana",short:"A lista de compras da semana acompanha cada troca.",detail:"Consulta as quantidades por secção e assinala o que já tens."},
  {icon:Refrigerator,heading:"Aproveita o que tens",short:"",detail:"Escolhe ingredientes para encontrar receitas e aproveita a segunda dose no dia seguinte."},
];
export function Checkout({trial,pending}:{trial:boolean;pending:boolean}){
  return <div className="nl-checkout">
    <div className="nl-price"><strong>{price(NUTRITION_PRICE_CENTS)}</strong> por 12 meses <span>≈ {price(NUTRITION_PRICE_CENTS/12)}/mês</span></div>
    <Link href="/app/o-meu-dia/compra" prefetch={false} className={trial?"nl-primary":"nl-secondary"}>
      {pending?<>Consultar pagamento pendente <ArrowRight size={16}/></>:trial?<>Quero planear a semana inteira <ArrowRight size={17}/></>:<><LockKeyholeOpen size={16}/>Desbloquear Nutrição Livre</>}
    </Link>
    <p>{pending?"Ativação após confirmação do pagamento":"Um só pagamento · Sem renovação automática"}</p>
  </div>;
}
export function Offer({recipes,enter,pending}:{recipes:Recipe[];enter:()=>void;pending:boolean}){
  return <section className="nl-offer" aria-label="Plano semanal">
    <div className="nl-hero">
      <Image src={recipes[0].photo} alt="" width={560} height={390} priority unoptimized/>
      <span>Plano semanal</span><h3>As tuas refeições,<br/> todos os dias.</h3>
    </div>
    <ul>{benefits.filter(x=>x.short).map(({icon:Icon,short})=><li key={short}><span><Icon size={15}/></span>{short}</li>)}</ul>
    <button className="nl-trial" onClick={enter}>
      <span className="nl-stack">{recipes.slice(1,4).map(r=><Image key={r.id} src={r.photo} alt="" width={30} height={30} unoptimized/>)}</span>
      <span><strong>Experimenta um dia grátis</strong><small>4 refeições de exemplo · Sem cartão</small></span><ArrowRight size={18}/>
    </button>
    <Checkout pending={pending} trial={false}/>
  </section>;
}
export function Included({enter}:{enter:()=>void}){
  return <>{benefits.map(({icon:Icon,heading,detail})=><div className="nl-line" key={heading}><Icon size={18} className="nl-gold"/><span><strong>{heading}</strong><small>{detail}</small></span></div>)}
    <button className="nl-primary mt-3" onClick={enter}>Experimenta um dia grátis</button></>;
}
