import Image from "next/image";
import Link from "next/link";
import {ArrowRight, BookOpen, CalendarDays, Dumbbell, Refrigerator, ShoppingBasket} from "lucide-react";
import {NUTRITION_PRICE_CENTS} from "@/lib/nutrition/price";


const price=(amount:number)=>(amount/100).toLocaleString("pt-PT",{style:"currency",currency:"EUR"});
const benefits=[
  {icon:Dumbbell,heading:"Treinos em casa e no ginásio",short:"",detail:"Escolhe o tempo disponível e segue as séries, repetições e demonstrações animadas."},
  {icon:CalendarDays,heading:"Uma semana ao teu gosto",short:"Refeições ao teu gosto, com calorias e nutrientes por dose.",detail:"Escolhe três ou quatro refeições por dia, indica o que preferes evitar e troca qualquer prato. As porções são as da receita e não se ajustam automaticamente à tua referência calórica."},
  {icon:BookOpen,heading:"Receitas dos dois livros do João",short:"Receitas dos dois livros do João, com vídeos e ideias para o que tens em casa.",detail:"Guarda as tuas favoritas, vê os vídeos disponíveis e pesquisa por ingrediente ou tempo de preparação."},
  {icon:ShoppingBasket,heading:"Compras por dia ou por semana",short:"A lista de compras da semana acompanha cada troca.",detail:"Consulta as quantidades por secção e assinala o que já tens."},
  {icon:Refrigerator,heading:"Aproveita o que tens",short:"",detail:"Escolhe ingredientes para encontrar receitas e aproveita a segunda dose no dia seguinte."},
];
export function Checkout({trial,pending}:{trial:boolean;pending:boolean}){
  return <div className="nl-checkout">
    <Link href="/app/o-meu-dia/compra" prefetch={false} className={trial?"nl-primary":"nl-secondary"}>
      {pending?<>Consultar pagamento pendente <ArrowRight size={16}/></>:<>Aderir ao LEAP+ · {price(NUTRITION_PRICE_CENTS)} / ano</>}
    </Link>
    <p>{pending?"Ativação após confirmação do pagamento":"Pagamento único · Sem renovação automática"}</p>
  </div>;
}
export function Offer({more,enter,pending}:{more:()=>void;enter:()=>void;pending:boolean}){
  return <section className="lp-offer" aria-label="Conhece o LEAP+">
    <div className="lp-cover">
      <Image src="/images/nutricao/v2-p25.jpg" alt="" width={340} height={220} priority unoptimized/>
      <Image src="/images/nutricao/treino.webp" alt="" width={340} height={220} priority unoptimized/>
      <strong>LEAP+</strong><h3>Continua a evoluir<br/>entre sessões com o teu PT</h3>
    </div>
    <ul>{["Refeições já planeadas para toda a semana","Troca receitas e a lista de compras atualiza-se logo","Planos de treino para os dias sem sessão com o teu PT","Vê cada exercício em movimento e segue ao teu ritmo"].map(t=><li key={t}><span className="nl-gold">✓　</span>{t}</li>)}</ul>
    <button className="nl-primary" onClick={enter}>Experimenta um dia grátis</button>
    <small className="mt-1 text-center">4 refeições e 1 treino · Sem cartão</small>
    <Checkout pending={pending} trial={false}/>
    <button className="nl-tool mx-auto" onClick={more}>O que inclui?</button>
  </section>;
}
export function Included({enter}:{enter:()=>void}){
  return <>{benefits.map(({icon:Icon,heading,detail})=><div className="nl-line" key={heading}><Icon size={18} className="nl-gold"/><span><strong>{heading}</strong><small>{detail}</small></span></div>)}
    <button className="nl-primary mt-3" onClick={enter}>Experimenta um dia grátis</button></>;
}
