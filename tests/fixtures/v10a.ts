import { addAction, addConnection, addEndpoint, createNode, createProject, insertNode, setBinding, updateApi, updateEndpoint, useAsDataSource, addStateVar, type Project, type Step } from "../../packages/core/src/index.ts";

/** v1.0a fixture "Connect": one API of each kind against the local mock API (port 4231 in the e2e). */
export function connectProject(base = "http://localhost:4231"): Project {
  let p = createProject("Connect");
  const pageId = p.pages[0]!.id, root = p.pages[0]!.root.id;
  // Open REST API (no secret): a data source on page load + a search request.
  let c = addConnection(p, "rest", "Catalog"); p = c.project; const catalog = c.id;
  p = updateApi(p, catalog, { baseUrl: base });
  let e = addEndpoint(p, catalog, "Products"); p = e.project; const products = e.id;
  p = updateEndpoint(p, catalog, products, { path: "/products", query: [{ key: "q", value: "{q}" }], itemsPath: "items", fields: [{ key: "id", type: "number" }, { key: "name", type: "string" }, { key: "price", type: "number" }] });
  p = updateEndpoint(p, catalog, products, { params: [{ key: "q", type: "string", example: "" }] });
  const ds = useAsDataSource(p, catalog, products, pageId)!; p = ds.project;
  // Secret REST API: header key, only through /api/connect.
  c = addConnection(p, "rest", "Weather"); p = c.project; const weather = c.id;
  p = updateApi(p, weather, { baseUrl: base, auth: "header", keyName: "X-API-Key" });
  e = addEndpoint(p, weather, "Forecast"); p = e.project; const forecast = e.id;
  p = updateEndpoint(p, weather, forecast, { path: "/forecast/{city}" });
  p = updateEndpoint(p, weather, forecast, { params: [{ key: "city", type: "string", required: true }] });
  // GraphQL with a bearer token.
  c = addConnection(p, "graphql", "Graph"); p = c.project; const graph = c.id;
  p = updateApi(p, graph, { baseUrl: `${base}/graphql`, auth: "bearer" });
  e = addEndpoint(p, graph, "Users"); p = e.project; const users = e.id;
  p = updateEndpoint(p, graph, users, { graphql: "query Users($limit: Int) { users(limit: $limit) { id name } }", body: '{"limit": {limit}}', itemsPath: "data.users" });
  p = updateEndpoint(p, graph, users, { params: [{ key: "limit", type: "number" }] });
  // OAuth 2 (your own app, PKCE).
  c = addConnection(p, "rest", "Tasks"); p = c.project; const tasks = c.id;
  p = updateApi(p, tasks, { baseUrl: base, auth: "oauth2", oauth: { authorizeUrl: `${base}/oauth/authorize`, tokenUrl: `${base}/oauth/token`, clientId: "wren-test", scopes: "tasks.read", pkce: true, userInfoUrl: `${base}/me`, accountPath: "email" } });
  e = addEndpoint(p, tasks, "My tasks"); p = e.project;
  p = updateEndpoint(p, tasks, e.id, { path: "/tasks", itemsPath: "tasks" });

  let v = addStateVar(p, "Temp", "number"); p = v.project;
  v = addStateVar(p, "Users", "list"); p = v.project;
  const act = (name: string, steps: Step[]) => { const a = addAction(p, name, steps); p = a.project; return a.id; };
  const getForecast = act("Get forecast", [{ kind: "apiRequest", method: "GET", url: "", connection: weather, endpoint: forecast, inputs: [{ key: "city", value: "'Pune'" }], map: [{ path: "temp", key: "temp" }] }]);
  const loadUsers = act("Load users", [{ kind: "apiRequest", method: "POST", url: "", connection: graph, endpoint: users, inputs: [{ key: "limit", value: "2" }], map: [{ path: "data.users", key: "users" }] }]);

  const rep = createNode("layout.repeat", { id: "product_list", children: [createNode("element.text", { id: "product_name", props: { text: "" }, bind: { text: "item.name" } })] });
  p = insertNode(p, root, rep);
  p = setBinding(p, "product_list", "source", `state.${ds.key}`);
  p = insertNode(p, root, createNode("element.button", { id: "forecast_btn", props: { label: "Get forecast", onClick: getForecast } }));
  p = insertNode(p, root, createNode("element.text", { id: "temp_text", props: { text: "" }, bind: { text: "=concat('Temp: ', temp)" } }));
  p = insertNode(p, root, createNode("element.button", { id: "users_btn", props: { label: "Load users", onClick: loadUsers } }));
  const urep = createNode("layout.repeat", { id: "user_list", children: [createNode("element.text", { id: "user_name", props: { text: "" }, bind: { text: "item.name" } })] });
  p = insertNode(p, root, urep);
  p = setBinding(p, "user_list", "source", "state.users");
  return p;
}
