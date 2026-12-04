import { createContext, useContext, useEffect, useState } from "react";
import { IntegrationLogo, connectionLogoId } from "../ui/IntegrationLogo.tsx";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown, ArrowUp, ArrowRightCircle, ChevronLeft, ChevronRight, Copy, ExternalLink, Eraser, ListPlus, MessageSquare, Plus, PlusCircle,
  Send, ToggleRight, Trash2, Equal, Workflow, X, Zap, GitBranch, Timer, Repeat, Globe, Maximize2, Minimize2, Shapes, ArrowDownToLine, ClipboardCopy, Clock3, LogIn, LogOut, Sparkles,
  ListMinus, ListChecks, Braces, Crosshair, PlayCircle, Radar, Bot, ShoppingCart, CreditCard, Tag, Truck, PackageMinus, PackageX, Receipt, BarChart3,
  Camera, MapPin, Vibrate, ScanFace, BellRing, BellPlus, BellOff, Share2, Server, Webhook, CalendarClock, Mail, Reply, ScrollText, Variable, Play,
  Database, DatabaseZap, FilePen, FileX,
} from "lucide-react";
import {
  STEP_KINDS, HAPTIC_STYLES, addAction, addTrigger, allFormFields, anchorsOf, duplicateAction, modalsOf, newStep, pickableVariants, removeAction, removeTrigger, updateAction, updateTrigger,
  addFlow, updateFlow, removeFlow, duplicateFlow, flowById, flowsOf, FLOW_STEPS, BACKEND_ONLY, FLOW_EVERY, WEEKDAYS, flowIssues, flowKeyEnv, flowPath, scheduleLabel, type BackendFlow, type FlowTrigger,
  variantTargets, findUsages, providerInfo, walkProject, apiConnections, connectionById, connectionName, endpointById, mcpConnections, toolOf, toolLabel, type Action, type AuthProviderId, type HttpMethod, type Project, type Step, type Trigger,
} from "../../../../packages/core/src/index.ts";
import { Button, Group, Modal, Segmented, Select, Stepper, Switch, TextInput } from "../ui/kit.tsx";
import { useStudio } from "../state.ts";
import { Usages } from "./Usages.tsx";
import { nodeTitle } from "./Layers.tsx";
import { FormulaError, RulesEditor, TemplateError, type RuleSource } from "./RulesEditor.tsx";

export const STEP_STYLE: Record<Step["kind"], { color: string; icon: typeof Zap }> = {
  navigate: { color: "#0A84FF", icon: ArrowRightCircle },
  openUrl: { color: "#30B0C7", icon: ExternalLink },
  showToast: { color: "#34C759", icon: MessageSquare },
  setState: { color: "#AF52DE", icon: Equal },
  increment: { color: "#AF52DE", icon: PlusCircle },
  toggleState: { color: "#AF52DE", icon: ToggleRight },
  appendItem: { color: "#FF9F0A", icon: ListPlus },
  clearState: { color: "#FF9F0A", icon: Eraser },
  submitForm: { color: "#FF2D55", icon: Send },
  if: { color: "#5E5CE6", icon: GitBranch },
  wait: { color: "#8E8E93", icon: Timer },
  repeat: { color: "#5E5CE6", icon: Repeat },
  apiRequest: { color: "#FF375F", icon: Globe },
  openModal: { color: "#0A84FF", icon: Maximize2 },
  closeModal: { color: "#0A84FF", icon: Minimize2 },
  setVariant: { color: "#BF5AF2", icon: Shapes },
  scrollTo: { color: "#30B0C7", icon: ArrowDownToLine },
  copyText: { color: "#34C759", icon: ClipboardCopy },
  signIn: { color: "#30D158", icon: LogIn },
  signOut: { color: "#FF453A", icon: LogOut },
  emitEvent: { color: "#5E5CE6", icon: Zap },
  playAnimation: { color: "#FF6B3D", icon: Sparkles },
  addItem: { color: "#FF9F0A", icon: ListPlus },
  removeItem: { color: "#FF9F0A", icon: ListMinus },
  updateItem: { color: "#FF9F0A", icon: ListChecks },
  setField: { color: "#AF52DE", icon: Braces },
  element: { color: "#30B0C7", icon: Crosshair },
  runAction: { color: "#5E5CE6", icon: PlayCircle },
  mcpTool: { color: "#6B5B95", icon: Bot },
  addToCart: { color: "#C9733C", icon: ShoppingCart },
  updateCart: { color: "#C9733C", icon: PackageMinus },
  clearCart: { color: "#C9733C", icon: PackageX },
  applyCoupon: { color: "#C9733C", icon: Tag },
  setShipping: { color: "#C9733C", icon: Truck },
  checkout: { color: "#30A46C", icon: CreditCard },
  loadOrders: { color: "#C9733C", icon: Receipt },
  dbLoad: { color: "#FF9F0A", icon: Database },
  dbAdd: { color: "#FF9F0A", icon: DatabaseZap },
  dbUpdate: { color: "#FF9F0A", icon: FilePen },
  dbDelete: { color: "#FF453A", icon: FileX },
  takePhoto: { color: "#5E5CE6", icon: Camera },
  getLocation: { color: "#5E5CE6", icon: MapPin },
  haptic: { color: "#5E5CE6", icon: Vibrate },
  biometric: { color: "#5E5CE6", icon: ScanFace },
  sendNotification: { color: "#5E5CE6", icon: BellRing },
  share: { color: "#5E5CE6", icon: Share2 },
  enablePush: { color: "#5E5CE6", icon: BellPlus },
  disablePush: { color: "#5E5CE6", icon: BellOff },
  runFlow: { color: "#1C1C1E", icon: Server },
  flowSet: { color: "#8E8E93", icon: Variable },
  sendEmail: { color: "#0A84FF", icon: Mail },
  sendPush: { color: "#FF375F", icon: BellRing },
  respond: { color: "#34C759", icon: Reply },
  log: { color: "#636366", icon: ScrollText },
  track: { color: "#0A84FF", icon: BarChart3 },
};
/** Steps that run through a connected service show that service's logo instead of the generic step tile. */
const stepLogo = (project: Project, s: Step | undefined) => (s && (s.kind === "apiRequest" || s.kind === "mcpTool") && s.connection ? connectionLogoId(project, s.connection) : undefined);


const NEEDS_VAR = new Set<Step["kind"]>(["setState", "increment", "toggleState", "appendItem", "clearState"]);
const NEEDS_LIST = new Set<Step["kind"]>(["addItem", "removeItem", "updateItem"]);
const LIST_HINT = "Formulas can use the row a button sits in (item.title, index), form fields (event.email), variables and functions like concat(), now(), !item.done.";
const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
type Patch = (patch: Partial<Step>, coalesce?: boolean | string) => void;

/** What an action's rules can test: variables + whatever a form sends in (event.<field>). */
function actionSources(project: Project): RuleSource[] {
  return [
    ...project.logic.state.map((s) => ({ value: `state.${s.key}`, label: `Variable · ${s.key}`, boolish: s.type === "boolean" })),
    ...allFormFields(project).map((f) => ({ value: `event.${f.name}`, label: `Form · ${f.label}`, options: f.options, boolish: f.type === "element.checkbox" || f.type === "element.toggle" })),
    ...userSources(project),
  ];
}

/** Rules about the signed-in member (when sign-in is on). */
export function userSources(project: Project): RuleSource[] {
  if (!project.auth?.enabled) return [];
  return [
    { value: "user.signedIn", label: "Member · is signed in", boolish: true },
    { value: "user.role", label: "Member · role", options: project.auth.roles },
    { value: "user.email", label: "Member · email" },
    { value: "user.name", label: "Member · name" },
  ];
}

/** v2.1a: true inside a backend workflow (server steps only, values are named freely). */
const BackendCtx = createContext(false);

