import type { ReactNode } from "react";
import Image from "next/image";
import { SchoolLink } from "./SchoolLink";
import type { Persona } from "@madrasty/contracts";

export function RoleHero({ persona, title, detail, action, highlights, highlightLinks, emphasizeDetail, primaryMetric, scopeControl, titleContent, compactHome=false }: {
  persona: Persona;
  title: string;
  detail: string;
  highlights?: readonly string[];
  highlightLinks?: readonly string[];
  emphasizeDetail?: boolean;
  primaryMetric?: boolean;
  scopeControl?: ReactNode;
  titleContent?: ReactNode;
} & ({compactHome:true;action?:never}|{compactHome?:false;action:{href:string;label:string;id?:string;disabled?:boolean}})) {
  return (
    <section className="role-hero" data-persona={persona} data-parent-home-identity={compactHome||undefined} aria-label={title}>
      <div className="role-hero-content">
        <h2>{titleContent ?? <bdi>{title}</bdi>}</h2>
        {!compactHome&&<p className={emphasizeDetail?"role-hero-summary":undefined} data-primary-kpi={primaryMetric || undefined}>{detail}</p>}
        {highlights?.length?<ul className="role-hero-highlights">{highlights.map((line,i)=><li key={i}>{action&&highlightLinks?.[i]&&!action.disabled?<SchoolLink href={highlightLinks[i]} className="hero-highlight-link">{line}</SchoolLink>:line}</li>)}</ul>:null}
        {scopeControl}
        {action&&(action.disabled?<span className="hero-action" aria-disabled="true">{action.label}</span>:<SchoolLink href={action.href} id={action.id} className="hero-action"
          onClick={action.id?event=>event.currentTarget.focus({preventScroll:true}):undefined}>{action.label}</SchoolLink>)}
      </div>
      {!compactHome&&<Image src={`/notebook-${persona}.svg`} width={120} height={140} unoptimized alt="" />}
    </section>
  );
}
