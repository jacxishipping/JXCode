import { DEFAULT_LANGUAGE } from "./languages.ts";
import { createNode } from "./ops.ts";
import { DEFAULT_THEME } from "./theme.ts";
import { SCHEMA_VERSION, type LanguageId, type Project } from "./types.ts";
import { newId } from "./walk.ts";

/** New projects are React (TypeScript) unless the user picks something else. */
export function createProject(name: string, language: LanguageId = DEFAULT_LANGUAGE): Project {
  return {
    id: newId("prj"),
    name,
    schemaVersion: SCHEMA_VERSION,
    targets: { language, framework: language === "typescript" ? "react" : undefined, mobile: language === "react-native" ? "react-native" : null },
    theme: structuredClone(DEFAULT_THEME),
    pages: [{ id: newId("pg"), name: "Home", route: "/", root: createNode("layout.stack", { style: { gap: 0 } }), meta: { title: name } }],
    data: { collections: [] },
    logic: { state: [], actions: [] },
    integrations: [],
    customCode: [],
    version: 1,
  };
}
