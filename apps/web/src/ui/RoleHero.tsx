import type { ReactNode } from "react";
import Image from "next/image";
import { SchoolLink } from "./SchoolLink";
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
    <section className="role-hero" data-persona={persona} aria-label={title}>
      <div className="role-hero-content">
        <h2>{titleContent ?? <bdi>{title}</bdi>}</h2>
        <p className={emphasizeDetail?"role-hero-summary":undefined}>{detail}</p>
        {highlights?.length?<ul className="role-hero-highlights">{highlights.map((line,i)=><li key={i}>{line}</li>)}</ul>:null}
        {scopeControl}
        <SchoolLink href={action.href} className="hero-action">{action.label}</SchoolLink>
      </div>
      <Image src={`/notebook-${persona}.svg`} width={120} height={140} unoptimized alt="" />
    </section>
  );
}
