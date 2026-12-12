import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import type { Persona } from "@madrasty/contracts";

export function RoleHero({ persona, title, detail, action, highlights, emphasizeDetail, scopeControl, titleContent }: {
  persona: Persona;
  title: string;
  detail: string;
  highlights?: readonly string[];
  emphasizeDetail?: boolean;
  scopeControl?: ReactNode;
  titleContent?: ReactNode;
  action: { href: string; label: string };
}) {
  return (
    <section className="role-hero" data-persona={persona} aria-label={title} style={{padding:20,borderRadius:24,background:"var(--primary)",color:"var(--on-primary)"}}>
      <div style={{minInlineSize:0,overflowWrap:"anywhere"}}>
        <h2>{titleContent ?? <bdi>{title}</bdi>}</h2>
        <p className={emphasizeDetail?"role-hero-summary":undefined}>{detail}</p>
        {highlights?.length?<ul className="role-hero-highlights">{highlights.map((line,i)=><li key={i}>{line}</li>)}</ul>:null}
        {scopeControl}
        <Link href={action.href} className="hero-action" style={{backgroundColor:"var(--card)",color:"var(--ink)"}}>{action.label}</Link>
      </div>
      <Image src={`/notebook-${persona}.svg`} width={120} height={140} unoptimized alt="" />
    </section>
  );
}
