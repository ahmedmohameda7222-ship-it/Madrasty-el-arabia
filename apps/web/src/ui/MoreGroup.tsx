import { NativeSurface } from "./NativeControls";
import { SchoolLink } from "./SchoolLink";
import { Icon } from "./Icon";
import type { ReactNode } from "react";

export function MoreGroup({ group, title, children }: { group: string; title: ReactNode; children: ReactNode }) {
  const titleId = `more-group-${group}`;
  return (
    <section className="more-group" data-menu-section={group} aria-labelledby={titleId}>
      <h2 className="more-group-title" id={titleId}>{title}</h2>
      <NativeSurface>{children}</NativeSurface>
    </section>
  );
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return <SchoolLink className="more-row" href={href}><span>{children}</span><Icon name="chevron"/></SchoolLink>;
}
