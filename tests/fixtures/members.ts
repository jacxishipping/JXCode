import { addAction, addAuthPages, addPage, createNode, createProject, insertNode, setFallback, setPageAccess, updateEmail, type Project } from "../../packages/core/src/index.ts";

/** Members club: sign-in pages, an admin-only page, member rules, sign-in/out actions, a navbar menu and a contact form that emails. */
export function membersProject(): Project {
  let p = createProject("Members Club");
  p = addAuthPages(p).project;
  p = setFallback(setFallback(p, "password", true), "emailCode", true);
  p = addPage(p, "Admin", "/admin");
  const admin = p.pages.find((x) => x.route === "/admin")!;
  p = setPageAccess(p, admin.id, { roles: ["admin"] });
  p = insertNode(p, admin.root.id, createNode("element.heading", { id: "adm_h", props: { text: "Admin dashboard", level: "1" } }));
  const signInAct = addAction(p, "Sign in with Google", [{ kind: "signIn", provider: "google" }]); p = signInAct.project;
  const outAct = addAction(p, "Sign out", [{ kind: "signOut" }]); p = outAct.project;
  const greet = addAction(p, "Greet", [{ kind: "if", rules: [{ source: "user.role", op: "is", value: "admin" }], then: [{ kind: "showToast", message: "Hi boss {user.name}" }], else: [{ kind: "signIn" }] }]); p = greet.project;
  const home = p.pages[0]!.root.id;
  p = insertNode(p, home, createNode("block.navbar", { id: "nav", props: { brand: "Club", showAccount: true, links: [{ label: "Admin", to: "/admin" }] } }));
  p = insertNode(p, home, { ...createNode("element.heading", { id: "welcome", props: { text: "Welcome back, member", level: "2" } }), visibleIf: [{ source: "user.signedIn", op: "isTrue" }] });
  p = insertNode(p, home, { ...createNode("element.text", { id: "adm_only", props: { text: "Admins see this" } }), visibleIf: [{ source: "user.role", op: "is", value: "admin" }] });
  p = insertNode(p, home, createNode("element.button", { id: "btn_in", props: { label: "Google sign-in", onClick: signInAct.id } }));
  p = insertNode(p, home, createNode("element.button", { id: "btn_out", props: { label: "Sign me out", onClick: outAct.id } }));
  p = insertNode(p, home, createNode("element.button", { id: "btn_greet", props: { label: "Greet", onClick: greet.id } }));
  p = insertNode(p, home, createNode("element.userMenu", { id: "menu" }));
  p = insertNode(p, home, createNode("layout.form", { id: "contact", props: { name: "Contact", notifyTo: "owner@club.example, team@club.example", autoReply: true, autoReplyTo: "email", autoReplySubject: "Thanks {name}!" }, children: [
    createNode("element.input", { id: "c_name", props: { name: "name", label: "Your name", required: true } }),
    createNode("element.input", { id: "c_email", props: { name: "email", label: "Email", inputType: "email", required: true } }),
    createNode("element.textarea", { id: "c_msg", props: { name: "message", label: "Message" } }),
  ] }));
  p = updateEmail(p, { provider: "gmail", from: "hello@club.example", fromName: "Members Club" });
  return p;
}
