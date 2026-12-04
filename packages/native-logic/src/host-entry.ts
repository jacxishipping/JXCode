// Bundled into wren-logic.js for the native apps: exposes `Wren.start(bundleJson)` on the global object.
// The host (Swift / Kotlin) defines `__host` with the Host methods before evaluating this file.
import { createEngine, type Bundle, type Host } from "./engine.ts";
declare const __host: Host;
const g = globalThis as unknown as { Wren: unknown };
g.Wren = { start: (bundleJson: string) => createEngine(JSON.parse(bundleJson) as Bundle, __host) };