export function LogicPage({ compact }: { compact: boolean }) {
  const project = useStudio((s) => s.project)!;
  const selId = useStudio((s) => s.logicSel);
  const { setLogicSel, setWorkspace } = useStudio.getState();
  const action = project.logic.actions.find((a) => a.id === selId);
  const flow = flowById(project, selId ?? undefined);
  const list = <><ActionList project={project} /><FlowList project={project} /></>;
  const detail = flow ? <FlowDetail key={flow.id} project={project} flow={flow} /> : action ? <ActionDetail key={action.id} project={project} action={action} /> : (
    <div className="wpage__empty"><Workflow size={34} strokeWidth={1.8} /><h3>Make things happen</h3><p>Actions are little recipes: go to a page, add to cart, call an API, open a modal. Build one here, then pick it on a button or form, or run it with a trigger.</p></div>
  );
  if (compact) {
    return (
      <div className="wpage wpage--compact">
        <AnimatePresence initial={false} mode="popLayout">
          {!action && !flow ? (
            <motion.div key="list" className="wpage__pane" initial={{ x: -60, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -60, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 40 }}>
              <div className="wpage__nav"><button type="button" className="back" onClick={() => setWorkspace("design")}><ChevronLeft size={22} strokeWidth={2.6} /><span>Design</span></button></div>
              <h1 className="wpage__title">Logic</h1>
              {list}
            </motion.div>
          ) : (
            <motion.div key="detail" className="wpage__pane" initial={{ x: 80, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 80, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 40 }}>
              <div className="wpage__nav"><button type="button" className="back" onClick={() => setLogicSel(null)}><ChevronLeft size={22} strokeWidth={2.6} /><span>Logic</span></button></div>
              {detail}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }
  return (
    <div className="wpage">
      <aside className="wpage__list glass"><h2 className="wpage__list-title">Logic</h2>{list}</aside>
      <section className="wpage__detail">{detail}</section>
    </div>
  );
}

function countSteps(steps: Step[]): number {
  let n = 0;
  for (const s of steps) { n++; if (s.kind === "if") n += countSteps(s.then) + countSteps(s.else); if (s.kind === "repeat") n += countSteps(s.steps); if ((s.kind === "apiRequest" || s.kind === "mcpTool" || s.kind === "checkout" || s.kind === "takePhoto" || s.kind === "getLocation") && s.onError) n += countSteps(s.onError); if (s.kind === "biometric") n += countSteps(s.then) + countSteps(s.else); }
  return n;
}

function ActionList({ project }: { project: Project }) {
  const selId = useStudio((s) => s.logicSel);
  const { commit, setLogicSel } = useStudio.getState();
  const [name, setName] = useState("");
  const create = () => { let id = ""; commit((p) => { const r = addAction(p, name || "New action"); id = r.id; return r.project; }); setLogicSel(id); setName(""); };
  return (
    <div className="dlist">
      <Group title={`Actions (${project.logic.actions.length})`}>
        {project.logic.actions.map((a) => {
          const first = a.steps[0]?.kind;
          const st = first ? STEP_STYLE[first] : { color: "#8E8E93", icon: Zap };
          const I = st.icon;
          const logo = stepLogo(project, a.steps[0]);
          const uses = findUsages(project, { kind: "action", id: a.id }).length;
          const n = countSteps(a.steps);
          return (
            <button key={a.id} type="button" className={`nav-row${selId === a.id ? " is-on" : ""}`} onClick={() => setLogicSel(a.id)}>
              {logo ? <IntegrationLogo id={logo} size={28} className="tile" /> : <span className="tile" style={{ background: st.color }}><I size={15} strokeWidth={2.4} color="#fff" /></span>}
              <span className="nav-row__main"><span className="nav-row__name">{a.name}</span><span className="nav-row__sub">{n} step{n === 1 ? "" : "s"} · {uses ? `used ${uses}×` : "not used yet"}</span></span>
              <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
            </button>
          );
        })}
        <div className="add-row">
          <TextInput ariaLabel="New action name" value={name} onChange={setName} placeholder="New action, e.g. Save favourite" />
          <Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={create}>Add</Button>
        </div>
      </Group>
    </div>
  );
}

function ActionDetail({ project, action }: { project: Project; action: Action }) {
  const { commit, setLogicSel, flash } = useStudio.getState();
  const [confirmDel, setConfirmDel] = useState(false);
  const setSteps = (steps: Step[], coalesce?: string) => commit((p) => updateAction(p, action.id, { steps }), coalesce ? { coalesce } : undefined);
  return (
    <div className="detail">
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: "linear-gradient(140deg,#5E5CE6,#0A84FF)" }}><Workflow size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles">
          <input className="title-input" aria-label="Action name" value={action.name} onChange={(e) => commit((p) => updateAction(p, action.id, { name: e.target.value }), { coalesce: `aname:${action.id}` })} />
          <span className="detail__sub mono">{action.id} · {countSteps(action.steps)} steps</span>
        </div>
        <div className="detail__actions">
          <Button kind="gray" size="sm" icon={<Copy size={14} strokeWidth={2.4} />} onClick={() => { let id = ""; commit((p) => { const r = duplicateAction(p, action.id); id = r.id; return r.project; }); setLogicSel(id); flash("Duplicated"); }}>Duplicate</Button>
          {confirmDel
            ? <Button kind="danger" size="sm" onClick={() => { commit((p) => removeAction(p, action.id)); setLogicSel(null); flash(`Deleted ${action.name}`); }}>Delete for real</Button>
            : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} onClick={() => setConfirmDel(true)} title="Delete action" />}
        </div>
      </header>

      <Group title="Runs when" footer="Wire it to a button or form on the canvas, or add a trigger: when a page opens, on a timer, or when someone scrolls far enough.">
        <div className="pad"><Usages project={project} refId={action.id} kind="action" hideTriggers /></div>
        <TriggersEditor project={project} action={action} />
      </Group>

      <StepList steps={action.steps} onChange={setSteps} project={project} path="r" actionId={action.id} />
    </div>
  );
}

function TriggersEditor({ project, action }: { project: Project; action: Action }) {
  const { commit } = useStudio.getState();
  const curPage = useStudio((s) => s.pageId);
  const list = project.pages.flatMap((pg) => (pg.triggers ?? []).filter((t) => t.action === action.id).map((t) => ({ t, pg })));
  const addOn = project.pages.find((pg) => pg.id === curPage)?.id ?? project.pages[0]!.id;
  const upd = (t: Trigger, patch: Partial<Omit<Trigger, "id">>, coalesce?: boolean) => commit((p) => updateTrigger(p, t.id, patch), coalesce ? { coalesce: `trg:${t.id}` } : undefined);
  return (
    <div className="triggers">
      {list.map(({ t, pg }) => (
        <div key={t.id} className="trigger">
          <span className="tile" style={{ background: "#FF9F0A" }}><Clock3 size={14} strokeWidth={2.6} color="#fff" /></span>
          <Select ariaLabel="Trigger kind" value={t.kind} onChange={(v) => upd(t, v === "timer" ? { kind: "timer", ms: t.ms ?? 3000 } : v === "scroll" ? { kind: "scroll", percent: t.percent ?? 50 } : v === "change" ? { kind: "change", watch: t.watch ?? (project.logic.state[0]?.key ?? "") } : { kind: "load" })}
            options={[{ value: "load", label: "Page opens" }, { value: "timer", label: "Timer" }, { value: "scroll", label: "Scrolled down" }, { value: "change", label: "Something changes" }]} />
          <span>on</span>
          <Select ariaLabel="Trigger page" value={pg.id} options={project.pages.map((x) => ({ value: x.id, label: x.name }))}
            onChange={(v) => commit((p) => addTrigger(removeTrigger(p, t.id), v, { kind: t.kind, action: t.action, ...(t.ms !== undefined ? { ms: t.ms } : {}), ...(t.repeat ? { repeat: true } : {}), ...(t.percent !== undefined ? { percent: t.percent } : {}) }).project)} />
          {t.kind === "timer" && <><span>after</span><Stepper value={t.ms ?? 3000} min={100} max={3600000} step={500} onChange={(v) => upd(t, { ms: v }, true)} /><span>ms</span></>}
          {t.kind === "scroll" && <><Stepper value={t.percent ?? 50} min={0} max={100} step={5} onChange={(v) => upd(t, { percent: v }, true)} /><span>%</span></>}
          {t.kind === "change" && <><span>watch</span><TextInput ariaLabel="Watch" mono value={t.watch ?? ""} onChange={(v) => upd(t, { watch: v }, true)} placeholder="cart or len(todos)" /></>}
          {t.kind !== "load" && t.kind !== "change" && <span className="trigger__rep"><Switch label={t.kind === "timer" ? "Repeat" : "Every time"} checked={!!t.repeat} onChange={(v) => upd(t, { repeat: v || undefined })} />{t.kind === "timer" ? "Repeat" : "Every time"}</span>}
          <button type="button" className="trigger__x" aria-label="Remove trigger" onClick={() => commit((p) => removeTrigger(p, t.id))}><X size={14} strokeWidth={2.6} /></button>
        </div>
      ))}
      <div className="pad pad--top0"><Button kind="tinted" size="sm" icon={<Plus size={14} strokeWidth={2.8} />} onClick={() => commit((p) => addTrigger(p, addOn, { kind: "load", action: action.id }).project)}>Add trigger</Button></div>
    </div>
  );
}

function StepList({ steps, onChange, project, path, actionId, label }: { steps: Step[]; onChange: (steps: Step[], coalesce?: string) => void; project: Project; path: string; actionId: string; label?: string }) {
  const [picker, setPicker] = useState(false);
  const patch = (i: number, p: Partial<Step>, c?: boolean | string) => onChange(steps.map((s, j) => (j === i ? ({ ...s, ...p } as Step) : s)), typeof c === "string" ? c : c ? `step:${actionId}:${path}.${i}` : undefined);
  const move = (i: number, d: number) => { const n = [...steps]; const [s] = n.splice(i, 1); n.splice(i + d, 0, s!); onChange(n); };
  const nested = path !== "r";
  return (
    <div className={`flow${nested ? " flow--nested" : ""}`} data-path={path}>
      {label ? <div className="flow__label">{label}</div> : <div className="flow__start"><Zap size={13} strokeWidth={2.8} /> When triggered</div>}
      <AnimatePresence initial={false}>
        {steps.map((s, i) => {
          const st = STEP_STYLE[s.kind];
          const I = st.icon;
          const meta = STEP_KINDS.find((k) => k.kind === s.kind)!;
          const logo = stepLogo(project, s);
          return (
            <motion.div key={i} className={`step step--${s.kind}`} initial={{ opacity: 0, y: -8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ type: "spring", stiffness: 500, damping: 38 }}>
              <div className="step__bar">
                {logo ? <IntegrationLogo id={logo} size={28} className="tile" /> : <span className="tile" style={{ background: st.color }}><I size={15} strokeWidth={2.4} color="#fff" /></span>}
                <span className="step__title">{meta.label}</span>
                <span className="step__btns">
                  <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move step up"><ArrowUp size={14} strokeWidth={2.4} /></button>
                  <button type="button" disabled={i === steps.length - 1} onClick={() => move(i, 1)} aria-label="Move step down"><ArrowDown size={14} strokeWidth={2.4} /></button>
                  <button type="button" className="danger" onClick={() => onChange(steps.filter((_, j) => j !== i))} aria-label="Remove step"><X size={14} strokeWidth={2.6} /></button>
                </span>
              </div>
              <div className="step__body"><StepEditor step={s} project={project} onChange={(p, c) => patch(i, p, c)} path={`${path}.${i}`} actionId={actionId} /></div>
            </motion.div>
          );
        })}
      </AnimatePresence>
      <button type="button" className="flow__add" onClick={() => setPicker(true)}><Plus size={16} strokeWidth={2.8} /> {nested ? "Add step here" : "Add step"}</button>
      <StepPicker open={picker} project={project} onClose={() => setPicker(false)} onPick={(k) => { onChange([...steps, newStep(k, project)]); setPicker(false); }} />
    </div>
  );
}

