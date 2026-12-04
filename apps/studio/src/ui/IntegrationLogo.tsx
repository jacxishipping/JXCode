import { useId } from "react";
import { connectionById, manifestOf, providerOf, type Project } from "../../../../packages/core/src/index.ts";
import { BRAND_LOGOS, uniqueIds } from "../integrations/logos.ts";

/**
 * The one way the studio draws an integration: the service's real logo on a white tile (Integrations, Logic steps,
 * Settings → Email, agents). Falls back to the manifest's colour + glyph only for ids with no logo.
 */
export function IntegrationLogo({ id, size = 32, className = "" }: { id: string | undefined; size?: number; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const m = manifestOf(id);
  const logo = id ? BRAND_LOGOS[id] : undefined;
  const radius = size * 0.28;
  if (!logo) return <span className={`int-tile ${className}`.trim()} style={{ background: m?.color ?? "#5E6A7D", width: size, height: size, borderRadius: radius, fontSize: size * 0.36 }}>{m?.glyph ?? "?"}</span>;
  const inner = Math.round(size * (logo.scale ?? 0.62));
  return (
    <span className={`int-tile int-tile--logo${logo.bg ? " int-tile--filled" : ""} ${className}`.trim()} data-logo={id} title={m?.name} style={{ width: size, height: size, borderRadius: radius, ...(logo.bg ? { background: logo.bg } : {}) }}>
      <svg width={inner} height={inner} viewBox={logo.vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: uniqueIds(logo.body, `l${uid}-`) }} />
    </span>
  );
}

/** The service behind a connection id (google-sheets, mcp, rest…), when it has a logo. */
export function connectionLogoId(project: Project, connection: unknown): string | undefined {
  const c = connectionById(project, connection);
  if (!c) return undefined;
  const id = providerOf(c);
  return BRAND_LOGOS[id] ? id : undefined;
}
