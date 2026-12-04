import {
  addAction, addCollection, addConnection, addEndpoint, addStateVar, createNode, createProject, insertNode, setAppMcp, setBinding, setMcpTools, toolsFromList, updateApi, updateEndpoint,
  type Project, type Step,
} from "../../packages/core/src/index.ts";

/** Tools a "Tracker" MCP server offers (the e2e + unit tests serve them). */
export const TRACKER_TOOLS = [
  { name: "create_issue", title: "Create issue", description: "File an issue", inputSchema: { type: "object", properties: { title: { type: "string", description: "Short summary" }, priority: { type: "integer" }, labels: { type: "array", items: { type: "string" } } }, required: ["title"] } },
  { name: "search_issues", description: "Find issues", inputSchema: { type: "object", properties: { query: { type: "string" } } }, annotations: { readOnlyHint: true } },
  { name: "delete_all", description: "Danger", inputSchema: { type: "object", properties: {} }, annotations: { destructiveHint: true } },
];

/** v1.0b-2 fixture "Both ways": uses a Tracker MCP server from actions, and serves its own menu + a saved request as an MCP server. */
export function bothWaysProject(mcpUrl = "http://localhost:4232/mcp", api = "http://localhost:4231"): Project {
  let p = createProject("Both Ways");
  const root = p.pages[0]!.root.id;
  let c = addConnection(p, "mcp", "Tracker"); p = c.project; const tracker = c.id;
  p = updateApi(p, tracker, { baseUrl: mcpUrl, auth: "bearer" });
  p = setMcpTools(p, tracker, toolsFromList(TRACKER_TOOLS), { name: "tracker", version: "2.1" });

  // A collection + a saved request the app exposes to agents.
  const col = addCollection(p, "Menu"); p = col.project;
  p = { ...p, data: { ...p.data, collections: p.data.collections.map((x) => x.id === col.id ? { ...x, fields: [{ key: "name", label: "Name", type: "text" }, { key: "price", label: "Price", type: "number" }], seed: [{ name: "Sourdough", price: 6 }, { name: "Croissant", price: 3 }, { name: "Rye loaf", price: 5 }] } : x) } };
  c = addConnection(p, "rest", "Weather"); p = c.project; const weather = c.id;
  p = updateApi(p, weather, { baseUrl: api, auth: "header", keyName: "X-API-Key" });
  const e = addEndpoint(p, weather, "Forecast"); p = e.project;
  p = updateEndpoint(p, weather, e.id, { path: "/forecast/{city}" });
  p = updateEndpoint(p, weather, e.id, { params: [{ key: "city", type: "string", required: true }] });
  p = setAppMcp(p, { enabled: true, collections: [col.id], endpoints: [`${weather}:${e.id}`], pages: true, requireToken: true });

  let v = addStateVar(p, "Title", "string"); p = v.project;
  p = { ...p, logic: { ...p.logic, state: p.logic.state.map((x) => x.key === v.key ? { ...x, initial: "Bread is stale" } : x) } };
  v = addStateVar(p, "Issue id", "string"); p = v.project;
  v = addStateVar(p, "Found", "list"); p = v.project;
  const act = (name: string, steps: Step[]) => { const a = addAction(p, name, steps); p = a.project; return a.id; };
  const file = act("File issue", [{ kind: "mcpTool", connection: tracker, tool: "create_issue", args: [{ key: "title", value: "title" }, { key: "priority", value: "2" }, { key: "labels", value: "'web, bug'" }], map: [{ path: "id", key: "issueId" }], onError: [{ kind: "showToast", message: "Tracker is down" }] }]);
  const find = act("Find issues", [{ kind: "mcpTool", connection: tracker, tool: "search_issues", args: [{ key: "query", value: "'bread'" }], map: [{ path: "issues", key: "found" }] }]);
  p = insertNode(p, root, createNode("element.button", { id: "file_btn", props: { label: "File issue", onClick: file } }));
  p = insertNode(p, root, createNode("element.text", { id: "issue_text", props: { text: "" }, bind: { text: "=concat('Issue: ', issueId)" } }));
  p = insertNode(p, root, createNode("element.button", { id: "find_btn", props: { label: "Find issues", onClick: find } }));
  const rep = createNode("layout.repeat", { id: "found_list", children: [createNode("element.text", { id: "found_title", props: { text: "" }, bind: { text: "item.title" } })] });
  p = insertNode(p, root, rep);
  p = setBinding(p, "found_list", "source", "state.found");
  return p;
}