function StepPicker({ open, project, onClose, onPick }: { open: boolean; project: Project; onClose: () => void; onPick: (k: Step["kind"]) => void }) {
  const backend = useContext(BackendCtx);
  const modals = modalsOf(project).length;
  const targets = variantTargets(project).length;
  return (
    <Modal open={open} onClose={onClose} title="Add a step">
      <div className="step-picker">
        {STEP_KINDS.filter((k) => (backend ? FLOW_STEPS.has(k.kind) : !BACKEND_ONLY.has(k.kind))).map((k) => {
          const st = STEP_STYLE[k.kind];
          const I = st.icon;
          const why = k.kind === "runFlow" && !flowsOf(project).some((f) => f.trigger.kind !== "schedule") ? "Make a backend workflow first (Logic → Backend)"
            : !backend && NEEDS_VAR.has(k.kind) && !project.logic.state.length ? "Create a variable in Data first"
            : NEEDS_LIST.has(k.kind) && !project.logic.state.some((v) => v.type === "list") ? "Create a list variable in Data first"
            : k.kind === "setField" && !project.logic.state.some((v) => v.type === "object") ? "Create an object variable in Data first"
            : k.kind === "takePhoto" && !project.logic.state.some((v) => v.type === "string") ? "Create a text variable in Data first (it keeps the photo)"
            : k.kind === "getLocation" && !project.logic.state.some((v) => v.type === "object") ? "Create an object variable in Data first (it keeps lat + lng)"
            : k.kind === "openModal" && !modals ? "Add a Modal layer to a page first"
            : k.kind === "setVariant" && !targets ? "Place a component that has variants first"
            : (k.kind === "signIn" || k.kind === "signOut") && !project.auth?.enabled ? "Turn on sign-in in Users first"
            : k.kind === "emitEvent" && !(project.components ?? []).some((c) => c.events?.length) ? "Add an event to a component first"
            : k.kind === "playAnimation" && !(project.motion?.animations ?? []).length ? "Make an animation in Motion first" : "";
          return (
            <button key={k.kind} type="button" className="step-pick" disabled={!!why} onClick={() => onPick(k.kind)}>
              <span className="tile" style={{ background: st.color }}><I size={16} strokeWidth={2.4} color="#fff" /></span>
              <span className="step-pick__text"><strong>{k.label}</strong><span>{why || k.description}</span></span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

const TEMPLATE_HINT = "Tip: {formula} inserts a value, e.g. {event.name} or {count * 2}.";
const ELEMENT_OPS = [
  { value: "focus", label: "Focus" }, { value: "select", label: "Select the text in" }, { value: "blur", label: "Unfocus" }, { value: "click", label: "Click" },
  { value: "play", label: "Play" }, { value: "pause", label: "Pause" }, { value: "toggle", label: "Play / pause" }, { value: "mute", label: "Mute / unmute" }, { value: "scrollIntoView", label: "Scroll to" },
  { value: "show", label: "Show (plays its enter animation)" }, { value: "hide", label: "Hide (plays its exit animation)" }, { value: "toggleShow", label: "Show / hide" },
];
/** Every layer (pages first), labelled with its page, for "Control a layer". */
function allLayers(project: Project): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const { node, pageId } of walkProject(project)) {
    if (node.id === project.pages.find((pg) => pg.id === pageId)?.root.id || pageId.startsWith("cmp:")) continue;
    out.push({ value: node.id, label: `${project.pages.find((pg) => pg.id === pageId)?.name ?? "Page"} · ${nodeTitle(node)}` });
  }
  return out;
}

function StepEditor({ step, project, onChange, path, actionId }: { step: Step; project: Project; onChange: Patch; path: string; actionId: string }) {
  const vars = (types?: string[]) => project.logic.state.filter((s) => !types || types.includes(s.type)).map((s) => ({ value: s.key, label: s.key }));
  const backend = useContext(BackendCtx);
  const varPick = (types?: string[], key = (step as { key?: string }).key ?? "", set: (k: string) => void = (k) => onChange({ key: k } as Partial<Step>)) => {
    // In a workflow, results are kept under any name (vars.<name>), not in the app's variables.
    if (backend) return <TextInput ariaLabel="Value name" mono value={key} onChange={set} placeholder="name" />;
    const opts = vars(types);
    return opts.length
      ? <Select ariaLabel="Variable" value={key} onChange={set} options={key && !opts.some((o) => o.value === key) ? [{ value: key, label: `${key} (missing)` }, ...opts] : opts} />
      : <span className="step__warn">No {types?.join("/") ?? ""} variables yet. Add one in Data.</span>;
  };
  const sub = (key: string, steps: Step[], label: string) => (
    <StepList steps={steps} label={label} project={project} path={`${path}.${key}`} actionId={actionId} onChange={(next, c) => onChange({ [key]: next } as Partial<Step>, c ?? false)} />
  );
  switch (step.kind) {
    case "navigate":
      return <div className="step__line"><span>Go to</span><Select ariaLabel="Page" value={step.to} onChange={(v) => onChange({ to: v })} options={project.pages.map((p) => ({ value: p.route, label: `${p.name} (${p.route})` }))} /></div>;
    case "openUrl":
      return <>
        <div className="step__line"><TextInput ariaLabel="URL" value={step.url} onChange={(v) => onChange({ url: v }, true)} mono placeholder="https://" /></div>
        <TemplateError text={step.url} />
        <div className="step__line step__line--between"><span>Open in new tab</span><Switch label="New tab" checked={!!step.newTab} onChange={(v) => onChange({ newTab: v })} /></div>
      </>;
    case "track": {
      const props = step.props ?? [];
      const setProps = (next: { key: string; value: string }[]) => onChange({ props: next }, true);
      return <>
        <div className="step__line"><span>Track</span><TextInput ariaLabel="Event name" value={step.event} onChange={(v) => onChange({ event: v.replace(/[^A-Za-z0-9_:.\- ]/g, "").slice(0, 80) }, true)} placeholder="signup" mono /></div>
        {props.map((x, i) => (
          <div key={i} className="step__line">
            <TextInput ariaLabel="Property name" value={x.key} onChange={(v) => setProps(props.map((y, j) => (j === i ? { ...y, key: v } : y)))} placeholder="plan" mono />
            <TextInput ariaLabel="Property value" value={x.value} onChange={(v) => setProps(props.map((y, j) => (j === i ? { ...y, value: v } : y)))} placeholder="'pro'" mono />
            <button type="button" className="icon-chip" aria-label="Remove property" onClick={() => setProps(props.filter((_, j) => j !== i))}><X size={13} strokeWidth={2.6} /></button>
          </div>
        ))}
        {props.length < 12 && <button type="button" className="link-btn" onClick={() => setProps([...props, { key: "", value: "" }])}><Plus size={12} strokeWidth={2.8} /> Add a detail</button>}
        <p className="step__hint">Counts in Analytics and can be an A/B test's goal. Details are formulas (event.email, item.price, 'pro'); keep them short and never personal.</p>
      </>;
    }
    case "showToast":
      return <>
        <div className="step__line"><TextInput ariaLabel="Message" value={step.message} onChange={(v) => onChange({ message: v }, true)} placeholder="Message" /></div>
        <TemplateError text={step.message} />
        <p className="step__hint">{TEMPLATE_HINT}</p>
      </>;
    case "setState": {
      const sv = project.logic.state.find((s) => s.key === step.key);
      return <>
        <div className="step__line"><span>Set</span>{varPick()}<span>to</span>
          <Segmented<"value" | "formula"> id={`set-${actionId}-${path}`} size="sm" value={step.formula ? "formula" : "value"} onChange={(m) => onChange(m === "formula" ? { formula: true, value: step.formula ? step.value : typeof step.value === "string" && step.value ? `'${step.value}'` : String(step.value ?? "") } : { formula: undefined, value: sv?.type === "number" ? Number(step.value) || 0 : sv?.type === "boolean" ? false : sv?.type === "list" ? [] : "" })}
            options={[{ value: "value", label: "Value" }, { value: "formula", label: "Formula" }]} />
        </div>
        {step.formula ? <>
          <div className="step__line"><TextInput ariaLabel="Formula" mono value={String(step.value ?? "")} onChange={(v) => onChange({ value: v }, true)} placeholder={sv?.type === "number" ? "e.g. count + 1" : "e.g. concat(event.first, ' ', event.last)"} /></div>
          <FormulaError src={String(step.value ?? "")} />
          <p className="step__hint">Formulas can use variables (count), form fields (event.email) and functions like round(), upper(), concat(), if(), sum(), now().</p>
        </> : (
          <div className="step__line">
            {sv?.type === "number" ? <Stepper value={Number(step.value ?? 0)} onChange={(v) => onChange({ value: v }, true)} min={-99999} max={99999} />
              : sv?.type === "boolean" ? <Switch label="Value" checked={!!step.value} onChange={(v) => onChange({ value: v })} />
              : sv?.type === "list" ? <span className="step__warn">Lists take a formula (or use Add to list).</span>
              : <TextInput ariaLabel="Value" value={String(step.value ?? "")} onChange={(v) => onChange({ value: v }, true)} placeholder="Value" />}
          </div>
        )}
      </>;
    }
    case "increment":
      return <div className="step__line"><span>Change</span>{varPick(["number"])}<span>by</span><Stepper value={step.by ?? 1} onChange={(v) => onChange({ by: v }, true)} min={-9999} max={9999} /></div>;
    case "toggleState":
      return <div className="step__line"><span>Flip</span>{varPick(["boolean"])}</div>;
    case "appendItem":
      return <div className="step__line"><span>Add the tapped item to</span>{varPick(["list"])}</div>;
    case "addItem": {
      const sv = project.logic.state.find((v) => v.key === step.key);
      const record = !!sv && (sv.item ?? "object") === "object";
      const fieldVal = (k: string) => step.fields?.find((f) => f.key === k)?.value ?? "";
      const setFieldVal = (k: string, v: string) => onChange({ fields: [...(step.fields ?? []).filter((f) => f.key !== k), { key: k, value: v }] }, true);
      return <>
        <div className="step__line"><span>Add to</span>{varPick(["list"], step.key, (k) => onChange({ key: k, fields: [], value: "''" }))}
          <Segmented<"end" | "start"> id={`add-${actionId}-${path}`} size="sm" value={step.at ?? "end"} onChange={(v) => onChange({ at: v })} options={[{ value: "end", label: "At the end" }, { value: "start", label: "At the top" }]} />
        </div>
        {record ? (sv?.fields ?? []).map((f) => (
          <div key={f.key} className="step__line step__line--field"><span className="mono">{f.label ?? f.key}</span>
            <TextInput ariaLabel={`New item ${f.key}`} mono value={fieldVal(f.key)} onChange={(v) => setFieldVal(f.key, v)} placeholder={f.type === "number" ? "0" : f.type === "boolean" ? "false" : "'text' or event.title"} />
          </div>
        )) : <div className="step__line"><span>Value</span><TextInput ariaLabel="New item" mono value={step.value ?? ""} onChange={(v) => onChange({ value: v }, true)} placeholder="'text' or event.title" /></div>}
        {record && !(sv?.fields ?? []).length && <span className="step__warn">This list has no fields yet. Add some in Data.</span>}
        {(record ? (sv?.fields ?? []).map((f) => fieldVal(f.key)) : [step.value ?? ""]).filter(Boolean).map((src, i) => <FormulaError key={i} src={src} />)}
        <p className="step__hint">{LIST_HINT}</p>
      </>;
    }
    case "removeItem":
      return <>
        <div className="step__line"><span>Remove from</span>{varPick(["list"])}<span>item</span><TextInput ariaLabel="Item number" mono value={step.index} onChange={(v) => onChange({ index: v }, true)} placeholder="index" /></div>
        <FormulaError src={step.index || "index"} />
        <p className="step__hint">“index” is the row the button sits in (inside a repeater). Use 0 for the first item, or a formula like len(todos) - 1.</p>
      </>;
    case "updateItem": {
      const sv = project.logic.state.find((v) => v.key === step.key);
      const record = !!sv && (sv.item ?? "object") === "object";
      return <>
        <div className="step__line"><span>Change</span>{varPick(["list"], step.key, (k) => { const nv = project.logic.state.find((v) => v.key === k); onChange({ key: k, field: nv && (nv.item ?? "object") === "object" ? nv.fields?.[0]?.key : undefined }); })}<span>item</span>
          <TextInput ariaLabel="Item number" mono value={step.index} onChange={(v) => onChange({ index: v }, true)} placeholder="index" />
        </div>
        <div className="step__line">
          {record && <><span>field</span><Select ariaLabel="Field" value={step.field ?? ""} onChange={(v) => onChange({ field: v || undefined })} options={(sv?.fields ?? []).map((f) => ({ value: f.key, label: f.label ?? f.key }))} /></>}
          <span>to</span><TextInput ariaLabel="New value" mono value={step.value} onChange={(v) => onChange({ value: v }, true)} placeholder={record ? "e.g. !item.done" : "e.g. upper(item)"} />
        </div>
        <FormulaError src={step.index || "index"} />
        <FormulaError src={step.value || "''"} />
        <p className="step__hint">{LIST_HINT}</p>
      </>;
    }
    case "element": {
      const layers = allLayers(project);
      return <>
        <div className="step__line"><Select ariaLabel="Layer action" value={step.op} onChange={(v) => onChange({ op: v as typeof step.op })} options={ELEMENT_OPS} />
          <Select ariaLabel="Layer" value={step.target} onChange={(v) => onChange({ target: v })} options={[{ value: "", label: layers.length ? "Pick a layer…" : "No layers yet" }, ...layers]} />
        </div>
        <p className="step__hint">Focus or select a field (search boxes, forms), click a layer, play / pause a video or audio, or smooth-scroll to it.</p>
      </>;
    }
    case "runAction": {
      const others = project.logic.actions.filter((a) => a.id !== actionId);
      return <>
        <div className="step__line"><span>Run</span><Select ariaLabel="Action to run" value={step.action} onChange={(v) => onChange({ action: v })} options={[{ value: "", label: others.length ? "Pick an action…" : "Make another action first" }, ...others.map((a) => ({ value: a.id, label: a.name }))]} /></div>
        <div className="step__line"><span>with</span><TextInput ariaLabel="Action input" mono value={step.input ?? ""} onChange={(v) => onChange({ input: v || undefined }, true)} placeholder="Optional formula, e.g. item or event.email" /></div>
        {!!step.input?.trim() && <FormulaError src={step.input} />}
        <p className="step__hint">Reuse logic: the other action runs right here (and its steps read the value you pass as event). Inside a repeater it gets the same row.</p>
      </>;
    }
    case "setField": {
      const sv = project.logic.state.find((v) => v.key === step.key);
      return <>
        <div className="step__line"><span>Set</span>{varPick(["object"], step.key, (k) => onChange({ key: k, field: project.logic.state.find((v) => v.key === k)?.fields?.[0]?.key ?? "" }))}
          <Select ariaLabel="Field" value={step.field} onChange={(v) => onChange({ field: v })} options={(sv?.fields ?? []).map((f) => ({ value: f.key, label: f.label ?? f.key }))} />
          <span>to</span><TextInput ariaLabel="New value" mono value={step.value} onChange={(v) => onChange({ value: v }, true)} placeholder="'Ada' or event.name" />
        </div>
        <FormulaError src={step.value || "''"} />
      </>;
    }
    case "clearState":
      return <div className="step__line"><span>Reset</span>{varPick()}</div>;
    case "submitForm":
      return <div className="step__line"><TextInput ariaLabel="Webhook URL" value={step.endpoint ?? ""} onChange={(v) => onChange({ endpoint: v || undefined }, true)} mono placeholder="Webhook URL (optional)" /></div>;
    case "if":
      return <>
        <RulesEditor id={`if-${actionId}-${path}`} rules={step.rules} match={step.match ?? "all"} sources={actionSources(project)} empty="No rules: Then always runs."
          onChange={(rules, match, c) => onChange({ rules, match }, c)} />
        {sub("then", step.then, "Then")}
        {sub("else", step.else, "Otherwise")}
      </>;
    case "wait":
      return <div className="step__line"><span>Wait</span><Stepper value={Number(step.ms) || 0} onChange={(v) => onChange({ ms: v }, true)} min={0} max={600000} step={250} /><span>ms ({((Number(step.ms) || 0) / 1000).toFixed(2).replace(/\.?0+$/, "")} s)</span></div>;
    case "repeat":
      return <>
        <div className="step__line"><span>Repeat</span><TextInput ariaLabel="Times" mono value={String(step.times)} onChange={(v) => onChange({ times: v }, true)} placeholder="3 or a formula" /><span>times</span></div>
        {!/^\s*\d+\s*$/.test(String(step.times)) && <FormulaError src={String(step.times)} />}
        {sub("steps", step.steps, "Each time")}
      </>;
    // ---- v1.1k device features ----
    case "takePhoto":
      return <>
        <div className="step__line"><span>From</span>
          <Segmented<"camera" | "library"> id={`photo-src-${actionId}-${path}`} size="sm" value={step.source ?? "camera"} onChange={(v) => onChange({ source: v })} options={[{ value: "camera", label: "Camera" }, { value: "library", label: "Photo library" }]} />
        </div>
        <div className="step__line"><span>Keep it in</span>{varPick(["string"], step.key, (k) => onChange({ key: k }))}</div>
        <p className="step__hint">Show it with an Image bound to that variable. Phones ask for the camera or photos the first time; cancelling changes nothing.</p>
        {sub("onError", step.onError ?? [], "If it fails")}
      </>;
    case "getLocation":
      return <>
        <div className="step__line"><span>Into</span>{varPick(["object"], step.key, (k) => onChange({ key: k }))}</div>
        <p className="step__hint">Fills lat, lng and accuracy (meters), e.g. {"{state.place.lat}"}. People are asked once; it only works while the app is open.</p>
        {sub("onError", step.onError ?? [], "If it fails")}
      </>;
    case "haptic":
      return <div className="step__line"><span>Feel</span>
        <Select ariaLabel="Haptic style" value={step.style} onChange={(v) => onChange({ style: v as typeof step.style })} options={HAPTIC_STYLES.map((h) => ({ value: h.id, label: h.label }))} />
      </div>;
    case "biometric":
      return <>
        <div className="step__line"><TextInput ariaLabel="Why you're asking" value={step.reason} onChange={(v) => onChange({ reason: v }, true)} placeholder="e.g. Unlock your notes" /></div>
        <p className="step__hint">Face ID, Touch ID or fingerprint (or the passcode). On the website: the computer's own check (Touch ID, Windows Hello) where available.</p>
        {sub("then", step.then, "When it's them")}
        {sub("else", step.else, "Otherwise")}
      </>;
    case "sendNotification":
      return <>
        <div className="step__line"><TextInput ariaLabel="Notification title" value={step.title} onChange={(v) => onChange({ title: v }, true)} placeholder="Title" /></div>
        <div className="step__line"><TextInput ariaLabel="Notification text" value={step.body ?? ""} onChange={(v) => onChange({ body: v }, true)} placeholder="Text (optional, formulas in {braces})" /></div>
        <div className="step__line"><span>After</span><TextInput ariaLabel="Delay in seconds" mono value={step.delay ?? "0"} onChange={(v) => onChange({ delay: v }, true)} placeholder="0" /><span>seconds</span></div>
        <TemplateError text={`${step.title} ${step.body ?? ""}`} />
        <p className="step__hint">Shows on this device, even if the app is closed by then (phones). Push messages from your server come next.</p>
      </>;
    case "share":
      return <>
        <div className="step__line"><TextInput ariaLabel="Share text" value={step.text ?? ""} onChange={(v) => onChange({ text: v }, true)} placeholder="e.g. Check out {item.name}" /></div>
        <div className="step__line"><TextInput ariaLabel="Share link" mono value={step.url ?? ""} onChange={(v) => onChange({ url: v }, true)} placeholder="https://… (optional)" /></div>
        <TemplateError text={`${step.text ?? ""} ${step.url ?? ""}`} />
        <p className="step__hint">Opens the share sheet (Messages, WhatsApp, Mail…). Browsers without one copy the link instead.</p>
      </>;
    case "enablePush":
      return <>
        <div className="step__line"><span>Topics</span><TextInput ariaLabel="Push topics" mono value={step.topics ?? ""} onChange={(v) => onChange({ topics: v }, true)} placeholder={(project.push?.topics ?? []).map((t) => t.id).join(", ") || "optional, e.g. deals"} /></div>
        <TemplateError text={step.topics ?? ""} />
        <p className="step__hint">Asks for notifications and signs this phone or browser up (plus any topics, comma-separated). If they say no, the action stops here. Browsers only ask after a tap; send pushes from Settings → Push notifications.</p>
        {sub("onError", step.onError ?? [], "If they say no")}
      </>;
    case "disablePush":
      return <p className="step__hint">This device stops getting push notifications (it can turn them on again with Enable push).</p>;
    case "runFlow": {
      const fs = flowsOf(project).filter((f) => backend || f.trigger.kind === "call" || (f.trigger.kind === "webhook" && !f.trigger.key));
      const map = step.map ?? [];
      if (!fs.length) return <span className="step__warn">Make a backend workflow that's "called by the app" first (Logic → Backend workflows).</span>;
      return <>
        <div className="step__line"><span>Run</span>
          <Select ariaLabel="Workflow" value={step.flow} onChange={(v) => onChange({ flow: v })} options={[...(fs.some((f) => f.id === step.flow) ? [] : [{ value: step.flow, label: "Pick a workflow" }]), ...fs.map((f) => ({ value: f.id, label: f.name }))]} />
        </div>
        <div className="step__line"><span>Send</span><TextInput ariaLabel="Workflow input" mono value={step.input ?? ""} onChange={(v) => onChange({ input: v }, true)} placeholder="blank = the event, or e.g. { email: field.email }" /></div>
        <FormulaError src={step.input ?? ""} />
        <div className="kv">
          <span className="kv__title">Save from its reply</span>
          {map.map((m, i) => (
            <div key={i} className="kv__row">
              <TextInput ariaLabel={`Reply path ${i + 1}`} mono value={m.path} onChange={(v) => onChange({ map: map.map((x, j) => (j === i ? { ...x, path: v } : x)) }, true)} placeholder="field (blank = the whole reply)" />
              <span className="kv__arrow">→</span>
              {varPick(undefined, m.key, (k) => onChange({ map: map.map((x, j) => (j === i ? { ...x, key: k } : x)) }))}
              <button type="button" className="rule__x" aria-label="Remove mapping" onClick={() => onChange({ map: map.filter((_, j) => j !== i) })}><X size={14} strokeWidth={2.6} /></button>
            </div>
          ))}
          <button type="button" className="rules__add" disabled={!backend && !project.logic.state.length} onClick={() => onChange({ map: [...map, { path: "", key: backend ? "" : project.logic.state[0]?.key ?? "" }] })}><Plus size={14} strokeWidth={2.8} /> Save a value</button>
        </div>
        <p className="step__hint">Runs on your app's server, so its keys and secrets never reach the page. In Preview it runs right here.</p>
        {sub("onError", step.onError ?? [], "If it fails")}
      </>;
    }
    case "flowSet":
      return <>
        <div className="step__line"><span>Keep</span><TextInput ariaLabel="Value name" mono value={step.name} onChange={(v) => onChange({ name: v.replace(/[^A-Za-z0-9_]/g, "") }, true)} placeholder="total" /><span>=</span><TextInput ariaLabel="Value formula" mono value={step.value} onChange={(v) => onChange({ value: v }, true)} placeholder="event.amount * 2" /></div>
        <FormulaError src={step.value} />
        <p className="step__hint">Later steps read it as {step.name || "name"} (or vars.{step.name || "name"}).</p>
      </>;
    case "sendEmail":
      return <>
        <div className="step__line"><span>To</span><TextInput ariaLabel="Email to" value={step.to} onChange={(v) => onChange({ to: v }, true)} placeholder="{event.email} or you@example.com" /></div>
        <div className="step__line"><span>Subject</span><TextInput ariaLabel="Email subject" value={step.subject} onChange={(v) => onChange({ subject: v }, true)} placeholder="Thanks, {event.name}!" /></div>
        <TextInput ariaLabel="Email body" multiline rows={4} value={step.body} onChange={(v) => onChange({ body: v }, true)} placeholder="Hi {event.name}, …" />
        <TemplateError text={`${step.to}${step.subject}${step.body}`} />
        <p className="step__hint">Sent with Settings → Email (Gmail / Outlook one-click, or Resend, SendGrid…). Test runs never send.</p>
      </>;
    case "sendPush":
      return <>
        <div className="step__line"><span>Title</span><TextInput ariaLabel="Push title" value={step.title} onChange={(v) => onChange({ title: v }, true)} placeholder="Your order shipped" /></div>
        <div className="step__line"><span>Text</span><TextInput ariaLabel="Push text" value={step.body ?? ""} onChange={(v) => onChange({ body: v }, true)} placeholder="optional" /></div>
        <div className="step__line"><span>To</span><TextInput ariaLabel="Push topic" mono value={step.topic ?? ""} onChange={(v) => onChange({ topic: v }, true)} placeholder="topic (blank = everyone)" /><span>or</span><TextInput ariaLabel="Push email" value={step.email ?? ""} onChange={(v) => onChange({ email: v }, true)} placeholder="{event.email}" /></div>
        <div className="step__line"><span>Opens</span><TextInput ariaLabel="Push page" mono value={step.url ?? ""} onChange={(v) => onChange({ url: v }, true)} placeholder="/orders" /></div>
        {!project.push?.enabled && <p className="step__hint step__hint--bad">Turn on Settings → Push notifications first.</p>}
      </>;
    case "respond":
      return <>
        <div className="step__line"><span>Status</span><TextInput ariaLabel="Reply status" mono value={step.status ?? "200"} onChange={(v) => onChange({ status: v }, true)} placeholder="200" /><span className="trigger__rep"><Switch label="JSON" checked={!!step.json} onChange={(v) => onChange({ json: v || undefined })} />JSON</span></div>
        <TextInput ariaLabel="Reply body" multiline mono rows={3} value={step.body} onChange={(v) => onChange({ body: v }, true)} placeholder={step.json ? '{"ok": true, "total": "{total}"}' : "Thanks!"} />
        <p className="step__hint">{step.json ? 'In JSON, "{formula}" alone keeps its type (numbers, lists); inside text it becomes text.' : TEMPLATE_HINT} The first Reply is the answer; later steps still run.</p>
      </>;
    case "log":
      return <>
        <div className="step__line"><TextInput ariaLabel="Log line" value={step.message} onChange={(v) => onChange({ message: v }, true)} placeholder="Got {event.type}" /></div>
        <p className="step__hint">Shows in test runs here and in the server's log once published.</p>
      </>;
    case "dbLoad": case "dbAdd": case "dbUpdate": case "dbDelete": {
      const cols = project.data.collections;
      const col = cols.find((c) => c.id === step.collection);
      const colPick = <Select ariaLabel="Collection" value={step.collection} onChange={(v) => onChange({ collection: v } as Partial<Step>)} options={[{ value: "", label: "Pick a collection" }, ...cols.map((c) => ({ value: c.id, label: `${c.name}${c.storage === "wren" ? "" : " (not live yet)"}` }))]} />;
      const fieldOpts = [{ value: "", label: "Field" }, ...(col?.fields ?? []).map((f) => ({ value: f.key, label: f.label || f.key }))];
      const rows = (list: { key: string; value: string }[], set: (l: { key: string; value: string }[]) => void, what: string) => (
        <div className="kv">
          {list.map((x, i) => (
            <div className="kv__row" key={i}>
              <Select ariaLabel={`${what} ${i + 1} field`} value={x.key} onChange={(v) => set(list.map((y, j) => (j === i ? { ...y, key: v } : y)))} options={fieldOpts} />
              <TextInput ariaLabel={`${what} ${i + 1} value`} mono value={x.value} placeholder="'text' or state.title" onChange={(v) => set(list.map((y, j) => (j === i ? { ...y, value: v } : y)))} />
              <button type="button" className="icon-btn" title="Remove" onClick={() => set(list.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>
          ))}
          <Button kind="plain" size="sm" icon={<Plus size={13} />} onClick={() => set([...list, { key: col?.fields.find((f) => !list.some((y) => y.key === f.key))?.key ?? "", value: "" }])}>Add field</Button>
        </div>
      );
      const warn = !col ? null : col.storage !== "wren" ? <span className="step__warn">"{col.name}" is stored locally. Enable JXCode Database in Data to use it here.</span> : !project.data.database?.id ? <span className="step__warn">Set up JXCode Database for this project in Data.</span> : null;
      const fail = <p className="step__hint">Who may do this is checked on the server with the collection's rules. Preview runs as you (the owner).</p>;
      if (step.kind === "dbLoad") {
        const where = step.where ?? [];
        return <>
          <div className="step__line"><span>From</span>{colPick}<span>into</span>{varPick(["list"], step.key, (k) => onChange({ key: k } as Partial<Step>))}</div>
          {warn}
          <div className="kv__row"><span>Only the person's own records</span><Switch label="Mine" checked={!!step.mine} onChange={(v) => onChange({ mine: v || undefined } as Partial<Step>)} /></div>
          <div className="step__line"><span>Where</span></div>
          {rows(where.map((w) => ({ key: w.field, value: w.value })), (l) => onChange({ where: l.length ? l.map((x) => ({ field: x.key, value: x.value })) : undefined } as Partial<Step>), "Where")}
          <div className="step__line"><span>Search</span><TextInput ariaLabel="Search text" mono value={step.search ?? ""} placeholder="state.query (optional)" onChange={(v) => onChange({ search: v || undefined } as Partial<Step>, true)} /></div>
          <div className="step__line"><span>Sort by</span><Select ariaLabel="Sort by" value={step.sort ?? ""} onChange={(v) => onChange({ sort: v || undefined } as Partial<Step>)} options={[{ value: "", label: "Newest first" }, { value: "_created", label: "Date added" }, { value: "_updated", label: "Last changed" }, ...(col?.fields ?? []).map((f) => ({ value: f.key, label: f.label || f.key }))]} />
            <Select ariaLabel="Sort direction" value={step.dir ?? "desc"} onChange={(v) => onChange({ dir: v as "asc" | "desc" } as Partial<Step>)} options={[{ value: "desc", label: "↓" }, { value: "asc", label: "↑" }]} /></div>
          <div className="step__line"><span>At most</span><TextInput ariaLabel="Limit" mono value={String(step.limit ?? 100)} onChange={(v) => onChange({ limit: Math.max(1, Math.min(500, Number(v) || 100)) } as Partial<Step>, true)} /></div>
          {fail}
        </>;
      }
      if (step.kind === "dbAdd") return <>
        <div className="step__line"><span>Add to</span>{colPick}</div>
        {warn}
        {rows(step.fields, (l) => onChange({ fields: l } as Partial<Step>), "Field")}
        <div className="step__line"><span>Keep the new record in</span>{varPick(["object"], step.key ?? "", (k) => onChange({ key: k || undefined } as Partial<Step>))}</div>
        {fail}
      </>;
      return <>
        <div className="step__line"><span>{step.kind === "dbUpdate" ? "Change in" : "Delete from"}</span>{colPick}</div>
        {warn}
        <div className="step__line"><span>Record</span><TextInput ariaLabel="Record id" mono value={step.id} placeholder="item.id" onChange={(v) => onChange({ id: v } as Partial<Step>, true)} /></div>
        {step.kind === "dbUpdate" && rows(step.fields, (l) => onChange({ fields: l } as Partial<Step>), "Field")}
        {fail}
      </>;
    }
    case "loadOrders":
      if (!project.store?.enabled) return <span className="step__warn">Turn the store on first (Store in the top bar).</span>;
      return <>
        <div className="step__line"><span>Orders into</span>{varPick(["list"], step.key, (k) => onChange({ key: k }))}</div>
        <p className="step__hint">{project.auth?.backend === "supabase" && project.auth.enabled ? "Only the signed-in buyer's orders (row-level security). Each row has date, items, totalText, status. Preview uses your test orders." : "Needs Supabase sign-in (Users) and supabase/wren-store.sql from the export."}</p>
      </>;
    case "addToCart": case "updateCart": case "clearCart": case "applyCoupon": case "setShipping": case "checkout": {
      if (!project.store?.enabled) return <span className="step__warn">Turn the store on first (Store in the top bar).</span>;
      const f = (key: string, label: string, ph: string) => (
        <div className="kv__row" key={key}><code className="mono kv__param">{label}</code>
          <TextInput ariaLabel={`Store ${key}`} mono value={String((step as Record<string, unknown>)[key] ?? "")} placeholder={ph} onChange={(v) => onChange({ [key]: v } as Partial<Step>, true)} /></div>
      );
      const hint = (t: string) => <p className="step__hint">{t}</p>;
      switch (step.kind) {
        case "addToCart": {
          const prods = project.store.products;
          const lit = /^'(.*)'$/.exec(step.product.trim())?.[1];
          return <>
            <div className="step__line"><span>Add</span><Select ariaLabel="Product" value={lit && prods.some((x) => x.id === lit) ? lit : "__f"} onChange={(v) => onChange({ product: v === "__f" ? "event.id" : `'${v}'` })} options={[{ value: "__f", label: "The tapped product (formula)" }, ...prods.map((x) => ({ value: x.id, label: x.name }))]} /></div>
            <div className="kv">{(!lit || !prods.some((x) => x.id === lit)) && f("product", "product", "event.id")}{f("variant", "option", "'M' or event.size")}{f("qty", "how many", "1")}</div>
            {hint("Same product + option again adds to the same line. Stock and options are checked as you go: problems land in order.message.")}
          </>;
        }
        case "updateCart": return <><div className="kv">{f("line", "line", "index")}{f("qty", "how many", "item.qty + 1")}</div>{hint("Use it on − / + buttons inside the cart repeater. 0 removes the line.")}</>;
        case "clearCart": return <>
          <div className="step__line"><span>Empty the cart</span></div>
          <div className="kv__row"><span>On the thank-you page (confirm payment first)</span><Switch label="Finish order" checked={!!step.finish} onChange={(v) => onChange({ finish: v || undefined })} /></div>
        </>;
        case "applyCoupon": return <><div className="kv">{f("code", "code", "event.coupon or 'WELCOME10'")}</div>{hint("Blank removes the coupon. The result shows in order.message and order.discountText.")}</>;
        case "setShipping": return <><div className="kv">{f("country", "country", "'IN' or event.country")}{f("region", "region", "event.state (optional)")}{f("rate", "shipping option", "event.rate (optional)")}</div>{hint("Tax + shipping follow the buyer's country. Options are in order.shippingOptions.")}</>;
        case "checkout": {
          const pays = project.store.payments;
          return <>
            <div className="step__line"><span>Pay with</span><Select ariaLabel="Payment provider" value={step.provider ?? ""} onChange={(v) => onChange({ provider: (v || undefined) as "stripe" | "razorpay" | "paypal" | undefined })} options={[{ value: "", label: pays[0] ? `First switched on (${pays[0]})` : "Switch one on in Store" }, ...pays.map((x) => ({ value: x, label: x[0]!.toUpperCase() + x.slice(1) }))]} /></div>
            <div className="kv">{f("email", "email", "event.email (optional)")}</div>
            {hint("Your server reprices the cart, then Stripe Checkout or PayPal opens, or the Razorpay window. Preview places a test order instead.")}
            {sub("onError", step.onError ?? [], "If it fails")}
          </>;
        }
      }
      return null;
    }
    case "mcpTool": {
      const servers = mcpConnections(project);
      if (!servers.length) return <span className="step__warn">Add an MCP server in Integrations first, then load its tools.</span>;
      const conn = connectionById(project, step.connection);
      const tools = conn?.mcp?.tools ?? [];
      const tool = toolOf(conn, step.tool);
      const args = step.args ?? [];
      const map = step.map ?? [];
      const setArg = (key: string, v: string) => onChange({ args: [...(tool?.params ?? []).map((q) => ({ key: q.key, value: q.key === key ? v : args.find((y) => y.key === q.key)?.value ?? "" })).filter((x) => x.value !== "" || x.key === key)] }, true);
      return <>
        <div className="step__line">
          <span>Use</span>
          <Select ariaLabel="MCP server" value={step.connection} onChange={(v) => { const t = connectionById(project, v)?.mcp?.tools[0]; onChange({ connection: v, tool: t?.name ?? "", args: [] }); }} options={[...(conn ? [] : [{ value: step.connection, label: "Pick a server" }]), ...servers.map((c) => ({ value: c.id, label: connectionName(c) }))]} />
          <Select ariaLabel="MCP tool" value={step.tool} onChange={(v) => onChange({ tool: v, args: [] })} options={[...(tool ? [] : [{ value: step.tool, label: tools.length ? "Pick a tool" : "Load tools in Integrations" }]), ...tools.map((t) => ({ value: t.name, label: toolLabel(t) }))]} />
        </div>
        {tool?.description && <p className="step__hint">{tool.description.length > 180 ? `${tool.description.slice(0, 180)}…` : tool.description}</p>}
        {tool?.destructive && <p className="step__hint step__hint--bad">This tool can delete things. Exported apps only allow the tools your steps use.</p>}
        {tool && tool.params.length > 0 && <div className="kv">
          <span className="kv__title">Fill in</span>
          {tool.params.map((x) => (
            <div key={x.key} className="kv__row">
              <code className="mono kv__param" title={x.description}>{x.key}{x.required ? " *" : ""}</code>
              <TextInput ariaLabel={`Tool input ${x.key}`} mono value={args.find((y) => y.key === x.key)?.value ?? ""} placeholder={x.enum ? `'${x.enum[0]}'` : x.type === "number" || x.type === "integer" ? "2 or count * 2" : x.type === "boolean" ? "true" : x.type === "array" ? "'a, b' or a list variable" : x.type === "object" ? "an object variable" : "'text' or a variable"} onChange={(v) => setArg(x.key, v)} />
            </div>
          ))}
          <p className="step__hint">Formulas: 'text' in quotes, numbers, variables, event.field from a form, item.field inside a list.</p>
        </div>}
        <div className="kv">
          <span className="kv__title">Save from the result</span>
          {map.map((m, i) => (
            <div key={i} className="kv__row">
              <TextInput ariaLabel={`Result path ${i + 1}`} mono value={m.path} onChange={(v) => onChange({ map: map.map((x, j) => (j === i ? { ...x, path: v } : x)) }, true)} placeholder="id or items (blank = whole result)" />
              <span className="kv__arrow">→</span>
              {varPick(undefined, m.key, (k) => onChange({ map: map.map((x, j) => (j === i ? { ...x, key: k } : x)) }))}
              <button type="button" className="rule__x" aria-label="Remove mapping" onClick={() => onChange({ map: map.filter((_, j) => j !== i) })}><X size={14} strokeWidth={2.6} /></button>
            </div>
          ))}
          <button type="button" className="rules__add" disabled={!backend && !project.logic.state.length} onClick={() => onChange({ map: [...map, { path: "", key: project.logic.state[0]?.key ?? "" }] })}><Plus size={14} strokeWidth={2.8} /> {project.logic.state.length ? "Save a value" : "Add a variable first (Data)"}</button>
        </div>
        {sub("onError", step.onError ?? [], "If it fails")}
      </>;
    }
    case "apiRequest": {
      const headers = step.headers ?? [];
      const map = step.map ?? [];
      const hasBody = step.method !== "GET" && step.method !== "DELETE";
      const conns = apiConnections(project);
      const savedOpts = conns.flatMap((c) => c.api!.endpoints.map((e) => ({ value: `${c.id}::${e.id}`, label: `${connectionName(c)} › ${e.name}` })));
      const conn = step.connection ? connectionById(project, step.connection) : undefined;
      const ep = endpointById(conn, step.endpoint);
      const inputs = step.inputs ?? [];
      const picker = (savedOpts.length > 0 || !!step.connection) && (
        <div className="step__line">
          <span>Request</span>
          <Select ariaLabel="Saved request" value={step.connection ? `${step.connection}::${step.endpoint ?? ""}` : ""} onChange={(v) => {
            if (!v) { onChange({ connection: undefined, endpoint: undefined, inputs: undefined }); return; }
            const [cid, eid] = v.split("::");
            const e = endpointById(connectionById(project, cid), eid);
            onChange({ connection: cid, endpoint: eid, inputs: (e?.params ?? []).map((x) => ({ key: x.key, value: inputs.find((y) => y.key === x.key)?.value ?? "" })), method: (e?.method ?? step.method) as HttpMethod });
          }} options={[{ value: "", label: "Custom URL" }, ...savedOpts, ...(step.connection && !ep ? [{ value: `${step.connection}::${step.endpoint ?? ""}`, label: "(removed request)" }] : [])]} />
        </div>
      );
      if (step.connection) return <>
        {picker}
        {conn && ep ? <p className="step__hint">{connectionName(conn)} handles the address{conn.api!.auth !== "none" ? " and the sign-in (secrets stay on the server in your exported app)" : ""}.</p> : <p className="step__hint step__hint--bad">That saved request was removed: pick another one.</p>}
        {ep && ep.params.length > 0 && <div className="kv">
          <span className="kv__title">Fill in</span>
          {ep.params.map((x) => (
            <div key={x.key} className="kv__row">
              <code className="mono kv__param">{`{${x.key}}`}{x.required ? " *" : ""}</code>
              <TextInput ariaLabel={`Input ${x.key}`} mono value={inputs.find((y) => y.key === x.key)?.value ?? ""} placeholder={x.type === "number" ? "2 or count * 2" : "'text' or event.query"} onChange={(v) => onChange({ inputs: [...ep.params.map((q) => ({ key: q.key, value: q.key === x.key ? v : inputs.find((y) => y.key === q.key)?.value ?? "" }))] }, true)} />
            </div>
          ))}
          <p className="step__hint">Formulas: 'text' in quotes, numbers, variables, event.field from a form, item.field inside a list.</p>
        </div>}
        <div className="kv">
          <span className="kv__title">Save from the reply</span>
          {map.map((m, i) => (
            <div key={i} className="kv__row">
              <TextInput ariaLabel={`Reply path ${i + 1}`} mono value={m.path} onChange={(v) => onChange({ map: map.map((x, j) => (j === i ? { ...x, path: v } : x)) }, true)} placeholder={ep?.itemsPath || "data.items (blank = whole reply)"} />
              <span className="kv__arrow">→</span>
              {varPick(undefined, m.key, (k) => onChange({ map: map.map((x, j) => (j === i ? { ...x, key: k } : x)) }))}
              <button type="button" className="rule__x" aria-label="Remove mapping" onClick={() => onChange({ map: map.filter((_, j) => j !== i) })}><X size={14} strokeWidth={2.6} /></button>
            </div>
          ))}
          <button type="button" className="rules__add" disabled={!backend && !project.logic.state.length} onClick={() => onChange({ map: [...map, { path: ep?.itemsPath ?? "", key: project.logic.state[0]?.key ?? "" }] })}><Plus size={14} strokeWidth={2.8} /> {project.logic.state.length ? "Save a value" : "Add a variable first (Data)"}</button>
        </div>
        {sub("onError", step.onError ?? [], "If it fails")}
      </>;
      return <>
        {picker}
        <div className="step__line">
          <Select ariaLabel="Method" value={step.method} onChange={(v) => onChange({ method: v as HttpMethod })} options={METHODS.map((m) => ({ value: m, label: m }))} />
          <TextInput ariaLabel="Request URL" mono value={step.url} onChange={(v) => onChange({ url: v }, true)} placeholder="https://api.example.com/items?q={event.query}" />
        </div>
        <TemplateError text={step.url} />
        {hasBody && <>
          <div className="step__line step__line--stack"><span>Body (JSON)</span><TextInput ariaLabel="Request body" mono multiline rows={3} value={step.body ?? ""} onChange={(v) => onChange({ body: v || undefined }, true)} placeholder={'{"email": "{event.email}"}'} /></div>
          <TemplateError text={step.body ?? ""} />
        </>}
        <div className="kv">
          <span className="kv__title">Headers</span>
          {headers.map((h, i) => (
            <div key={i} className="kv__row">
              <TextInput ariaLabel={`Header ${i + 1} name`} mono value={h.key} onChange={(v) => onChange({ headers: headers.map((x, j) => (j === i ? { ...x, key: v } : x)) }, true)} placeholder="Authorization" />
              <TextInput ariaLabel={`Header ${i + 1} value`} mono value={h.value} onChange={(v) => onChange({ headers: headers.map((x, j) => (j === i ? { ...x, value: v } : x)) }, true)} placeholder="Bearer …" />
              <button type="button" className="rule__x" aria-label="Remove header" onClick={() => onChange({ headers: headers.filter((_, j) => j !== i) })}><X size={14} strokeWidth={2.6} /></button>
            </div>
          ))}
          <button type="button" className="rules__add" onClick={() => onChange({ headers: [...headers, { key: "", value: "" }] })}><Plus size={14} strokeWidth={2.8} /> Add header</button>
        </div>
        <div className="kv">
          <span className="kv__title">Save from the reply</span>
          {map.map((m, i) => (
            <div key={i} className="kv__row">
              <TextInput ariaLabel={`Reply path ${i + 1}`} mono value={m.path} onChange={(v) => onChange({ map: map.map((x, j) => (j === i ? { ...x, path: v } : x)) }, true)} placeholder="data.items (blank = whole reply)" />
              <span className="kv__arrow">→</span>
              {varPick(undefined, m.key, (k) => onChange({ map: map.map((x, j) => (j === i ? { ...x, key: k } : x)) }))}
              <button type="button" className="rule__x" aria-label="Remove mapping" onClick={() => onChange({ map: map.filter((_, j) => j !== i) })}><X size={14} strokeWidth={2.6} /></button>
            </div>
          ))}
          <button type="button" className="rules__add" disabled={!backend && !project.logic.state.length} onClick={() => onChange({ map: [...map, { path: "", key: project.logic.state[0]?.key ?? "" }] })}><Plus size={14} strokeWidth={2.8} /> {project.logic.state.length ? "Save a value" : "Add a variable in Data to save values"}</button>
        </div>
        {sub("onError", step.onError ?? [], "If it fails")}
        {!(step.onError ?? []).length && <p className="step__hint">No fail steps: people see "Something went wrong" if the call fails.</p>}
      </>;
    }
    case "openModal": {
      const ms = modalsOf(project);
      return ms.length
        ? <div className="step__line"><span>Open</span><Select ariaLabel="Modal" value={step.modal} onChange={(v) => onChange({ modal: v })} options={[...(step.modal && !ms.some((m) => m.id === step.modal) ? [{ value: step.modal, label: "(deleted modal)" }] : []), ...ms.map((m) => ({ value: m.id, label: `${m.name} · ${m.page}` }))]} /></div>
        : <span className="step__warn">No modals yet. Add a Modal layer from the library.</span>;
    }
    case "closeModal": {
      const ms = modalsOf(project);
      return <div className="step__line"><span>Close</span><Select ariaLabel="Modal" value={step.modal ?? ""} onChange={(v) => onChange({ modal: v || undefined })} options={[{ value: "", label: "Whichever is open" }, ...ms.map((m) => ({ value: m.id, label: `${m.name} · ${m.page}` }))]} /></div>;
    }
    case "emitEvent": {
      const evs = (project.components ?? []).flatMap((c) => (c.events ?? []).map((e) => ({ value: e.key, label: `${c.name} · ${e.label}` })));
      if (!evs.length) return <span className="step__warn">Add an event to a component first (edit the component, then Events).</span>;
      return <>
        <div className="step__line"><span>Fire</span><Select ariaLabel="Component event" value={step.event} onChange={(v) => onChange({ event: v })} options={[...(evs.some((e) => e.value === step.event) ? [] : [{ value: step.event, label: "Pick an event" }]), ...evs]} /></div>
        <p className="step__hint">Runs whatever each copy of the component wired to this event. Use it in actions started inside the component.</p>
      </>;
    }
    case "playAnimation": {
      const anims = project.motion?.animations ?? [];
      const pageName = (id: string) => project.pages.find((pg) => pg.id === id)?.name ?? "Component";
      const roots = new Set([...project.pages.map((pg) => pg.root.id), ...(project.components ?? []).map((c) => c.root.id)]);
      const layers = [...walkProject(project)].filter((v) => !roots.has(v.node.id) && !v.pageId.startsWith("cmp:")).map((v) => ({ value: v.node.id, label: `${nodeTitle(v.node)} · ${pageName(v.pageId)}` }));
      const mode = step.mode ?? "play";
      return <>
        <div className="step__line">
          <Select ariaLabel="Play mode" value={mode} onChange={(v) => onChange({ mode: v as "play" | "reverse" | "stop" })} options={[{ value: "play", label: "Play" }, { value: "reverse", label: "Play backwards" }, { value: "stop", label: "Stop + reset" }]} />
          {mode !== "stop" && <Select ariaLabel="Animation" value={step.animation} onChange={(v) => onChange({ animation: v })} options={[...(anims.some((x) => x.id === step.animation) ? [] : [{ value: step.animation, label: "Pick an animation" }]), ...anims.map((x) => ({ value: x.id, label: x.name }))]} />}
          <span>on</span>
          <Select ariaLabel="Layer to animate" value={step.target} onChange={(v) => onChange({ target: v })} options={[...(layers.some((x) => x.value === step.target) ? [] : [{ value: step.target, label: "Pick a layer" }]), ...layers]} />
        </div>
        <p className="step__hint">{anims.length ? "Later steps wait until it finishes. Plays in Preview and the published app." : "Make animations in Motion (top bar) first."}</p>
      </>;
    }
    case "setVariant": {
      const ts = variantTargets(project);
      const cur = ts.find((x) => x.id === step.instance);
      if (!ts.length) return <span className="step__warn">Place a component that has variants on a page first.</span>;
      return <div className="step__line"><span>Switch</span>
        <Select ariaLabel="Component copy" value={step.instance} onChange={(v) => onChange({ instance: v, variant: "" })} options={[...(cur ? [] : [{ value: step.instance, label: "Pick a component copy" }]), ...ts.map((x) => ({ value: x.id, label: x.label }))]} />
        <span>to</span>
        <Select ariaLabel="Variant" value={step.variant} onChange={(v) => onChange({ variant: v })} options={[{ value: "", label: "Default" }, ...(cur ? pickableVariants(cur.def).map((v) => ({ value: v.id, label: v.name })) : [])]} />
      </div>;
    }
    case "scrollTo": {
      const as = anchorsOf(project);
      return <>
        <div className="step__line"><span>Scroll to</span><Select ariaLabel="Scroll target" value={step.target || "top"} onChange={(v) => onChange({ target: v })} options={[{ value: "top", label: "Top of the page" }, ...(step.target && step.target !== "top" && !as.some((a) => a.id === step.target) ? [{ value: step.target, label: `#${step.target}` }] : []), ...as.map((a) => ({ value: a.id, label: `#${a.id} · ${a.page}` }))]} /></div>
        {!as.length && <p className="step__hint">Give a section an Anchor id (Content tab) to scroll to it.</p>}
      </>;
    }
    case "copyText":
      return <>
        <div className="step__line"><TextInput ariaLabel="Text to copy" value={step.text} onChange={(v) => onChange({ text: v }, true)} placeholder="e.g. Use code {upper(event.name)}10" /></div>
        <TemplateError text={step.text} />
        <p className="step__hint">{TEMPLATE_HINT}</p>
      </>;
    case "signIn": {
      const ps = project.auth?.providers ?? [];
      if (!project.auth?.enabled) return <span className="step__warn">Sign-in is off. Turn it on in Users.</span>;
      return <>
        <div className="step__line"><span>Sign in with</span>
          <Select ariaLabel="Sign-in provider" value={step.provider ?? ""} onChange={(v) => onChange({ provider: (v || undefined) as AuthProviderId | undefined })}
            options={[{ value: "", label: "The sign-in page" }, ...(step.provider && !ps.includes(step.provider) ? [{ value: step.provider, label: `${providerInfo(step.provider)?.label ?? step.provider} (off)` }] : []), ...ps.map((id) => ({ value: id, label: providerInfo(id)?.label ?? id }))]} />
        </div>
        <p className="step__hint">{step.provider ? "Opens the provider's own sign-in (OAuth), then comes back signed in." : "Sends people to your sign-in page, then brings them back here."}</p>
      </>;
    }
    case "signOut":
      return project.auth?.enabled
        ? <div className="step__line"><span>Sign out, then go to</span><span className="mono">{project.auth.afterSignOut}</span></div>
        : <span className="step__warn">Sign-in is off. Turn it on in Users.</span>;
  }
}

/* ---------------------------------------------------------------- v2.1a backend workflows */

const TRIGGER_META: Record<FlowTrigger["kind"], { label: string; icon: typeof Zap; color: string; blurb: string }> = {
  webhook: { label: "Webhook", icon: Webhook, color: "#5E5CE6", blurb: "Another service calls it (Stripe, GitHub, a form tool…)" },
  call: { label: "Called by the app", icon: Server, color: "#1C1C1E", blurb: "A button runs it with the Run workflow step; secrets stay on the server" },
  schedule: { label: "Schedule", icon: CalendarClock, color: "#FF9F0A", blurb: "Runs on a timer: every hour, every morning…" },
};
const flowSub = (f: BackendFlow) => (f.trigger.kind === "schedule" ? scheduleLabel(f.trigger) : `/api/${flowPath(f)}`);

function FlowList({ project }: { project: Project }) {
  const selId = useStudio((s) => s.logicSel);
  const { commit, setLogicSel } = useStudio.getState();
  const flows = flowsOf(project);
  const add = (k: FlowTrigger["kind"]) => { let id = ""; commit((p) => { const r = addFlow(p, k); id = r.id; return r.project; }); setLogicSel(id); };
  return (
    <div className="dlist">
      <Group title={`Backend workflows (${flows.length})`} footer="Run on your app's server: webhooks, server tasks your pages call, scheduled jobs.">
        {flows.map((f) => {
          const m = TRIGGER_META[f.trigger.kind];
          const I = m.icon;
          return (
            <button key={f.id} type="button" className={`nav-row${selId === f.id ? " is-on" : ""}`} onClick={() => setLogicSel(f.id)} data-flow={f.id}>
              <span className="tile" style={{ background: m.color, opacity: f.on ? 1 : 0.45 }}><I size={15} strokeWidth={2.4} color="#fff" /></span>
              <span className="nav-row__main"><span className="nav-row__name">{f.name}{!f.on && " (off)"}</span><span className="nav-row__sub mono">{flowSub(f)}</span></span>
              <ChevronRight size={16} strokeWidth={2.6} className="nav-row__chev" />
            </button>
          );
        })}
        <div className="add-row add-row--flows">
          {(["webhook", "call", "schedule"] as const).map((k) => { const I = TRIGGER_META[k].icon; return <Button key={k} kind="tinted" size="sm" icon={<I size={14} strokeWidth={2.6} />} onClick={() => add(k)}>{TRIGGER_META[k].label}</Button>; })}
        </div>
      </Group>
    </div>
  );
}

/** The published address (Wren Hosting), looked up once per project; a placeholder until it's published. */
const siteCache = new Map<string, string>();
export function useSiteBase(project: Project): string {
  const [base, setBase] = useState(siteCache.get(project.id) ?? "https://your-site");
  useEffect(() => {
    if (siteCache.has(project.id)) return;
    let live = true;
    void import("../account/cloud.ts").then(({ hostApi }) => hostApi<{ sites: { url: string; live: string | null; primary?: string | null }[] }>(`/sites?project=${encodeURIComponent(project.id)}`))
      .then((r) => { const st = r.sites[0]; const u = st ? (st.primary ? `https://${st.primary}` : st.url) : ""; if (u) { siteCache.set(project.id, u); if (live) setBase(u); } })
      .catch(() => {});
    return () => { live = false; };
  }, [project.id]);
  return base;
}

function FlowDetail({ project, flow }: { project: Project; flow: BackendFlow }) {
  const { commit, setLogicSel, flash } = useStudio.getState();
  const [confirmDel, setConfirmDel] = useState(false);
  const up = (fn: (f: BackendFlow) => BackendFlow, coalesce?: string) => commit((p) => updateFlow(p, flow.id, fn), coalesce ? { coalesce } : undefined);
  const setSteps = (steps: Step[], coalesce?: string) => up((f) => ({ ...f, steps }), coalesce);
  const t = flow.trigger;
  const m = TRIGGER_META[t.kind];
  const I = m.icon;
  const issues = flowIssues(project).filter((i) => i.flow === flow.id);
  const setKind = (k: FlowTrigger["kind"]) => up((f) => {
    const path = f.trigger.kind === "schedule" ? f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "workflow" : f.trigger.path;
    return { ...f, trigger: k === "schedule" ? { kind: "schedule", every: "1d", at: "09:00" } : k === "webhook" ? { kind: "webhook", path, key: true } : { kind: "call", path } };
  });
  const base = useSiteBase(project);
  const url = t.kind === "schedule" ? "" : `${base}/api/${flowPath(flow)}`;
  return (
    <div className="detail" data-flow-detail={flow.id}>
      <header className="detail__head">
        <span className="tile tile--lg" style={{ background: m.color }}><I size={22} strokeWidth={2.2} color="#fff" /></span>
        <div className="detail__titles">
          <input className="title-input" aria-label="Workflow name" value={flow.name} onChange={(e) => up((f) => ({ ...f, name: e.target.value }), `fname:${flow.id}`)} />
          <span className="detail__sub">{m.label} · {flowSub(flow)}</span>
        </div>
        <div className="detail__actions">
          <span className="trigger__rep"><Switch label="On" checked={flow.on} onChange={(v) => up((f) => ({ ...f, on: v }))} />{flow.on ? "On" : "Off"}</span>
          <Button kind="gray" size="sm" icon={<Copy size={14} strokeWidth={2.4} />} onClick={() => { let id = ""; commit((p) => { const r = duplicateFlow(p, flow.id); if (!r) return p; id = r.id; return r.project; }); if (id) { setLogicSel(id); flash("Duplicated"); } }}>Duplicate</Button>
          {confirmDel
            ? <Button kind="danger" size="sm" onClick={() => { commit((p) => removeFlow(p, flow.id)); setLogicSel(null); flash(`Deleted ${flow.name}`); }}>Delete for real</Button>
            : <Button kind="gray" size="sm" icon={<Trash2 size={14} strokeWidth={2.4} />} onClick={() => setConfirmDel(true)} title="Delete workflow" />}
        </div>
      </header>

      <Group title="Starts when" footer={m.blurb}>
        <div className="pad">
          <Segmented<FlowTrigger["kind"]> id={`fk-${flow.id}`} size="sm" value={t.kind} onChange={setKind} options={(["webhook", "call", "schedule"] as const).map((k) => ({ value: k, label: TRIGGER_META[k].label }))} />
        </div>
        {t.kind !== "schedule" && <div className="pad pad--top0 flow-trig">
          <div className="step__line"><span>Address</span><span className="mono flow-url">{base}/api/flows/</span><TextInput ariaLabel="Workflow address" mono value={t.path} onChange={(v) => up((f) => ({ ...f, trigger: { ...t, path: v.toLowerCase().replace(/[^a-z0-9-]/g, "-") } }), `fpath:${flow.id}`)} /></div>
          <div className="step__line"><Button kind="plain" size="sm" icon={<ClipboardCopy size={14} strokeWidth={2.4} />} onClick={() => { void navigator.clipboard?.writeText(url).then(() => flash("Address copied")); }}>Copy address</Button></div>
          {t.kind === "webhook" && <>
            <div className="step__line"><span className="trigger__rep"><Switch label="Needs a key" checked={!!t.key} onChange={(v) => up((f) => ({ ...f, trigger: { ...t, key: v || undefined } }))} />Needs a key</span></div>
            <p className="step__hint">{t.key ? `Callers add ?key=… or an X-Wren-Key header. Set ${flowKeyEnv(flow)} on the server (Publish → Server settings), long + random.` : "Anyone with the address can call it: fine for public forms, not for anything that changes data."}</p>
          </>}
          {t.kind === "call" && <p className="step__hint">On a button: Logic → Run workflow → {flow.name}. The page sends {"{ input }"} and gets this workflow's Reply back.</p>}
          <p className="step__hint">The event is what was sent (JSON, a form, or the query string). request.query and request.headers have the rest.</p>
        </div>}
        {t.kind === "schedule" && <div className="pad pad--top0 flow-trig">
          <div className="step__line">
            <Select ariaLabel="How often" value={t.every} onChange={(v) => up((f) => ({ ...f, trigger: { ...t, every: v as typeof t.every } }))} options={FLOW_EVERY.map((e) => ({ value: e.id, label: e.label }))} />
            {t.every === "1w" && <><span>on</span><Select ariaLabel="Weekday" value={String(t.weekday ?? 1)} onChange={(v) => up((f) => ({ ...f, trigger: { ...t, weekday: Number(v) } }))} options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))} /></>}
            {(t.every === "1d" || t.every === "1w") && <><span>at</span><input className="time-input" type="time" aria-label="Time (UTC)" value={t.at ?? "09:00"} onChange={(e) => up((f) => ({ ...f, trigger: { ...t, at: e.target.value } }), `fat:${flow.id}`)} /><span>UTC</span></>}
          </div>
          <p className="step__hint">JXCode Hosting runs the schedule. Exports use a Vercel Cron Job or a Netlify scheduled function.</p>
        </div>}
      </Group>

      {issues.length > 0 && <div className="flow-issues">{issues.map((i, k) => <p key={k} className={`step__hint${i.level === "error" ? " step__hint--bad" : ""}`}>{i.message.replace(`${flow.name}: `, "")}</p>)}</div>}

      <BackendCtx.Provider value={true}>
        <StepList steps={flow.steps} onChange={setSteps} project={project} path="r" actionId={flow.id} />
      </BackendCtx.Provider>

      <TestRun project={project} flow={flow} />
    </div>
  );
}

function TestRun({ project, flow }: { project: Project; flow: BackendFlow }) {
  const { commit } = useStudio.getState();
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ ok: boolean; status: number; text: string; logs: string[]; vars: Record<string, unknown>; ms: number; error?: string } | null>(null);
  const sample = flow.sample ?? "{}";
  let bad = "";
  try { JSON.parse(sample || "{}"); } catch (e) { bad = (e as Error).message; }
  const run = async () => {
    setBusy(true);
    try {
      const { testFlow } = await import("../integrations/flows.ts");
      const r = await testFlow(project, flow.id, JSON.parse(sample || "{}"));
      setOut({ ok: r.ok, status: r.status, text: r.text, logs: r.logs, vars: r.vars, ms: r.ms, ...(r.error ? { error: r.error } : {}) });
    } catch (e) { setOut({ ok: false, status: 0, text: "", logs: [], vars: {}, ms: 0, error: (e as Error).message }); }
    setBusy(false);
  };
  return (
    <Group title="Test run" footer="Runs the steps here with this event. Saved requests and MCP tools really run (with this device's keys); emails and pushes are only logged.">
      <div className="pad flow-test">
        <TextInput ariaLabel="Test event" multiline mono rows={4} value={sample} onChange={(v) => commit((p) => updateFlow(p, flow.id, (f) => ({ ...f, sample: v })), { coalesce: `fsample:${flow.id}` })} placeholder='{"email": "ada@example.com"}' />
        {bad && <p className="step__hint step__hint--bad">Not valid JSON: {bad}</p>}
        <div className="step__line"><Button kind="filled" size="sm" disabled={busy || !!bad} icon={<Play size={14} strokeWidth={2.6} />} onClick={() => void run()}>{busy ? "Running…" : "Run test"}</Button>
          {out && <span className={`flow-test__status${out.ok ? " is-ok" : " is-bad"}`} data-test-status={out.status}>{out.ok ? `${out.status} OK` : out.error ? "Failed" : String(out.status)} · {out.ms} ms</span>}
        </div>
        {out?.error && <p className="step__hint step__hint--bad" data-test-error>{out.error}</p>}
        {out && <>
          <span className="kv__title">Reply</span>
          <pre className="flow-test__out mono" data-test-reply>{pretty(out.text)}</pre>
          {out.logs.length > 0 && <><span className="kv__title">Log</span><pre className="flow-test__out mono" data-test-log>{out.logs.join("\n")}</pre></>}
          {Object.keys(out.vars).length > 0 && <><span className="kv__title">Kept values</span><pre className="flow-test__out mono">{pretty(JSON.stringify(out.vars))}</pre></>}
        </>}
      </div>
    </Group>
  );
}
const pretty = (t: string) => { try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return t; } };
