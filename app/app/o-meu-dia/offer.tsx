import {MealPicker} from "./meal-picker";
import {activeSlots,labels,type Preferences} from "@/lib/nutrition/planner";
import {useState} from "react";
import {RecordSubmissionModal} from "@/components/record-submission-modal";
import Image from "next/image";
import Link from "next/link";
import {ArrowRight, BookOpen, CalendarDays, Dumbbell, Refrigerator, ShoppingBasket} from "lucide-react";
import {NUTRITION_PRICE_CENTS} from "@/lib/nutrition/price";


const price=(amount:number)=>(amount/100).toLocaleString("pt-PT",{style:"currency",currency:"EUR"});
const benefits=[
  {icon:Dumbbell,heading:"Treinos em casa e no ginásio",short:"",detail:"Escolhe o tempo disponível e segue as séries, repetições e demonstrações animadas."},
  {icon:CalendarDays,heading:"Uma semana ao teu gosto",short:"Refeições ao teu gosto, com calorias e nutrientes por dose.",detail:"Escolhe até seis refeições por dia, indica o que preferes evitar e troca qualquer prato. As porções são as da receita e não se ajustam automaticamente à tua referência calórica."},
  {icon:BookOpen,heading:"Receitas dos dois livros do João",short:"Receitas dos dois livros do João, com vídeos e ideias para o que tens em casa.",detail:"Guarda as tuas favoritas, vê os vídeos disponíveis e pesquisa por ingrediente ou tempo de preparação."},
  {icon:ShoppingBasket,heading:"Compras por dia ou por semana",short:"A lista de compras da semana acompanha cada troca.",detail:"Consulta as quantidades por secção e assinala o que já tens."},
  {icon:Refrigerator,heading:"Aproveita o que tens",short:"",detail:"Escolhe ingredientes para encontrar receitas e aproveita a segunda dose no dia seguinte."},
];
const questions=[
  ["O que queres melhorar primeiro?",["Ganhar força","Perder gordura","Manter a forma","Organizar a minha rotina"]],
  ["Que refeições fazes por dia?",[]],
  ["O que valorizas mais nas receitas?",["Preparação rápida","Variedade","Cozinhar para vários dias"]],
  ["Onde vais treinar nos dias sem PT?",["Em casa","No ginásio","Em casa e no ginásio"]],
  ["Quanto tempo tens por treino?",[20,30,45,60].map(n=>"Até "+n+" min")],
  ["Quantos treinos extra queres fazer?",["1 por semana","2 por semana","3 por semana"]]
] as const;

export function Checkout({draftKey,trial,pending}:{draftKey?:string;trial:boolean;pending:boolean}){
  const [food,diet]=useState<Preferences>({count:4,omit:[]});
  const [step,setStep]=useState(-1);
  const [answers,setAnswers]=useState<string[]>([]);
  const [editing,setEditing]=useState(false);
  const style=trial?"nl-primary":"nl-secondary";
  const review=step===questions.length;
  const close=()=>setStep(-1);
  if(pending)return <div className="nl-checkout">
    <Link href="/app/o-meu-dia/compra" prefetch={false} className={style}>Consultar pagamento pendente <ArrowRight size={16}/></Link>
    <p>Ativação após confirmação do pagamento</p>
  </div>;
  return <div className="nl-checkout">
    <button className={style} onClick={()=>{setEditing(false);setStep(Math.min(answers.length,questions.length))}}>Quero o meu plano personalizado</button>
    <p>Alimentação e treinos · Responde a 6 perguntas para veres o preço.</p>
    {step>=0&&<RecordSubmissionModal compact heading="LEAP+" closeLabel="Fechar" onClose={close}>
      <div className="nl nl-sheet lq">
        {review?<><h3>O teu plano personalizado</h3>
          <p>Depois da ativação, completa o teu perfil para gerar o plano.</p>
          {answers.map((value,i)=><button key={i} className="lq-row" onClick={()=>{setEditing(true);setStep(i)}}><span><small>{questions[i][0]}</small>{value}</span><ArrowRight size={14}/></button>)}
          <Link onClick={()=>{
            if(!draftKey)return;
            try{localStorage.setItem(draftKey,JSON.stringify({time:Date.now(),priority:answers[0],style:answers[2],place:["home","gym","both"][questions[3][1].indexOf(answers[3] as typeof questions[3][1][number])],count:food.count,meals:food.meals,times:food.times,minutes:Number(answers[4].split(" ")[1]),sessions:parseInt(answers[5]),page:"omit"}))}catch{}
          }} className="nl-primary mt-3" href="/app/o-meu-dia/compra" prefetch={false}>Aderir ao LEAP+ · {price(NUTRITION_PRICE_CENTS)}</Link>
        </>:<><p className="nl-gold">{step<3?"Alimentação":"Treinos"} · {step+1} de {questions.length}</p>
          <h3 aria-live="polite">{questions[step][0]}</h3>
          {step===1?<><MealPicker prefs={food} change={diet}/><button className="nl-primary mt-3" disabled={!food.count} onClick={()=>{
            const next=answers.slice();next[1]=activeSlots(food).map(k=>labels[k]).join(" · ");setAnswers(next);setStep(editing?questions.length:2);
          }}>Continuar →</button></>:questions[step][1].map(value=><button key={value} className="lq-row" aria-pressed={answers[step]===value} onClick={()=>{
            const next=answers.slice();next[step]=value;setAnswers(next);
            setStep(editing?questions.length:step+1);
          }}><span>{value}</span><ArrowRight size={15}/></button>)}
          <button className="nl-tool mt-2" onClick={()=>setStep(editing?questions.length:step-1)}>Voltar</button>
        </>}
      </div>
    </RecordSubmissionModal>}
  </div>
}
export function Offer({draftKey,more,enter,pending}:{draftKey?:string;more:()=>void;enter:()=>void;pending:boolean}){
  return <section className="lp-offer" aria-label="Conhece o LEAP+">
    <div className="lp-cover">
      <Image src="/images/nutricao/v2-p25.jpg" alt="" width={340} height={220} priority unoptimized/>
      <Image src="/images/studio/treino-cordas.webp" alt="" width={340} height={220} priority unoptimized/>
      <strong>LEAP+</strong><h3>O que comer hoje?<br/>E que treino fazer?</h3>
    </div>
    <ul className="lp-benefits">{([
      [Refrigerator,"A tua semana de refeições já está planeada","Receitas para os teus objetivos, com doses e calorias. Troca as que quiseres."],
      [ShoppingBasket,"Leva a lista de compras pronta","Trocas uma receita e a lista atualiza-se."],
      [Dumbbell,"Vais de férias ou tens um dia sem PT?","Treina em casa ou no ginásio com os meus vídeos."]
    ] as const).map(([Icon,title,detail])=><li key={title}><Icon className="nl-gold shrink-0" size={20}/><div><strong>{title}</strong><small>{detail}</small></div></li>)}</ul>
    <button className="nl-primary" onClick={enter}>Experimentar um dia grátis <ArrowRight size={17}/></button>
    <Checkout draftKey={draftKey} pending={pending} trial={false}/>
    <button className="nl-tool mx-auto" onClick={more}>O que inclui?</button>
  </section>;
}
export function Included({enter}:{enter:()=>void}){
  return <>{benefits.map(({icon:Icon,heading,detail})=><div className="nl-line" key={heading}><Icon size={18} className="nl-gold"/><span><strong>{heading}</strong><small>{detail}</small></span></div>)}
    <button className="nl-primary mt-3" onClick={enter}>Experimentar um dia grátis</button></>;
}
