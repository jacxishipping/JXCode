import { createNode, createProject, insertNode, type Project } from "../../packages/core/src/index.ts";

/** v1.1h: a form with a text field, a file upload and a signature, posting to an endpoint (multipart when files). */
export function nativeFormsProject(lang: "react-native" | "swift" | "kotlin" = "react-native"): Project {
  let p = createProject("Claims", lang);
  const home = p.pages[0]!;
  const form = createNode("layout.form", { id: "claim", props: { name: "Claim", submitLabel: "Send claim", successText: "Claim received", endpoint: "https://hooks.test/claim" } });
  p = insertNode(p, home.root.id, form);
  p = insertNode(p, "claim", createNode("element.input", { id: "who", props: { name: "who", label: "Your name", required: true } }));
  p = insertNode(p, "claim", createNode("element.fileUpload", { id: "docs", props: { name: "docs", label: "Receipts", accept: "image/*,.pdf", multiple: true, maxMb: 5, required: true } }));
  p = insertNode(p, "claim", createNode("element.signature", { id: "sig", props: { name: "signature", label: "Sign to confirm", height: 140, required: true } }));
  return p;
}
