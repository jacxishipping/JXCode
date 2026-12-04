import { BRAND_MARK_SVG } from "../../../packages/core/src/brand.ts";

/** Keep import names stable while using JXCode's own artwork on server pages. */
export const WREN_MARK_SVG = BRAND_MARK_SVG;
export const WREN_FAVICON = `data:image/svg+xml,${encodeURIComponent(BRAND_MARK_SVG)}`;
