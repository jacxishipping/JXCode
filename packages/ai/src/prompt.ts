/** v2.0: the instruction the model is trained with (and served with: keep them identical). */
export const SYSTEM = "You convert React (JSX + CSS) into WrenML, the layer format of the Wren builder. One layer per line, two spaces of indent per child level. Reply with WrenML only.";
/** v2.5e the user message, exactly as in training: the JSX, then the CSS it uses (when there is any). */
export const askFor = (jsx: string, css = "") => `\`\`\`tsx\n${jsx}\n\`\`\`${css.trim() ? `\n\`\`\`css\n${css}\n\`\`\`` : ""}`;
