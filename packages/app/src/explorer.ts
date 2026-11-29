import type {
  BranchTip,
  CommitDetail,
  PullDetail,
  TickChange,
} from "@recognizer/core";
import {
  ageText,
  type ChangeFacts,
  type DescribeAsk,
  type DescribeHalt,
  findingsHeader,
  type LanguageUnchecked,
  mergePublishedPrinciples,
  Neighbours,
  Repository,
  unionScans,
  View,
  type ViewChange,
  type ViewFields,
  ViewRange,
} from "@recognizer/core";
import type {
  Config,
  FileChange,
  MarkedFile,
  MemberMarkKind,
} from "recognizer";
import { agentLineOf, backLabel, forwardLabel } from "./agent-line";
import { type Scheduler, timerScheduler } from "./bar-hover";
import { createBusyGate } from "./busy-gate";
import {
  buildCanvasGraph,
  type CanvasGraph,
  edgesOf,
  neighbourhoodOf,
  presenceOf,
} from "./canvas-graph";
import { isEditable } from "./canvas-keys";
import { absoluteLayout, type Rect, toElk } from "./canvas-layout";
import { type Scene, toScene } from "./canvas-scene";
import { createCanvasState, type Selection } from "./canvas-state";
import {
  buildCanvasView,
  type CanvasNotes,
  type CanvasOrientation,
  type ChangeOverlay,
  createMeasure,
} from "./canvas-view";
import {
  type ChangeCounts,
  type ChangeSummary,
  kindOfChange,
  summariseChange,
  viewNameFrom,
} from "./change-summary";
import {
  ageOf,
  type BranchEntry,
  type BranchRow,
  branchRow,
  type Classification,
  classify,
  commitRow,
  createHideFilter,
  createSelection,
  defaultBranchName,
  FILTER_EMPTY,
  type HistoryRow,
  impactText,
  impactTip,
  onCanvas,
  orderBranches,
  type PickRow,
  type PullRequestRow,
  pullRequestRow,
  titleTip,
  visibleRows,
} from "./commits-panel-model";
import {
  buildCommitsPanelView,
  type CommitRowView,
  type CommitsPanelModel,
  type CommitsTab,
} from "./commits-panel-view";
import { type CommitsPort, inertCommits, type RefFacts } from "./commits-port";
import { el } from "./dom";
import { describeLine } from "./edge-evidence";
import { openFolderInEditor, openInEditor } from "./editor-open";
import { type EditorPort, inertEditor } from "./editor-port";
import { createEstimateAnswers } from "./estimate-answers";
import type { EstimateAnswer, EstimateRequest } from "./estimate-text";
import { cardOf } from "./finding-card";
import { buildCatalog, type FindingCatalog } from "./finding-catalog";
import { keepsFocus } from "./finding-focus";
import { litSet } from "./findings-card";
import { groupsOf, ownerOf, withEmptyGroups } from "./findings-groups";
import { badge, findingRows, walkFindings } from "./findings-order";
import { buildFindingsPanelView } from "./findings-panel-view";
import { scopeCaption, scopedRows, scopeOf } from "./findings-scope";
import { compactFolders } from "./folder-compaction";
import type { ScanState } from "./footer-scan";
import {
  ANALYSIS_KEY,
  type FreshnessModel,
  findingsActionOf,
  hiddenText,
} from "./freshness-text";
import { DEFAULT_LIMITS, functionLimits } from "./function-limits";
import { ghNotice } from "./gh-notice";
import {
  addedFromHead,
  drawnScans,
  headDrawn,
  withoutDrawn,
  withoutDrawnResponsibility,
} from "./head-drawn";
import { computeHealth, describeTree } from "./health";
import {
  emphasisedLines,
  findingsTone,
  flatRows,
  followableRows,
  type InspectorContent,
  type InspectorMembers,
  type InspectorTab,
  inspectorContent,
  shortMetric,
} from "./inspector-model";
import { buildInspectorView, type InspectorActions } from "./inspector-view";
import {
  createLayoutSource,
  layoutOnMainThread,
  startLayoutWorker,
} from "./layout-source";
import type { MessageInput, MessageKind } from "./message-tray";
import { memberSources } from "./metric-bars";
import type { CanvasMetrics } from "./metrics-view";
import { descriptionOf } from "./module-tip";
import {
  bubbleSet,
  keepsFocus as keepsNoteFocus,
  type NoteFocus,
  type NoteRow,
  notePathOf,
  noteRows,
  walkNotes,
} from "./note-focus";
import { buildNotesPanelView } from "./notes-panel-view";
import { createOpenModules } from "./open-modules";
import {
  applyFreshness,
  buildOverlayModel,
  freshnessNote,
  type MetricDescriptor,
  moduleValue,
  type OverlayModel,
  pruneTicks,
} from "./overlay-model";
import { mountPanelResizers } from "./panel-resizer-view";
import { createPlanAnswers, planStampOf } from "./plan-answers";
import { type PlanOverlay, planOverlay } from "./plan-overlay";
import { type LoadedPlanData, NO_PLAN_DATA } from "./plan-reads";
import {
  createPlannedWork,
  declaredLogPath,
  fingerprint,
  workScopes,
} from "./planned-work";
import { changedKeys, type ProgressKeys, progressKeys } from "./progress-keys";
import { buildRailView, type LeftPanel } from "./rail-view";
import {
  inertResponsibilities,
  type ResponsibilitiesPort,
} from "./responsibilities-port";
import {
  createDescribing,
  NO_STATES,
  type ResponsibilityState,
  stateOf,
} from "./responsibility-model";
import { nextCheck } from "./row-model";
import type { PlanRequest, ScanPlanView } from "./scan-freshness";
import {
  freshnessMessage,
  type PlannedRun,
  type ResultsMode,
} from "./scan-freshness";
import type { Loaded } from "./scan-loading";
import {
  DESCRIBE_KEY,
  keepLastGoodSensors,
  NO_RUN,
  opensScanPanel,
  planFactsOf,
  planRequestOf,
  type RunState,
  registeredDespiteError,
  rowSensors,
  type ScanTicks,
  scanPanel,
} from "./scan-panel-model";
import { buildScanPanelView } from "./scan-panel-view";
import { inertScan } from "./scan-port";
import type { PluginProgress, ShowTarget } from "./scan-progress";
import type { RunInput } from "./scan-run-model";
import {
  readPanelScroll,
  readScroll,
  restorePanelScroll,
  restoreScroll,
} from "./scroll-memory";
import type { BarModel } from "./selection-bar-view";
import {
  type InstalledSensors,
  inertSensors,
  type SensorsPort,
} from "./sensor-run";
import { loadShowPrivate, saveShowPrivate } from "./show-private";
import { currentCommit, hasEntries, staleReport } from "./stale-report";
import { createTickChanges } from "./tick-changes";
import {
  bringBack,
  CANVAS_FLOOR,
  close as closeTrail,
  crumbs,
  follow as followInTrail,
  isFollowed,
  MAX_PANELS,
  missingFromCanvas,
  moveFocus,
  type PanelFit,
  panelCapacity,
  RAIL_WIDTH,
  reconcile,
  rowKey,
  startTrail,
  type TrailKeyAction,
  layout as trailLayout,
  trailModules,
  updatePanel,
  withCapacity,
} from "./trail-model";
import { type FilterState, filterTree, isVisible } from "./tree-filter";
import { buildTree } from "./tree-model";
import { buildTreeView } from "./tree-view";
import { buildUnsavedDialog, type UnsavedChoice } from "./unsaved-dialog-view";
import { buildViewBar } from "./view-bar-view";
import {
  createViewComparisons,
  type ViewComparisons,
} from "./view-comparisons";
import type { Heading } from "./view-heading";
import {
  createHistory,
  type History,
  type Mark,
  type OrderState,
} from "./view-history";
import { resolveLinkedView } from "./view-link";
import { pruneMemory, type ViewMemory } from "./view-memory";
import { viewModified } from "./view-modified";
import {
  noteAt,
  notedPaths,
  orderOf,
  setNote,
  withNoteMoved,
  withOrder,
  removeNote as withoutNote,
} from "./view-notes";
import { stepsFor } from "./view-steps";
import type { Viewport } from "./viewport";
import { dropdownNames, rangeOf, viewsPanelModel } from "./views-panel-model";
import { buildViewsPanelView } from "./views-panel-view";
import {
  DRAFT_VIEW,
  inertViews,
  type ReadOutcome,
  type ViewsPort,
} from "./views-port";
import {
  inertVisualisation,
  type ParsedView,
  type VisualisationPort,
} from "./visualisation-port";
import {
  type DriveAction,
  type DriveFacts,
  type DriveRequest,
  planDrive,
} from "./window-drive";
import { type DriveAnswer, inertWindow, type WindowPort } from "./window-port";
import { latestWins, type Snapshot, windowStateOf } from "./window-state";

function runModeOf(
  running: boolean,
  planned: PlannedRun | null,
): ResultsMode | undefined {
  if (!running || planned === null) {
    return undefined;
  }

  return planned.plan.describeAll ? "rescan" : "bring";
}

export type Carried = {
  history: History<Snapshot>;
  snapshot: Snapshot;
  leftPanel: LeftPanel;
  metricTicks?: string[];
  camera?: Viewport | null;
  view?: ViewMemory;
};

export type ScanHost = {
  port: SensorsPort;
  plan: (request: PlanRequest, facts: LoadedPlanData) => Promise<ScanPlanView>;
  estimate: (request: EstimateRequest) => Promise<EstimateAnswer>;
  scan: () => ScanState;
  ticks: () => ScanTicks;
  setTicks: (next: ScanTicks) => void;
  changeTicks: (ticks: ScanTicks, changes: TickChange[]) => Promise<ScanTicks>;
  runState: () => RunState;
  running: () => boolean;
  external?: () => boolean;
  progressText: () => string | null;
  footer?: (text: string | null) => void;
  refreshTrayAges?: () => void;
  sensorProgress?: () => PluginProgress | null;
  extracting?: () => boolean;
  describeProgress: () => { entries: number; total: number } | null;
  describeStop: () => DescribeHalt | null;
  describeAsk: () => DescribeAsk | null;
  describeSkipped: () => boolean;
  runView?: () => RunInput;
  answerDescribe: (describe: boolean) => Promise<void>;
  run: (modules: string[] | null, planned?: PlannedRun) => Promise<void>;
  stop: () => Promise<void>;
  refresh: () => Promise<void>;
};

export const inertScanHost: ScanHost = {
  port: inertSensors,
  plan: (request) => inertScan.plan(request),
  estimate: inertScan.estimate,
  scan: () => ({
    origin: { branch: "", commit: "" },
    scannedAt: 0,
    changes: { files: [], moved: null },
    scanning: null,
  }),
  ticks: () => ({
    describe: false,
    analysis: true,
    ticked: null,
    armed: [],
    onlyView: false,
    suites: {},
    folds: [],
  }),
  setTicks: () => {},
  changeTicks: inertScan.changeTicks,
  runState: () => NO_RUN,
  running: () => false,
  progressText: () => null,
  describeProgress: () => null,
  describeStop: () => null,
  describeAsk: () => null,
  describeSkipped: () => false,
  answerDescribe: async () => {},
  run: async () => {},
  stop: async () => {},
  refresh: async () => {},
};

export type Explorer = {
  toggleTree: () => void;
  carry: () => Carried;
  update: (loaded: Loaded) => void;
  reloadSensors: () => Promise<void>;
  openSelectedInEditor: () => void;
  openLinkedView: () => void;
  refreshResponsibilities: () => void;
  refreshPanel: () => void;
  setSetupProblems: (problems: number | null) => void;
  show: (target: ShowTarget) => void;
  dispose: () => void;
};

type ChangeInfo =
  | {
      name: string;
      range: string;
      state: "loading" | "unavailable" | "head-missing" | "base-unknown";
    }
  | {
      name: string;
      range: string;
      state: "ok";
      marked: MarkedFile[];
      unmatched: number;
      at: number;
      headCommit: string;
      pick: { kind: PickRow["kind"]; ref: string } | null;
      counts: ChangeCounts | null;
      members: ChangeMembers;
      baseUnreadable?: string;
      headUnreadable?: string;
      drawn: Repository;
    };

type LoadedMembers = {
  marks: Map<string, Map<string, MemberMarkKind> | null>;
  start: Repository;
  head: Repository;
};

type ChangeMembers = "loading" | null | { unreadable: string } | LoadedMembers;

function loadedMembers(members: ChangeMembers): LoadedMembers | null {
  return members === null || members === "loading" || "unreadable" in members
    ? null
    : members;
}

const LOSS_WARNING =
  "Your changes since it was saved will be lost unless you save them.";
const CLEAR_BODY = `Clearing closes the view. ${LOSS_WARNING}`;
const AGE_TICK_MS = 60_000;

export function showExplorer(
  container: HTMLElement,
  initial: Loaded,
  title: string,
  onCount: (text: string) => void = () => {},
  views: ViewsPort = inertViews,
  post: (input: MessageInput) => number | null = () => null,
  carried: Carried | null = null,
  scheduler: Scheduler = timerScheduler,
  storage: Pick<Storage, "getItem" | "setItem"> = {
    getItem: () => null,
    setItem: () => {},
  },
  editor: EditorPort = inertEditor,
  responsibilities: ResponsibilitiesPort = inertResponsibilities,
  windowPort: WindowPort = inertWindow,
  scanHost: ScanHost = inertScanHost,
  withdraw: (id: number) => void = () => {},
  reconcileMessages: (foundKeys: readonly string[]) => void = () => {},
  comparisons: ViewComparisons = createViewComparisons(),
  commits: CommitsPort = inertCommits,
  openSettings: () => void = () => {},
  openSetup: () => void = () => {},
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
  visualisation: VisualisationPort = inertVisualisation,
): Explorer {
  let loaded = initial;
  const remembered = carried?.view;
  let health = computeHealth(loaded, []);
  const knownModules = new Set(loaded.modules);
  const compaction = compactFolders(loaded.repository.folders);
  const root = buildTree(loaded.modules, compaction);
  let described = describeTree(root, health);
  let setupProblems: number | null = null;
  const modules = createOpenModules(loaded.modules);
  const state = createCanvasState(modules);
  const measure = createMeasure();
  const scans = loaded.repository;
  const plannedWork = createPlannedWork(scanHost.port, () => render());
  const estimates = createEstimateAnswers(
    (request) => scanHost.estimate(request),
    () => renderProgress(),
  );
  let planFacts: LoadedPlanData = NO_PLAN_DATA;
  const planAnswers = createPlanAnswers(
    (request) => scanHost.plan(request, planFacts),
    () => renderProgress(),
  );
  const expanded = new Set<string>(remembered?.expanded ?? []);
  const filter: FilterState = {
    text: remembered?.filter.text ?? "",
    onCanvas: remembered?.filter.onCanvas ?? false,
    needsAttention: remembered?.filter.needsAttention ?? false,
  };
  let overlayModel = buildOverlayModel(loaded.overlays ?? [], {
    sensors: loaded.sensors,
    installed: null,
    unreadable: loaded.overlaysUnreadable ?? [],
  });
  let metricTicks = pruneTicks(
    carried?.metricTicks ?? [],
    overlayModel.metrics,
  );
  let leftPanel: LeftPanel = carried?.leftPanel ?? "files";
  let recentNames: string[] = [];
  let viewFacts = new Map<string, ChangeFacts | null>();
  let changeInfo: ChangeInfo | null = null;
  let planCache: {
    view: View;
    scans: Repository;
    value: PlanOverlay | null;
  } | null = null;
  let overlayCache: {
    info: ChangeInfo;
    scene: Scene;
    value: ChangeOverlay;
  } | null = null;
  const rangeScanCache = new Map<string, ReadOutcome<Repository> | null>();
  const deletionUndos = new Set<number>();
  let scanConfig: Config | null = null;
  let scanConfigBroken = false;
  let scanConfigProblem: string | null = null;
  let scanRegisteredSensors: string[] = [];
  let scanDescriberRegistered = false;
  let installedSensors: InstalledSensors | null = null;
  let analysisDisplay: string | undefined;
  let uncheckedKinds: string[] | undefined;
  let uncheckedByLanguage: LanguageUnchecked[] | undefined;
  let catalog: FindingCatalog = buildCatalog(null);
  let describedAt: number | null = null;
  let scrollTarget: string | null = null;
  let graph: CanvasGraph = emptyGraph();
  let scene: Scene | null = null;
  let titles = new Map<string, string>();
  let inspectorOpen = remembered?.inspector.open ?? false;
  let inspectorTab: InspectorTab = remembered?.inspector.tab ?? "contents";
  let hovered: { module: string; name: string } | null = null;
  let trail = remembered?.inspector.trail ?? startTrail(null, "contents");
  let lastContents: InspectorContent[] = [];
  const folds = new Set<string>(remembered?.inspector.folds ?? []);
  let showPrivate = loadShowPrivate(storage);
  let layoutNotice: string | null = null;
  let layoutBusy = false;
  let pickerFilter = remembered?.inspector.pickerFilter ?? "";
  let openView: string | null = null;
  let resultsMode: ResultsMode = remembered?.resultsMode ?? "bring";
  let runPlanned: PlannedRun | null = null;
  let lastKeys: ProgressKeys | null = null;
  let freshnessCache: FreshnessModel | null = null;
  let overlaysCache: OverlayModel | null = null;
  let viewList: { name: string; text: string }[] = [];
  let viewNotice: string | null = null;
  let listNotice: string | null = null;
  const heldViewKeys = new Set<string>();
  let listKnown = false;
  let listProblem: string | null = null;
  let openToken = 0;
  const commitsSelection = createSelection();
  let commitsTab: CommitsTab = remembered?.commits.tab ?? "history";
  let commitsToken = 0;
  let commitsBranch: string | null = null;
  let historySeq = 0;
  let branchSeq = 0;
  let pullsBusy = false;
  let commitsStops: (() => void)[] = [];
  let historyLoad: {
    state: "loading" | "ready" | "failed";
    rows: HistoryRow[];
    problem: string;
  } = { state: "loading", rows: [], problem: "" };
  let branchLoad: {
    state: "loading" | "ready" | "failed";
    rows: BranchRow[];
    defaultRef: string | null;
    total: number;
    problem: string;
  } = { state: "loading", rows: [], defaultRef: null, total: 0, problem: "" };
  let pullLoad: {
    state: "idle" | "loading" | "ready";
    status: string;
    detail: string;
    rows: PullRequestRow[];
  } = { state: "idle", status: "ok", detail: "", rows: [] };
  const commitFacts = new Map<string, RefFacts>();
  let heldDetail: {
    key: string;
    commit: CommitDetail | null;
    tip: BranchTip | null;
    pull: PullDetail | null;
    defaultRef: string | null;
  } | null = null;
  const hideFilter = createHideFilter();

  hideFilter.set(remembered?.commits.hide ?? true);

  let commitsOpening: {
    what: string;
    kind: PickRow["kind"];
    ref: string;
  } | null = null;
  const viewTexts = new Map<string, string>();
  const parsedTexts = new Map<string, ParsedView>();
  let draftView: View | null = null;

  const parsedOf = (text: string): ParsedView =>
    parsedTexts.get(text) ?? { ok: false, reason: "not parsed" };

  async function remember(texts: string[]) {
    await Promise.all(
      texts
        .filter((text) => !parsedTexts.has(text))
        .map(async (text) => {
          parsedTexts.set(text, await visualisation.parse(text));
        }),
    );
  }
  const history =
    carried?.history ??
    createHistory<Snapshot>({
      view: null,
      modules: [],
      folded: [],
      focus: null,
      selection: null,
      draft: null,
    });
  let historyMessage: number | null = null;
  const agentLine = {
    show(mark: Mark, undo: () => void) {
      agentLine.clear();
      historyMessage = post({
        kind: "done",
        text: agentLineOf(mark),
        action: { label: "Undo", run: undo },
      });
    },
    clear() {
      if (historyMessage !== null) {
        withdraw(historyMessage);
        historyMessage = null;
      }
    },
  };
  const fail = (text: string) => void post({ kind: "error", text });
  let batch: { touched: boolean } | null = null;
  const publishWindow = latestWins(windowPort.publish);
  let lastPublished: string | null = null;
  const authorName = views.author().catch(() => "Me");
  let author = "Me";
  let noteFocus: NoteFocus | null = null;
  let noteSeed: { path: string; text: string } | null = null;
  let notePending: { focus: NoteFocus; draft: string } | null = null;
  let canvasNotes: CanvasNotes | undefined;
  let canvasNotesKey = "";
  const publishedSentences = (sensor: string) =>
    loaded.split[sensor]?.sentences ?? {};
  let allFindings = findingRows(health.documents, publishedSentences);
  let hiddenRows = findingRows(health.hidden, publishedSentences);

  function publishedPrinciples() {
    return installedSensors?.status === "ok"
      ? mergePublishedPrinciples(installedSensors.sensors)
      : [];
  }

  function refreshHealth() {
    health = computeHealth(loaded, publishedPrinciples());
    described = describeTree(root, health);
    allFindings = findingRows(health.documents, publishedSentences);
    hiddenRows = findingRows(health.hidden, publishedSentences);
  }

  let orientedFinding: string | null = remembered?.findings.oriented ?? null;
  const openGroups = new Set<string>(remembered?.findings.openGroups ?? []);
  let findingsOnlyView = remembered?.findings.onlyThisView ?? false;
  let canvasOrientation: CanvasOrientation | null = null;
  let canvasOrientationKey = "";

  void authorName.then((name) => {
    author = name;
    render();
  });

  const context = {
    isOpen: modules.isOpen,
    disc: (id: string) => described.get(id)?.disc ?? "grey",
  };

  const tree = buildTreeView({
    setText(text) {
      filter.text = text;
      render();
    },
    toggleOnCanvas() {
      filter.onCanvas = !filter.onCanvas;
      render();
    },
    toggleNeedsAttention() {
      filter.needsAttention = !filter.needsAttention;
      render();
    },
    toggleFolder(path) {
      if (!expanded.delete(path)) {
        expanded.add(path);
      }

      render();
    },
    putOnCanvas(id) {
      modules.open(id);
      changed();
    },
    takeOff(id) {
      modules.close(id);
      changed();
    },
    putFolderOnCanvas: putAllOn,
    takeFolderOff: takeAllOff,
    find,
    openFolderInEditor: () => void openFolderInEditor(editor, fail),
  });

  const canvas = buildCanvasView(
    {
      find,
      select,
      takeOff() {
        const selection = state.selection();

        if (
          selection?.kind === "module" &&
          currentPlan()?.planned.includes(selection.id) === true
        ) {
          return;
        }

        state.takeOff(selection);
        changed();
      },
      toggleFold() {
        const selection = state.selection();

        if (selection?.kind === "folder") {
          state.toggleFold(selection.id);
          changed();
        }
      },
      toggleFocus() {
        const selection = state.selection();

        if (selection?.kind === "folder") {
          state.toggleFocus(selection.id);
          changed();
          canvas.centerOn(state.focus() ?? selection.id);
        }
      },
      clear() {
        const name = openView;

        if (name !== null && modified()) {
          promptView = name;
          unsavedDialog.show(
            name,
            CLEAR_BODY,
            (choice) => void chooseClear(name, choice),
          );

          return;
        }

        if (name !== null) {
          closeOpenView(name);

          return;
        }

        canvas.resetCamera();
        emptyCanvas();
        changed();
      },
      setShowInferred(show) {
        state.setShowInferred(show);
        changed();
      },
      toggleMetric(key) {
        metricTicks = metricTicks.includes(key)
          ? metricTicks.filter((tick) => tick !== key)
          : [...metricTicks, key];
        render();
      },
      openContents() {
        inspectorOpen = true;
        inspectorTab = "contents";
        render();
      },
      openInEditor: openSelectedInEditor,
      addNote: openBubbleForSelection,
      openNote(path) {
        if (noteFocus?.path === path) {
          noteFocus = null;
          render();
        } else {
          openBubble(path, false);
        }
      },
      closeInspector: () => rootActions.close(),
      closeNote() {
        noteFocus = null;
        render();
      },
      editNote: (path) => openBubble(path, true),
      cancelNote(path) {
        const view = openViewValue();

        noteFocus =
          view !== null && noteAt(view, path) !== null
            ? { path, editing: false }
            : null;
        render();
      },
      saveNote: saveNoteAt,
      removeNoteAt: removeNotePath,
      removeNote() {
        if (noteFocus !== null) {
          removeNotePath(noteFocus.path);
        }
      },
      stepNote(path) {
        orientNote(path);
      },
      walkNotes(delta) {
        const next = walkNotes(noteRowsNow(), noteFocus?.path ?? null, delta);

        if (next !== null) {
          orientNote(next);
        }
      },
      walkFindings(delta) {
        const next = walkFindings(
          groupsOf(allFindings, catalog).flatMap((group) => group.rows),
          orientedFinding,
          delta,
        );

        if (next !== null) {
          orientFinding(next);
        }
      },
      pickName,
      camera: () => renderBar(),
      measure,
      openTab,
    },
    scheduler,
    carried?.camera ?? null,
  );

  const describing = createDescribing();
  let askedModules: string | null = null;
  let responsibilityOf: (id: string) => ResponsibilityState =
    stateOf(NO_STATES);

  async function readResponsibilities() {
    try {
      askedModules = loaded.modules.join("\n");

      const read = await responsibilities.read(loaded.modules);

      describedAt = read.describedAtMs;
      responsibilityOf = stateOf(read);
    } catch (error) {
      const reason = String(error);

      responsibilityOf = () => ({ kind: "unknown", reason });
    }

    describing.read(responsibilityOf);
    renderDescribed();
  }

  const rootActions: InspectorActions = {
    open() {
      inspectorOpen = true;
      render();
    },
    close() {
      inspectorOpen = false;
      hovered = null;
      resetList();
      const selected = state.selection();

      trail = startTrail(
        selected?.kind === "edge" ? trail.panels[0].selection : selected,
        inspectorTab,
      );
      render();
    },
    setTab(tab) {
      if (tab !== inspectorTab) {
        resetFilter();
      }

      inspectorTab = tab;
      render();
    },
    setShowPrivate(on) {
      showPrivate = on;
      saveShowPrivate(storage, on);
      render();
    },
    toggleFold(key) {
      if (!folds.delete(key)) {
        folds.add(key);
      }

      render();
    },
    openFile(id) {
      if (!modules.isOpen(id)) {
        modules.open(id);
        changed();
      }

      find(id);
    },
    hover(name) {
      hoverIn(0, name);
    },
    putOnCanvas: putAllOn,
    takeOff: takeAllOff,
    pickName,
    focusFinding: toggleFinding,
    focusedFinding: () => orientedFinding,
    addToView,
    moduleAbsent: (module) => !boxPresent(module),
    setFilter(text) {
      pickerFilter = text;
      render();
    },
    openInEditor: (target, line) =>
      void openInEditor(target, editor, fail, line),
    follow: (relation, id) => followFrom(0, relation, id),
    bringBack(index) {
      trail = bringBack(trail, index);
      render();
    },
    putTrailOnCanvas,
    trailKey,
  };

  function toggled(set: ReadonlySet<string>, key: string): Set<string> {
    const next = new Set(set);

    if (!next.delete(key)) {
      next.add(key);
    }

    return next;
  }

  function actionsFor(index: number): InspectorActions {
    if (index === 0) {
      return rootActions;
    }

    const panel = () => trail.panels[index];

    return {
      ...rootActions,
      close() {
        trail = closeTrail(trail, index);
        hovered = null;
        render();
      },
      setTab(tab) {
        const reset = tab !== panel().tab ? { filter: "" } : {};

        trail = updatePanel(trail, index, { tab, ...reset });
        render();
      },
      toggleFold(key) {
        trail = updatePanel(trail, index, {
          folds: toggled(panel().folds, key),
        });
        render();
      },
      setFilter(text) {
        trail = updatePanel(trail, index, { filter: text });
        render();
      },
      hover: (name) => hoverIn(index, name),
      follow: (relation, id) => followFrom(index, relation, id),
    };
  }

  const inspector = buildInspectorView(rootActions, actionsFor);

  const layoutGate = createBusyGate(
    () => {
      layoutBusy = true;
      render();
    },
    () => {
      layoutBusy = false;
      render();
    },
  );
  let endLayoutBusy: (() => void) | null = null;
  let layoutNoted = "";
  let pendingLanding: string | null = null;

  function endLayout() {
    endLayoutBusy?.();
    endLayoutBusy = null;
  }

  const layout = createLayoutSource(
    startLayoutWorker(),
    layoutOnMainThread,
    (result) => {
      endLayout();
      layoutNotice = null;
      scene = toScene(graph, absoluteLayout(result));
      land();
      render();
    },
    (message) => {
      endLayout();
      layoutNotice = `Layout failed: ${message}`;
      render();
    },
  );

  const unsavedDialog = buildUnsavedDialog();
  const deleting = new Set<string>();
  const bar = buildViewBar({
    back,
    forward,
    openView: (name) => void requestOpen(name),
    openViewsPanel: toggleViewsPanel,
    save: () => void saveOpen(),
    revert,
    saveNew: (name, title, description) => saveNew(name, title, description),
    saveDetails: (name, title, description) => {
      const saved = savedView();

      return saved === null
        ? Promise.resolve(null)
        : saveDetails(saved, name, title, description);
    },
    preview: (draft) => {
      headingDraft = draft;
      render();
    },
    copyLink: () => void copyLink(),
    hasOpenView: () => savedView() !== null,
  });
  const viewsPanel = buildViewsPanelView({
    open: (name) => void requestOpen(name),
    remove: (name) => void removeSavedView(name),
    saveDetails: (from, name, title, description) =>
      saveDetails(from, name, title, description),
  });
  const notesPanel = buildNotesPanelView({
    toggle: toggleNote,
    remove: (path) => removeNotePath(path),
    moveNote: (path, toIndex) =>
      reorderNotes(`reordered the notes`, (view) =>
        withNoteMoved(view, path, toIndex),
      ),
  });
  const tickChanges = createTickChanges({
    ticks: () => scanHost.ticks(),
    send: (ticks, changes) => scanHost.changeTicks(ticks, changes),
    apply(next) {
      scanHost.setTicks(next);
      render();
    },
    failed: (error) =>
      post({ kind: "error", text: `Ticks failed: ${String(error)}` }),
  });

  function applyTick(key: string, ticked: boolean) {
    if (key === DESCRIBE_KEY) {
      tickChanges.change({ kind: "describe", ticked });

      return;
    }

    if (key === ANALYSIS_KEY) {
      tickChanges.change({ kind: "analysis", ticked });

      return;
    }

    const rows = rowSensors(
      scanConfig,
      installedSensors,
      scanRegisteredSensors,
    );
    const testing = rows.find(
      ({ name, runsTests }) => name === key && runsTests,
    );

    if (testing !== undefined) {
      tickChanges.change({
        kind: "sensor",
        sensor: key,
        ticked,
        suites: (testing.suites ?? []).map(({ name }) => name),
      });

      return;
    }

    tickChanges.change({
      kind: "plain",
      sensor: key,
      ticked,
      plain: rows.filter(({ runsTests }) => !runsTests).map(({ name }) => name),
    });
  }

  function applySuiteTick(sensor: string, suite: string, ticked: boolean) {
    const row = rowSensors(
      scanConfig,
      installedSensors,
      scanRegisteredSensors,
    ).find(({ name }) => name === sensor);

    tickChanges.change({
      kind: "suite",
      sensor,
      suite,
      ticked,
      suites: (row?.suites ?? []).map(({ name }) => name),
    });
  }

  const scanView = buildScanPanelView({
    tick: applyTick,
    tickSuite: applySuiteTick,
    toggleFold(sensor) {
      tickChanges.change({ kind: "fold", sensor });
    },
    setOnlyView(on) {
      tickChanges.change({ kind: "onlyView", on });
    },
    setMode(next) {
      resultsMode = next;
      render();
    },
    run() {
      const { planned, button } = scanModel();

      if (planned === null || button.disabled) {
        return;
      }

      startRun(planned);
    },
    stop: () => scanHost.stop(),
    answerDescribe: (describe) => scanHost.answerDescribe(describe),
    clearReport: (name) => void clearReport(name),
    copy: (text) =>
      void views.copy(text).catch((error: unknown) => fail(String(error))),
    openLog: () => {
      const path = declaredLogPath(installedSensors);

      if (path === null) {
        fail("No sensor has declared a log file");

        return;
      }

      void editor.openFile(path).catch((error: unknown) => fail(String(error)));
    },
    openRunLog: (path) =>
      void editor.openFile(path).catch((error: unknown) => fail(String(error))),
  });
  const findingsView = buildFindingsPanelView({
    toggle: toggleFinding,
    addToView,
    toggleGroup(key) {
      if (!openGroups.delete(key)) {
        openGroups.add(key);
      }

      render();
    },
    openSensors() {
      leftPanel = "scan";
      render();
      void rereadThenLoadScanConfig();
    },
    setOnlyThisView(on) {
      findingsOnlyView = on;
      render();
    },
  });
  const rail = buildRailView({
    toggleFiles: toggleTree,
    toggleViews: toggleViewsPanel,
    toggleNotes: openNotes,
    toggleScan: toggleScanPanel,
    toggleFindings: toggleFindingsPanel,
    toggleCommits: toggleCommitsPanel,
    openSetup,
    openSettings,
  });
  const commitsView = buildCommitsPanelView({
    pick(row) {
      const request = commitsSelection.pick(
        row,
        commitsTab,
        historyLoad.rows.map((one) => one.sha),
      );

      if (request === null) {
        render();

        return;
      }

      render();
      void openRange(request.base, request.head, request.what, request.name, {
        kind: row.kind,
        ref: request.head,
      });
    },
    setMode(mode) {
      commitsSelection.setMode(mode);
      render();
    },
    clearEnd(end) {
      commitsSelection.clear(end);
      render();
    },
    setHide(hide) {
      hideFilter.set(hide);
      render();
    },
    refreshPullRequests() {
      if (!pullsBusy) {
        void refreshPullRequests(commitsToken);
      }
    },
    setTab(tab) {
      commitsTab = tab;

      if (tab === "prs" && pullLoad.state === "idle") {
        void loadPullRequests(commitsToken);
      }

      render();
    },
  });
  const body = el("div", "explorer");

  const widths = mountPanelResizers(
    body,
    { tree: tree.element, inspector: inspector.element },
    storage,
    {
      shownPanels: () =>
        inspectorOpen ? Math.max(1, trailLayout(trail).shown.length) : 1,
      committed: () => render(),
      leftWidth: () => (leftPanel === "commits" ? "commits" : "tree"),
    },
  );

  let appliedLeft: "tree" | "commits" = "tree";

  function leftWidth(): number {
    return leftPanel === "commits" ? widths.commits : widths.tree;
  }

  canvas.element.append(bar.element);
  tree.element.append(
    viewsPanel.element,
    notesPanel.element,
    scanView.element,
    findingsView.element,
    commitsView.element,
  );
  body.append(
    rail.element,
    tree.element,
    canvas.element,
    inspector.element,
    unsavedDialog.element,
  );
  container.replaceChildren(body);

  function emptyGraph(): CanvasGraph {
    return buildCanvasGraph({
      scans: Repository.empty,
      modules: [],
      opened: [],
      disc: () => "grey",
      folded: new Set(),
      focus: null,
      showInferred: true,
    });
  }

  function hoverIn(index: number, name: string | null) {
    const selection = trail.panels[index]?.selection ?? null;

    hovered =
      name !== null && selection?.kind === "module"
        ? { module: selection.id, name }
        : null;
    renderCanvas();
  }

  function followFrom(index: number, relation: "uses" | "usedBy", id: string) {
    trail = updatePanel(trail, index, {
      focusedRow: rowKey({ id, relation }),
    });
    trail = followInTrail(trail, index, relation, id);
    hovered = null;
    render();
  }

  function putTrailOnCanvas() {
    const missing = missingFromCanvas(trail, modules.isOpen);

    if (missing.length > 0) {
      putAllOn(missing);
    }
  }

  function trailKey(action: TrailKeyAction): boolean {
    const index = trail.active;
    const panel = trail.panels[index];
    const rows = lastContents[index]?.rows ?? [];
    const listed = followableRows(rows);
    const keys = listed.map(rowKey);
    const focused = listed.find((row) => rowKey(row) === panel.focusedRow);

    if (action === "up" || action === "down") {
      if (keys.length === 0) {
        return false;
      }

      trail = updatePanel(trail, index, {
        focusedRow: moveFocus(keys, panel.focusedRow, action),
      });
      render();

      return true;
    }

    if (action === "follow") {
      if (focused === undefined) {
        return false;
      }

      if (isFollowed(trail, index, focused.relation, focused.id)) {
        trail = bringBack(trail, index + 1);
        render();
      } else {
        followFrom(index, focused.relation, focused.id);
      }

      return true;
    }

    if (action === "back") {
      if (index === 0) {
        return false;
      }

      const previous = trail.panels[index - 1];

      trail = updatePanel(bringBack(trail, index - 1), index - 1, {
        focusedRow: previous.followed ? rowKey(previous.followed) : null,
      });
      render();

      return true;
    }

    if (action === "tick") {
      const row = flatRows(rows).find(
        (candidate) =>
          candidate.kind === "module" &&
          candidate.follow !== null &&
          focused !== undefined &&
          candidate.id === focused.id &&
          candidate.follow === focused.relation,
      );

      if (row === undefined || row.kind !== "module") {
        return false;
      }

      if (nextCheck(row.state) === "takeOff") {
        takeAllOff(row.ids);
      } else {
        putAllOn(row.ids);
      }

      return true;
    }

    if (action === "close-last") {
      if (trail.panels.length < 2) {
        return false;
      }

      trail = closeTrail(trail, trail.panels.length - 1);
      hovered = null;
      render();

      return true;
    }

    putTrailOnCanvas();

    return true;
  }

  function trailFit(): PanelFit {
    const width = body.clientWidth;

    if (width === 0) {
      return { cap: MAX_PANELS, width: widths.inspector };
    }

    const tree = leftPanel === null ? 0 : leftWidth();
    const available = width - RAIL_WIDTH - tree - CANVAS_FLOOR;

    return panelCapacity(available, widths.inspector, trail.panels.length);
  }

  function trailCapacity(): number {
    return trailFit().cap;
  }

  function syncTrail(selection: Selection) {
    if (selection?.kind === "edge") {
      return;
    }

    const first = trail.panels[0].selection;

    if (first?.kind !== selection?.kind || first?.id !== selection?.id) {
      trail = startTrail(selection, inspectorTab);
    }

    trail = reconcile(trail, knownModules);
    trail = withCapacity(trail, trailCapacity());
  }

  function putAllOn(ids: string[]) {
    for (const id of ids) {
      modules.open(id);
    }

    changed();
  }

  function takeAllOff(ids: string[]) {
    for (const id of ids) {
      modules.close(id);
    }

    changed();
  }

  function resetFilter() {
    pickerFilter = "";
  }

  function resetList() {
    resetFilter();
  }

  function openTab(tab: InspectorTab) {
    if (tab === "dependencies") {
      const selection = state.selection();

      if (selection === null || selection.kind === "edge") {
        return;
      }

      const counts = graph.counts(selection);

      if (counts.uses + counts.usedBy === 0) {
        return;
      }
    }

    if (tab !== inspectorTab) {
      resetFilter();
    }

    inspectorOpen = true;
    inspectorTab = tab;
    render();
  }

  function changed() {
    rebuild();
    record();
  }

  let drawnCount: { open: number; total: number } | null = null;

  function onCanvasCount() {
    return drawnCount ?? { open: modules.count(), total: modules.total() };
  }

  function rebuild() {
    const plan = currentPlan();
    const change = changeInfo;
    const drawn =
      change !== null && change.state === "ok" && change.name === openView
        ? change
        : null;
    const drawnIds =
      drawn === null
        ? null
        : new Set(drawn.drawn.files.map((file) => file.path));

    drawnCount =
      drawnIds === null || drawn === null
        ? null
        : {
            open: new Set([
              ...modules.opened().filter((id) => drawnIds.has(id)),
              ...drawn.marked
                .filter((one) => one.box !== "none")
                .map((one) => one.id),
            ]).size,
            total: drawnIds.size,
          };

    graph = buildCanvasGraph({
      scans: drawn === null ? scans : drawn.drawn,
      modules:
        drawnIds === null
          ? [...loaded.modules, ...(plan?.planned ?? [])]
          : [...drawnIds],
      opened:
        drawn === null || drawnIds === null
          ? [...modules.opened(), ...(plan?.planned ?? [])]
          : [
              ...new Set([
                ...modules.opened().filter((id) => drawnIds.has(id)),
                ...drawn.marked
                  .filter((one) => one.box !== "none")
                  .map((one) => one.id),
              ]),
            ],
      ghosts: plan?.ghosts ?? [],
      disc: (path) => described.get(path)?.disc ?? "grey",
      folded: state.folded(),
      focus: state.focus(),
      showInferred: state.showInferred(),
    });
    state.reconcile(presenceOf(graph));
    titles = new Map(
      graph.lines.map((line) => [line.id, describeLine(line.edges)]),
    );
    endLayoutBusy ??= layoutGate.begin();
    layoutNoted = notedKey();
    layout.request(
      toElk(
        graph,
        measure,
        notedBoxes(),
        barRowCounts(),
        sourcedBoxes(),
        changedBoxes(),
      ),
    );
    render();
  }

  function currentPlan(): PlanOverlay | null {
    const view = openViewValue();

    if (view === null || view.plan !== true) {
      return null;
    }

    if (
      planCache !== null &&
      planCache.view === view &&
      planCache.scans === scans
    ) {
      return planCache.value;
    }

    const value = planOverlay(view, view.resolve(scans), scans);

    planCache = { view, scans, value };

    return value;
  }

  function currentMembers(): InspectorMembers | undefined {
    const plan = currentPlan();

    if (plan !== null) {
      return {
        mark: (module, key) =>
          plan.members.get(module)?.find((entry) => entry.member === key)
            ?.kind ?? null,
        planned: (module) =>
          (plan.members.get(module) ?? [])
            .filter((entry) => !entry.inScan)
            .map((entry) => entry.member),
        start: () => null,
        note: () => null,
        whole: (module) => {
          const kind = plan.proposed.get(module)?.kind;

          return kind === "new" || kind === "removed" ? kind : null;
        },
      };
    }

    const info = changeInfo;

    if (info === null || info.state !== "ok" || info.name !== openView) {
      return undefined;
    }

    const found = loadedMembers(info.members);
    const modifiedHere = (module: string) =>
      info.marked.some(
        (one) =>
          one.id === module &&
          (one.mark === "modified" || one.mark === "renamed"),
      );

    return {
      mark: (module, key) =>
        found === null ? null : (found.marks.get(module)?.get(key) ?? null),
      planned: () => [],
      whole: (module) => {
        const mark = info.marked.find((one) => one.id === module)?.mark;

        return mark === "added" ? "new" : mark === "removed" ? "removed" : null;
      },
      start: (module) => {
        if (found === null) {
          return null;
        }

        const marked = info.marked.find((one) => one.id === module);
        const baseId =
          marked?.mark === "renamed" && marked.from !== undefined
            ? marked.from
            : module;

        {
          const entry = found.start.file(baseId);

          if (entry !== undefined) {
            return entry.members;
          }
        }

        return null;
      },
      note: (module) => {
        if (!modifiedHere(module)) {
          return null;
        }

        if (info.members === "loading") {
          return "Member marks loading";
        }

        if (info.members !== null && "unreadable" in info.members) {
          return `Member marks could not be read for this range: ${info.members.unreadable}`;
        }

        return found === null || found.marks.get(module) === null
          ? "Member marks could not be read for this range"
          : null;
      },
    };
  }

  function notedBoxes(): ReadonlySet<string> {
    const view = openViewValue();

    return view === null ? new Set<string>() : notedPaths(view);
  }

  function notedKey(): string {
    const rows = [...barRowCounts()]
      .filter(([, count]) => count > 0)
      .map(([id, count]) => `${id}:${count}`)
      .sort()
      .join("\n");

    return `${rows}|${[...notedBoxes()].sort().join("\n")}|${[...changedBoxes()].sort().join("\n")}`;
  }

  function changedBoxes(): ReadonlySet<string> {
    return new Set(
      graph.boxes
        .filter(
          (box) =>
            box.kind !== "folder" && currentFreshness().isChanged(box.id),
        )
        .map((box) => box.id),
    );
  }

  function currentFreshness(): FreshnessModel {
    freshnessCache ??= scanModel().freshness;

    return freshnessCache;
  }

  function currentOverlays(): OverlayModel {
    overlaysCache ??= applyFreshness(overlayModel, currentFreshness());

    return overlaysCache;
  }

  function foundBars(id: string) {
    if (currentFreshness().isChanged(id)) {
      return [];
    }

    return tickedMetrics().flatMap((metric) => {
      const value = moduleValue(metric, id);

      return value === null
        ? []
        : [{ label: shortMetric(metric), member: value.member }];
    });
  }

  function barRowCounts(): ReadonlyMap<string, number> {
    const counts = new Map<string, number>();

    for (const box of graph.boxes) {
      if (box.kind === "folder") {
        continue;
      }

      const found = foundBars(box.id);

      counts.set(
        box.id,
        found.length + (memberSources(found) === null ? 0 : 1),
      );
    }

    return counts;
  }

  function sourcedBoxes(): ReadonlySet<string> {
    return new Set(
      graph.boxes
        .filter(
          (box) =>
            box.kind !== "folder" && memberSources(foundBars(box.id)) !== null,
        )
        .map((box) => box.id),
    );
  }

  function reveal(selection: Selection) {
    if (selection === null || selection.kind === "edge") {
      return;
    }

    const visible =
      selection.kind === "folder" ||
      isVisible(filterTree(root, filter, context), selection.id);

    if (visible) {
      for (const folder of compaction.ancestors(selection.id)) {
        expanded.add(folder);
      }

      scrollTarget = selection.id;
    }
  }

  function select(selection: Selection) {
    const previous = state.selection();

    dropNoteFocusUnlessKept(selection);
    dropFocusUnlessKept(selection);

    if (previous?.kind !== selection?.kind || previous?.id !== selection?.id) {
      resetList();
    }

    state.select(selection);

    if (selection?.kind !== "edge") {
      trail = startTrail(selection, inspectorTab);
    }

    hovered = null;
    reveal(selection);
    render();
    record();
  }

  function boxFor(id: string): string {
    return (
      graph.boxes.find(
        (box) =>
          box.id === id ||
          (box.kind === "folder" && id.startsWith(`${box.id}/`)),
      )?.id ?? id
    );
  }

  function dropFocusUnlessKept(selection: Selection) {
    const row = allFindings.find((one) => one.id === orientedFinding);

    if (row === undefined || !keepsFocus(selection, row.record, boxFor)) {
      orientedFinding = null;
    }
  }

  function pickName(id: string) {
    if (!modules.isOpen(id)) {
      modules.open(id);
      changed();
    }

    canvas.centerOn(boxFor(id));
  }

  function toggleFinding(id: string) {
    if (orientedFinding === id) {
      clearFocus();
    } else {
      orientFinding(id);
    }
  }

  function clearFocus() {
    orientedFinding = null;
    render();
  }

  function find(id: string) {
    dropNoteFocusUnlessKept({ kind: "module", id });
    dropFocusUnlessKept({ kind: "module", id });

    if (!modules.isOpen(id)) {
      modules.open(id);
      rebuild();
    }

    const previous = state.selection();

    if (previous?.kind !== "module" || previous.id !== id) {
      resetList();
    }

    state.select({ kind: "module", id });
    hovered = null;
    reveal({ kind: "module", id });
    render();
    canvas.centerOn(boxFor(id));
    record();
  }

  function toggleTree() {
    leftPanel = leftPanel === "files" ? null : "files";
    render();
  }

  function toggleViewsPanel() {
    leftPanel = leftPanel === "views" ? null : "views";
    render();

    if (leftPanel === "views") {
      void refreshFacts();
    }
  }

  async function refreshFacts() {
    const next = new Map<string, ChangeFacts | null>();

    await Promise.all(
      viewList.map(async ({ name, text }) => {
        const parsed = parsedOf(text);

        if (!parsed.ok || parsed.view.change === undefined) {
          return;
        }

        const range = await views
          .changeRange(parsed.view.change.base, parsed.view.change.head)
          .catch(() => null);

        next.set(
          name,
          range === null
            ? null
            : {
                headCommit: range.headCommit,
                baseCommit: range.baseCommit,
                merged: range.merged,
              },
        );
      }),
    );

    viewFacts = next;
    render();
  }

  async function removeSavedView(name: string) {
    const text = viewList.find((entry) => entry.name === name)?.text;

    if (text === undefined) {
      return;
    }

    const wasOpen = name === openView;

    deleting.add(name);

    try {
      await views.remove(name);

      if (name === openView) {
        closeOpenView(name);
      }
    } catch (error) {
      fail(`Could not delete ${name}: ${String(error)}`);

      return;
    } finally {
      deleting.delete(name);
    }

    showUndo(name, text, wasOpen);
    await loadViewList();
    render();
  }

  function showUndo(name: string, text: string, reopen = false) {
    let id: number | null = null;
    let used = false;

    id = post({
      kind: "done",
      text: `Deleted ${name}`,
      action: {
        label: "Undo",
        run() {
          if (used) {
            return;
          }

          used = true;

          if (id !== null) {
            withdraw(id);
            deletionUndos.delete(id);
          }

          void views
            .write(name, text)
            .then(() => loadViewList())
            .then(async () => {
              if (reopen && openView === null && modules.count() === 0) {
                await openSaved(name);
              }
            })
            .then(() => render())
            .catch((error) =>
              fail(`Could not restore ${name}: ${String(error)}`),
            );
        },
      },
    });

    if (id !== null) {
      deletionUndos.add(id);
    }
  }

  async function loadRecent() {
    recentNames = await views.recent().catch(() => []);
    renderBar();
  }

  function noteOpened(name: string) {
    void views
      .recordOpened(name)
      .then(() => loadRecent())
      .catch(() => {});
  }

  async function loadChange(name: string, view: View, token: number) {
    if (view.change === undefined) {
      changeInfo = null;

      return;
    }

    const range = ViewRange.text(view.change);

    if (heldDetail !== null && heldDetail.key !== range) {
      heldDetail = null;
    }

    void loadDetail(name, view.change, range, token);

    const pick =
      commitsOpening === null
        ? null
        : { kind: commitsOpening.kind, ref: commitsOpening.ref };

    changeInfo = { name, range, state: "loading" };
    render();

    const answer = await views
      .changeRange(view.change.base, view.change.head)
      .catch(() => null);

    if (token !== openToken) {
      return;
    }

    commitsOpening = null;

    if (answer === null) {
      changeInfo = { name, range, state: "unavailable" };
      render();

      return;
    }

    if (answer.headCommit === null) {
      changeInfo = { name, range, state: "head-missing" };
      render();

      return;
    }

    if (answer.baseCommit === null) {
      changeInfo = { name, range, state: "base-unknown" };
      render();

      return;
    }

    const files: FileChange[] = [];

    for (const change of answer.changes) {
      if (
        change.status === "A" ||
        change.status === "M" ||
        change.status === "D" ||
        change.status === "T" ||
        change.status === "R"
      ) {
        files.push({
          status: change.status,
          path: change.path,
          ...(change.from === undefined ? {} : { from: change.from }),
        });
      }
    }

    const present = scans;
    const [headOutcome, baseOutcome, marked] = await Promise.all([
      rangeScansAt(answer.headCommit),
      rangeScansAt(answer.baseCommit),
      views.marksOf(view.change.base, view.change.head).catch(() => null),
    ]);

    if (token !== openToken) {
      return;
    }

    if (marked === null || !marked.ok) {
      changeInfo = { name, range, state: "unavailable" };
      render();

      return;
    }

    const headScans = headOutcome?.ok ? headOutcome.value : present;
    const baseScans = baseOutcome?.ok ? baseOutcome.value : null;
    const headUnreadable =
      headOutcome?.ok === false
        ? headOutcome.reason
        : headOutcome === null
          ? "the scan could not be read"
          : undefined;
    const baseUnreadable =
      baseOutcome?.ok === false
        ? baseOutcome.reason
        : baseOutcome === null
          ? "the scan could not be read"
          : undefined;
    const found = marked.value;
    const drawn = unionScans(
      headScans,
      baseScans,
      found.files
        .filter((one) => one.mark === "removed" && one.box === "base")
        .map((one) => one.id),
    );

    const anyModified = found.files.some(
      (one) =>
        (one.mark === "modified" || one.mark === "renamed") &&
        one.box === "current",
    );
    const classified = classify(
      files,
      present.extractions.map((extraction) => extraction.selection),
    );
    const okInfo = {
      name,
      range,
      state: "ok" as const,
      counts:
        classified === null
          ? null
          : {
              onCanvas: onCanvas(classified),
              elsewhere: classified.elsewhere.length,
            },
      marked: found.files,
      unmatched: found.unmatched,
      at: Date.now(),
      headCommit: answer.headCommit,
      pick,
      drawn,
      ...(baseUnreadable === undefined ? {} : { baseUnreadable }),
      ...(headUnreadable === undefined ? {} : { headUnreadable }),
    };

    changeInfo = { ...okInfo, members: anyModified ? "loading" : null };
    rebuild();
    render();
    renderBar();

    if (!anyModified) {
      return;
    }

    const fetched = await views
      .rangeMembers(view.change.base, view.change.head)
      .catch(() => null);

    if (token !== openToken) {
      return;
    }

    changeInfo = {
      ...okInfo,
      members:
        fetched === null
          ? null
          : fetched.ok
            ? {
                marks: fetched.value.marks,
                start: fetched.value.baseScans,
                head: fetched.value.headScans,
              }
            : { unreadable: fetched.reason },
    };
    render();
  }

  async function loadDetail(
    name: string,
    change: ViewChange,
    range: string,
    token: number,
  ) {
    const kind = kindOfChange(change);
    const fetched =
      kind.kind === "commit" ||
      (name === DRAFT_VIEW && (kind.kind === "branch" || kind.kind === "pr"));

    if (!fetched) {
      return;
    }

    const reference =
      kind.kind === "commit"
        ? kind.sha
        : kind.kind === "branch"
          ? kind.name
          : kind.kind === "pr"
            ? String(kind.number)
            : "";
    const reply = await commits
      .changeDetail(kind.kind as "commit" | "branch" | "pr", reference)
      .catch(() => null);

    if (token !== openToken) {
      return;
    }

    heldDetail = {
      key: range,
      commit: kind.kind === "commit" ? (reply?.commit ?? null) : null,
      tip: kind.kind === "branch" ? (reply?.tip ?? null) : null,
      pull: kind.kind === "commit" ? null : (reply?.pull?.pull ?? null),
      defaultRef: reply?.defaultRef ?? null,
    };
    render();
    renderBar();

    const ref = kind.kind === "branch" ? kind.name : change.head;

    if (kind.kind === "commit" || commitFacts.has(ref)) {
      return;
    }

    const found = await commits.refFacts([ref]).catch(() => []);

    if (token !== openToken) {
      return;
    }

    for (const one of found) {
      commitFacts.set(one.ref, one);
    }

    render();
    renderBar();
  }

  function summaryOf(view: View | null): ChangeSummary | null {
    if (view === null || view.change === undefined) {
      return null;
    }

    const change = view.change;
    const held =
      heldDetail !== null && heldDetail.key === ViewRange.text(change)
        ? heldDetail
        : null;
    const known = commitFacts.get(change.head) ?? null;
    const info =
      changeInfo?.state === "ok" && changeInfo.range === ViewRange.text(change)
        ? changeInfo
        : null;

    return summariseChange(
      change,
      {
        commit: held?.commit ?? null,
        tip: held?.tip ?? null,
        pull: held?.pull ?? null,
        defaultBranch: defaultBranchName(held?.defaultRef ?? null),
        ahead: known?.ahead ?? null,
        behind: known?.behind ?? null,
        rows: historyLoad.state === "ready" ? historyLoad.rows : null,
        counts: info?.counts ?? null,
      },
      timeZone,
    );
  }

  function draftSummary(): ChangeSummary | null {
    return openView === DRAFT_VIEW ? summaryOf(openViewValue()) : null;
  }

  async function rangeScansAt(
    commit: string,
  ): Promise<ReadOutcome<Repository> | null> {
    if (commit === currentCommit(scans)) {
      return { ok: true, value: scans };
    }

    if (!rangeScanCache.has(commit)) {
      rangeScanCache.set(commit, await views.scansAt(commit).catch(() => null));
    }

    return rangeScanCache.get(commit) ?? null;
  }

  function changeOverlay(): ChangeOverlay | null {
    const info = changeInfo;

    if (
      info === null ||
      info.state !== "ok" ||
      info.name !== openView ||
      scene === null
    ) {
      return null;
    }

    if (
      overlayCache !== null &&
      overlayCache.info === info &&
      overlayCache.scene === scene
    ) {
      return overlayCache.value;
    }

    const value: ChangeOverlay = {
      marks: new Map(info.marked.map((one) => [one.id, one.mark])),
      from: new Map(
        info.marked.flatMap((one): [string, string][] =>
          one.from === undefined ? [] : [[one.id, one.from]],
        ),
      ),
    };

    overlayCache = { info, scene, value };

    return value;
  }

  function changeFooter(): string {
    const info = changeInfo;

    if (info === null || info.name !== openView) {
      return "";
    }

    switch (info.state) {
      case "loading":
        return "";
      case "unavailable":
        return ` · git could not diff ${info.range}`;
      case "head-missing":
        return ` · head ${info.range.slice(info.range.indexOf("..") + 2)} is not in the repository`;
      case "base-unknown":
        return ` · base ${info.range.slice(0, info.range.indexOf(".."))} is not in the repository`;
      case "ok": {
        const extra = [
          ...(info.unmatched > 0
            ? [`${info.unmatched} changed files matched no file`]
            : []),
          ...(info.headUnreadable === undefined
            ? []
            : [
                `the head could not be read, so added and renamed files may be missing: ${info.headUnreadable}`,
              ]),
          ...(info.baseUnreadable === undefined
            ? []
            : [`removed files could not be marked: ${info.baseUnreadable}`]),
        ];

        return ` · diffed against ${info.range} ${ageText(info.at, Date.now())}${
          extra.length === 0 ? "" : ` (${extra.join(", ")})`
        }`;
      }
    }
  }

  function savedView(): string | null {
    return openView === DRAFT_VIEW ? null : openView;
  }

  function toggleCommitsPanel() {
    if (leftPanel === "commits") {
      leftPanel = null;
      commitsToken += 1;
      stopCommitsWatching();
      render();

      return;
    }

    leftPanel = "commits";
    commitsToken += 1;

    const token = commitsToken;

    historyLoad = { state: "loading", rows: [], problem: "" };
    branchLoad = {
      state: "loading",
      rows: [],
      defaultRef: null,
      total: 0,
      problem: "",
    };
    pullLoad = { state: "idle", status: "ok", detail: "", rows: [] };
    pullsBusy = false;
    commitFacts.clear();
    stopCommitsWatching();
    commitsStops = [
      commits.watchGit(() => refreshGit(token)),
      commits.onFocus(() => refreshPullsOnFocus(token)),
    ];
    render();
    void loadHistory(token);
    void loadBranches(token);

    if (commitsTab === "prs") {
      void loadPullRequests(token);
    }
  }

  function stopCommitsWatching() {
    const stops = commitsStops;

    commitsStops = [];

    for (const stop of stops) {
      stop();
    }
  }

  function refreshGit(token: number) {
    if (token !== commitsToken) {
      return;
    }

    void loadHistory(token, true);
    void loadBranches(token, true);
  }

  function refreshPullsOnFocus(token: number) {
    if (
      token !== commitsToken ||
      leftPanel !== "commits" ||
      commitsTab !== "prs" ||
      pullsBusy
    ) {
      return;
    }

    void refreshPullRequests(token);
  }

  async function loadHistory(token: number, refresh = false) {
    historySeq += 1;

    const seq = historySeq;
    const next = await commits.listHistory().then(
      (reply) => {
        commitsBranch = reply.branch;

        return {
          state: "ready" as const,
          rows: reply.rows,
          problem: "",
        };
      },
      (error) => ({
        state: "failed" as const,
        rows: [],
        problem: String(error instanceof Error ? error.message : error),
      }),
    );

    if (token !== commitsToken || seq !== historySeq) {
      return;
    }

    if (refresh && next.state === "failed") {
      return;
    }

    historyLoad = next;

    if (next.state === "ready") {
      commitsSelection.keepOnly(
        "commit",
        next.rows.map((row) => row.sha),
      );
    }

    render();
  }

  async function loadBranches(token: number, refresh = false) {
    branchSeq += 1;

    const seq = branchSeq;
    const next = await commits.listBranches().then(
      (reply) => ({
        state: "ready" as const,
        rows: reply.rows,
        defaultRef: reply.defaultRef,
        total: reply.total,
        problem: "",
      }),
      (error) => ({
        state: "failed" as const,
        rows: [],
        defaultRef: null,
        total: 0,
        problem: String(error instanceof Error ? error.message : error),
      }),
    );

    if (token !== commitsToken || seq !== branchSeq) {
      return;
    }

    if (refresh && next.state === "failed") {
      return;
    }

    branchLoad = next;

    if (next.state === "ready") {
      commitsSelection.keepOnly(
        "branch",
        next.rows.map((row) => row.name),
      );
    }

    render();
    await loadFacts(
      token,
      next.rows.map((row) => row.name),
    );
  }

  async function refreshPullRequests(token: number) {
    await loadPullRequests(token, true);
  }

  async function loadPullRequests(token: number, keepRows = false) {
    pullsBusy = true;

    if (!keepRows) {
      pullLoad = { state: "loading", status: "ok", detail: "", rows: [] };
    }

    render();

    const next = await commits.listPullRequests().then(
      (reply) => ({
        state: "ready" as const,
        status: reply.status,
        detail: reply.detail,
        rows: reply.status === "ok" ? reply.rows : [],
      }),
      (error) => ({
        state: "ready" as const,
        status: "failed",
        detail: String(error instanceof Error ? error.message : error),
        rows: [],
      }),
    );

    if (token !== commitsToken) {
      return;
    }

    pullsBusy = false;
    pullLoad = next;

    if (next.status === "ok") {
      commitsSelection.keepOnly(
        "pr",
        next.rows.map((row) => row.sha),
      );
    }

    render();
    await loadFacts(
      token,
      next.rows.map((row) => row.sha),
    );
  }

  async function loadFacts(token: number, refs: string[]) {
    if (refs.length === 0) {
      return;
    }

    const found = await commits.refFacts(refs).catch(() => []);

    if (token !== commitsToken) {
      return;
    }

    for (const one of found) {
      commitFacts.set(one.ref, one);
    }

    render();
  }

  function endView(row: PickRow | null) {
    return row === null ? null : { label: row.label, hint: row.sub };
  }

  function loadingText(): string | null {
    const opening = openingNow();

    return opening === null ? null : `Loading ${opening.what}`;
  }

  function openingNow() {
    return commitsOpening !== null &&
      changeInfo?.name === DRAFT_VIEW &&
      changeInfo.state === "loading"
      ? commitsOpening
      : null;
  }

  const openedClasses = new Map<string, Classification | "pending">();

  function openedClassification(
    changes: FileChange[],
    marked: MarkedFile[],
  ): Classification | null {
    const key = `${changes.map((one) => `${one.status}${one.path}`).join("\n")}\0${marked
      .map((one) => `${one.id}${one.mark}${one.box}`)
      .join("\n")}`;
    const held = openedClasses.get(key);

    if (held === undefined) {
      openedClasses.set(key, "pending");

      void views
        .classificationOf(marked, changes)
        .then((classification) => {
          openedClasses.set(key, classification);
          render();
        })
        .catch(() => openedClasses.delete(key));
    }

    return held === undefined || held === "pending" ? null : held;
  }

  function commitsPanelModel() {
    const now = Date.now();
    const present = scans.extractions.map((extraction) => extraction.selection);
    const historyShas = historyLoad.rows.map((row) => row.sha);
    const shaded = commitsSelection.between(historyShas);
    const first = commitsSelection.first();
    const last = commitsSelection.last();
    const picked = commitsSelection.picked();
    const opening = openingNow();
    const openInfo =
      changeInfo?.state === "ok" && changeInfo.name === DRAFT_VIEW
        ? changeInfo
        : null;
    const openedPick = openInfo?.pick ?? null;
    const openedMarked = openInfo?.marked ?? [];
    const endOf = (pick: PickRow): "first" | "last" | null =>
      commitsTab !== "history"
        ? null
        : first?.ref === pick.ref
          ? "first"
          : last?.ref === pick.ref
            ? "last"
            : null;
    const rowOf = (
      pick: PickRow,
      changes: FileChange[] | null,
      pinned: boolean,
      rest: Omit<
        CommitRowView,
        | "pick"
        | "impact"
        | "tip"
        | "held"
        | "pinned"
        | "end"
        | "busy"
        | "classification"
      >,
    ) => {
      const classification =
        openedPick !== null &&
        openedPick.kind === pick.kind &&
        openedPick.ref === pick.ref &&
        changes !== null
          ? (openedClassification(changes, openedMarked) ??
            classify(changes, present))
          : classify(changes, present);
      const end = endOf(pick);
      const heldPick =
        picked !== null && picked.kind === pick.kind && picked.ref === pick.ref;

      return {
        ...rest,
        pick,
        impact: impactText(classification),
        tip: impactTip(classification),
        classification,
        end,
        held: end !== null || heldPick,
        pinned,
        busy:
          opening !== null &&
          opening.kind === pick.kind &&
          opening.ref === pick.ref,
      };
    };
    const historyRows: CommitRowView[] = historyLoad.rows.map((row) =>
      rowOf(commitRow(row), row.changes, false, {
        icon: "commit",
        title: row.subject,
        titleTip: titleTip(row.subject, row.sha, row.author, row.time, now),
        meta: `${row.short} · ${row.author} · ${ageOf(row.time, now)}`,
        chips: row.chips,
        badge: null,
        checks: null,
        shaded: shaded.has(row.sha),
      }),
    );
    const entries: BranchEntry[] = orderBranches(
      branchLoad.rows,
      branchLoad.defaultRef,
      commitFacts,
    );
    const branchRows: CommitRowView[] = entries.map((entry) => {
      const facts = entry.facts;

      return rowOf(branchRow(entry), facts?.changes ?? null, entry.isDefault, {
        icon: "branch",
        title: entry.row.name,
        titleTip: titleTip(
          entry.row.name,
          entry.row.short,
          entry.row.author,
          entry.row.time,
          now,
        ),
        meta: `${facts?.ahead ?? "-"} ahead, ${facts?.behind ?? "-"} behind · ${entry.row.author} · ${ageOf(entry.row.time, now)}`,
        chips: entry.isDefault ? ["default"] : [],
        badge: null,
        checks: null,
        shaded: false,
      });
    });
    const pullRows: CommitRowView[] = pullLoad.rows.map((row) => {
      const facts = commitFacts.get(row.sha) ?? null;

      return rowOf(pullRequestRow(row, facts), facts?.changes ?? null, false, {
        icon: "pull-request",
        title: `#${row.number} ${row.title}`,
        titleTip: titleTip(
          `#${row.number} ${row.title}`,
          row.sha,
          row.author,
          row.time,
          now,
        ),
        meta: `${row.branch} · ${row.author} · ${ageOf(row.time, now)}`,
        chips: [],
        badge: row.draft ? "draft" : null,
        checks: row.checks,
        shaded: false,
      });
    });
    const hide = hideFilter.on();
    const shownHistory = visibleRows<CommitRowView>(historyRows, hide);
    const shownBranches = visibleRows<CommitRowView>(branchRows, hide);
    const shownPulls = visibleRows<CommitRowView>(pullRows, hide);
    const pullNotice =
      pullLoad.state === "ready"
        ? ghNotice(pullLoad.status, pullLoad.detail)
        : null;
    const lists: CommitsPanelModel["lists"] = {
      history: {
        rows: shownHistory.rows,
        hidden: shownHistory.hidden,
        loading: historyLoad.state === "loading",
        notice:
          historyLoad.state === "failed"
            ? `Could not read the history: ${historyLoad.problem}`
            : historyRows.length === 0 && historyLoad.state === "ready"
              ? "No commits"
              : historyLoad.state === "ready" && shownHistory.rows.length === 0
                ? FILTER_EMPTY
                : null,
        note: null,
      },
      branches: {
        rows: shownBranches.rows,
        hidden: shownBranches.hidden,
        loading: branchLoad.state === "loading",
        notice:
          branchLoad.state === "failed"
            ? `Could not read the branches: ${branchLoad.problem}`
            : branchRows.length === 0 && branchLoad.state === "ready"
              ? "No branches"
              : branchLoad.state === "ready" && shownBranches.rows.length === 0
                ? FILTER_EMPTY
                : null,
        note:
          branchLoad.total > branchRows.length
            ? `Showing ${branchRows.length} of ${branchLoad.total} branches`
            : null,
      },
      prs: {
        rows: shownPulls.rows,
        hidden: shownPulls.hidden,
        loading: pullLoad.state !== "ready",
        notice:
          pullNotice ??
          (pullLoad.state === "ready" && pullRows.length === 0
            ? "No open pull requests"
            : pullLoad.state === "ready" && shownPulls.rows.length === 0
              ? FILTER_EMPTY
              : null),
        note: null,
      },
    };

    return {
      branch: commitsBranch,
      mode: commitsSelection.mode(),
      first: endView(first),
      last: endView(last),
      next: commitsSelection.next(),
      guide: commitsSelection.guideLine(
        commitsTab,
        defaultBranchName(branchLoad.defaultRef),
        historyShas,
      ),
      tab: commitsTab,
      pullsBusy,
      hide,
      lists,
    };
  }

  function draftOf(range: ViewChange): View {
    const view = View.of({
      schema_version: 4,
      description: "",
      commit: null,
      steps: [],
      change: {
        base: range.base,
        head: range.head,
        ...(range.name === undefined ? {} : { name: range.name }),
      },
    });

    draftView = view;

    return view;
  }

  function draftRange(): ViewChange | null {
    if (openView !== DRAFT_VIEW) {
      return null;
    }

    const change = viewNamed(DRAFT_VIEW)?.change;

    return change === undefined ? null : { ...change };
  }

  async function openRange(
    base: string,
    head: string,
    what: string,
    name: string,
    row: { kind: PickRow["kind"]; ref: string },
  ) {
    const from = savedView();

    if (from !== null && modified()) {
      promptView = from;
      unsavedDialog.show(
        from,
        `Opening the range closes the open view. ${LOSS_WARNING}`,
        (choice) => void chooseRange(from, base, head, what, name, row, choice),
      );

      return;
    }

    openRangeNow(base, head, what, name, row);
  }

  async function chooseRange(
    from: string,
    base: string,
    head: string,
    what: string,
    name: string,
    row: { kind: PickRow["kind"]; ref: string },
    choice: UnsavedChoice,
  ) {
    if (choice === "save") {
      const written = await writeOpen();

      promptView = null;
      unsavedDialog.hide();

      if (!written || openView !== from) {
        return;
      }

      post({ kind: "done", text: `Saved ${from}` });
    } else {
      promptView = null;
      unsavedDialog.hide();

      if (choice === "cancel") {
        return;
      }
    }

    openRangeNow(base, head, what, name, row);
  }

  function openRangeNow(
    base: string,
    head: string,
    what: string,
    name: string,
    row: { kind: PickRow["kind"]; ref: string },
  ) {
    const view = draftOf({ base, head, name });
    const token = ++openToken;

    commitsOpening = { what, kind: row.kind, ref: row.ref };
    viewNotice = null;
    openView = DRAFT_VIEW;
    pendingLanding = null;
    changeInfo = null;
    setCanvas([], [], null);
    void loadChange(DRAFT_VIEW, view, token);
  }

  function toggleFindingsPanel() {
    leftPanel = leftPanel === "findings" ? null : "findings";
    render();
  }

  function orientFinding(id: string) {
    const row = allFindings.find((one) => one.id === id);

    if (row === undefined) {
      return;
    }

    const group = groupsOf(allFindings, catalog).find((one) =>
      one.rows.some((inner) => inner.id === id),
    );

    if (group !== undefined) {
      openGroups.add(group.key);
    }

    orientedFinding = id;
    render();
  }

  function boxPresent(module: string): boolean {
    const box = boxFor(module);

    return graph.boxes.some((one) => one.id === box);
  }

  function addToView(module: string) {
    if (!modules.isOpen(module)) {
      modules.open(module);
      changed();
    }
  }

  function syncOrientation(): CanvasOrientation | null {
    const row = allFindings.find((one) => one.id === orientedFinding);

    if (row === undefined) {
      orientedFinding = null;
      canvasOrientation = null;
      canvasOrientationKey = "";

      return null;
    }

    if (scene === null) {
      return null;
    }

    const boxIds = new Set(scene.boxes.map((box) => box.id));
    const lines = scene.lines.map((line) => line.id);
    const lit = litSet(row.record, boxFor, lines, boxIds);
    const key = JSON.stringify([row.id, [...lit].sort()]);

    if (key !== canvasOrientationKey || canvasOrientation === null) {
      canvasOrientationKey = key;
      canvasOrientation = { lit, tone: row.severity };
    }

    return canvasOrientation;
  }

  function showScanPanel() {
    leftPanel = "scan";
    render();
    void rereadThenLoadScanConfig();
  }

  function bringCanvasUpToDate() {
    const { planned, button } = scanModel(true);

    if (planned === null || button.disabled) {
      return;
    }

    startRun(planned);
  }

  function bringFindingsUpToDate() {
    const { planned, button } = scanModel(findingsOnlyView);

    if (planned === null || button.disabled) {
      return;
    }

    startRun(planned);
  }

  function startRun(planned: PlannedRun) {
    runPlanned = planned;
    scanHost.run(planned.plan.modules, planned);
  }

  function toggleScanPanel() {
    leftPanel = leftPanel === "scan" ? null : "scan";
    render();

    if (leftPanel === "scan") {
      void rereadThenLoadScanConfig();
    }
  }

  async function rereadThenLoadScanConfig() {
    await scanHost.port.rereadSensors().catch(() => undefined);

    await loadScanConfig();
  }

  async function loadScanConfig() {
    try {
      const read = await scanHost.port.inputs();

      scanConfig =
        read.config ??
        (read.configProblem === null
          ? null
          : registeredDespiteError(read.registeredSensors));
      scanConfigBroken = read.configProblem !== null;
      scanConfigProblem = read.configProblem;
      scanRegisteredSensors = read.registeredSensors;
      scanDescriberRegistered = read.describerRegistered;
    } catch {
      scanConfig = null;
      scanConfigBroken = false;
      scanConfigProblem = null;
      scanRegisteredSensors = [];
      scanDescriberRegistered = false;
    }

    try {
      installedSensors = keepLastGoodSensors(
        installedSensors,
        await scanHost.port.sensorList(),
      );
    } catch (error) {
      installedSensors = keepLastGoodSensors(installedSensors, {
        status: "unavailable",
        reason: String(error),
      });
    }

    try {
      const analysis = await scanHost.port.analysis();

      analysisDisplay = analysis.manifest.display;
      uncheckedKinds = analysis.unchecked;
      uncheckedByLanguage = analysis.uncheckedByLanguage;
    } catch {
      analysisDisplay = undefined;
      uncheckedKinds = undefined;
      uncheckedByLanguage = undefined;
    }

    catalog = buildCatalog(installedSensors);
    refreshHealth();

    overlayModel = buildOverlayModel(loaded.overlays ?? [], {
      sensors: loaded.sensors,
      installed: installedSensors,
      unreadable: loaded.overlaysUnreadable ?? [],
    });

    overlaysCache = null;

    postConditions();
    render();
  }

  async function clearReport(name: string) {
    try {
      await scanHost.port.clearResults(name);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
    }

    scanHost.refresh();
    await loadScanConfig();
  }

  let workStamp: { scans: Repository; text: string } | null = null;

  function workStampOf(): string {
    if (workStamp === null || workStamp.scans !== scans) {
      workStamp = {
        scans,
        text: fingerprint(JSON.stringify([...scans.scannedHashes()])),
      };
    }

    return `${workStamp.text}:${loaded.lastRun ?? ""}`;
  }

  function scanModel(onlyView?: boolean) {
    const ticks = scanHost.ticks();
    const input = {
      scan: scanHost.scan(),
      config: scanConfig,
      configProblem: scanConfigProblem,
      registeredSensors: scanRegisteredSensors,
      describerRegistered: scanDescriberRegistered,
      ...(analysisDisplay === undefined ? {} : { analysisDisplay }),
      ...(uncheckedKinds === undefined ? {} : { uncheckedKinds }),
      ...(uncheckedByLanguage === undefined ? {} : { uncheckedByLanguage }),
      sensors: loaded.sensors,
      lines: { modules: loaded.modules, of: responsibilityOf },
      describedAt,
      ticks:
        onlyView === undefined
          ? {
              ...ticks,
              onlyView: ticks.onlyView && modules.opened().length > 0,
            }
          : { ...ticks, onlyView, describe: false },
      view: { name: savedView(), modules: modules.opened() },
      mode: onlyView === undefined ? resultsMode : "bring",
      runMode: runModeOf(scanHost.running(), runPlanned),
      scans,
      run: scanHost.runState(),
      scanning: scanHost.running(),
      external: scanHost.external?.() ?? false,
      progressText: scanHost.progressText(),
      sensorProgress: scanHost.sensorProgress?.() ?? null,
      extracting: scanHost.extracting?.() ?? false,
      runModules: runPlanned?.modules ?? 0,
      describeProgress: scanHost.describeProgress(),
      describeStop: scanHost.describeStop(),
      describeAsk: scanHost.describeAsk(),
      describeSkipped: scanHost.describeSkipped(),
      runView: scanHost.runView?.() ?? null,
      now: Date.now(),
      installed: installedSensors,
      ...(loaded.freshness === undefined
        ? {}
        : { freshness: loaded.freshness }),
      tests: loaded.tests ?? null,
    };
    const request = planRequestOf(input);

    planFacts = planFactsOf(input);

    const stamp = planStampOf(planFacts);

    planAnswers.ask(request, stamp);

    const answered = {
      ...input,
      plan: planAnswers.answerFor(request, stamp),
    };

    const first = scanPanel(answered);
    const plan = first.planned?.plan;

    if (plan === undefined) {
      return first;
    }

    const scopes = workScopes(plan, installedSensors, workStampOf());

    for (const scope of scopes) {
      plannedWork.ensure(scope);
    }

    const work = plannedWork.answers(scopes);
    const worked =
      Object.keys(work).length === 0 ? answered : { ...answered, work };
    const second = Object.keys(work).length === 0 ? first : scanPanel(worked);

    if (second.estimateRequest === null) {
      return second;
    }

    const estimateStamp = workStampOf();

    estimates.ask(second.estimateRequest, estimateStamp);

    return scanPanel({
      ...worked,
      estimate: estimates.answerFor(second.estimateRequest, estimateStamp),
      estimateFailed: estimates.hasFailed(
        second.estimateRequest,
        estimateStamp,
      ),
    });
  }

  function showTarget(target: ShowTarget) {
    if (target.kind === "sensor") {
      leftPanel = "scan";
      render();
      scanView.reveal(target.name);
      void rereadThenLoadScanConfig();

      return;
    }

    if (!knownModules.has(target.id)) {
      return;
    }

    describing.finish(target.id, { status: "failed", reason: target.reason });
    inspectorOpen = true;
    inspectorTab = "contents";
    select({ kind: "module", id: target.id });
  }

  function openNotes() {
    leftPanel = leftPanel === "notes" ? null : "notes";
    render();
  }

  function dropNoteFocusUnlessKept(selection: Selection) {
    if (noteFocus !== null && !keepsNoteFocus(selection, noteFocus)) {
      noteFocus = null;
    }
  }

  function selectionOf(path: string): Selection {
    return path.endsWith("/")
      ? { kind: "folder", id: path.slice(0, -1) }
      : { kind: "module", id: path };
  }

  function openBubbleForSelection() {
    const path = notePathOf(state.selection());

    if (path !== null) {
      openBubble(path, false);
    }
  }

  function openBubble(path: string, edit: boolean) {
    const view = openViewValue();

    if (
      view === null ||
      openView === DRAFT_VIEW ||
      !notePositions().has(path)
    ) {
      return;
    }

    select(selectionOf(path));
    noteFocus = { path, editing: edit || noteAt(view, path) === null };
    render();
  }

  function saveNoteAt(path: string, text: string) {
    void writeNote(async (view) => setNote(view, path, text, author)).then(
      () => {
        if (noteFocus?.path === path) {
          noteFocus = { path, editing: false };
        }

        render();
      },
    );
  }

  function toggleNote(path: string) {
    if (noteFocus?.path === path) {
      noteFocus = null;
      render();
    } else {
      orientNote(path);
    }
  }

  function land() {
    if (pendingLanding === null) {
      return;
    }

    const name = pendingLanding;

    pendingLanding = null;

    const view = openViewValue();

    if (view === null || openView !== name) {
      return;
    }

    const positions = notePositions();
    const first = view.noteList().find((note) => positions.has(note.module));

    if (first !== undefined) {
      orientNote(first.module, false);
    }
  }

  function notePositions(): Map<string, Rect> {
    const positions = new Map<string, Rect>();

    for (const frame of scene?.frames ?? []) {
      positions.set(`${frame.path}/`, frame.rect);
    }

    for (const box of scene?.boxes ?? []) {
      positions.set(box.kind === "folder" ? `${box.id}/` : box.id, box.rect);
    }

    return positions;
  }

  function noteRowsNow(): NoteRow[] {
    const view = openViewValue();

    return view === null
      ? []
      : noteRows(view, notePositions(), noteFocus?.path ?? null);
  }

  function orientNote(path: string, animate = true) {
    const view = openViewValue();

    if (view === null || noteAt(view, path) === null) {
      return;
    }

    if (!notePositions().has(path)) {
      return;
    }

    select(selectionOf(path));
    noteFocus = { path, editing: false };

    canvas.walkTo(path, { animate });

    render();
  }

  function reorderNotes(summary: string, change: (view: View) => View) {
    const name = savedView();
    const view = openViewValue();

    if (name === null || view === null) {
      return;
    }

    const before = orderOf(view);
    let after: OrderState = before;

    void writeNote(async (current) => {
      const next = change(current);

      after = orderOf(next);

      return next;
    }).then(() => {
      if (JSON.stringify(before) === JSON.stringify(after)) {
        return;
      }

      const mark: Mark = {
        by: author,
        summary,
        order: { view: name, before, after },
      };

      history.record(snapshot(), mark);
      agentLine.show(mark, back);
      publish();
      renderBar();
    });
  }

  async function restoreOrder(view: string, state: OrderState) {
    const current = viewNamed(view);

    if (current === null) {
      return;
    }

    await writeView(view, withOrder(current, state));
    renderBar();
    render();
  }

  function removeNotePath(path: string) {
    const name = savedView();
    const view = openViewValue();
    const held = view === null ? null : noteAt(view, path);

    if (name === null || held === null) {
      return;
    }

    if (noteFocus?.path === path) {
      noteFocus = null;
    }

    void writeNote(async (current) => withoutNote(current, path)).then(() => {
      const mark: Mark = {
        by: author,
        summary: `removed the note on ${path}`,
        note: { view: name, path, text: held.text, by: held.by },
      };

      history.record(snapshot(), mark);
      agentLine.show(mark, back);
      publish();
      renderBar();
    });
  }

  function back() {
    const mark = history.markNow();

    step(history.back());

    if (mark?.note !== undefined) {
      void restoreNote(mark.note);
    }

    if (mark?.order !== undefined) {
      void restoreOrder(mark.order.view, mark.order.before);
    }
  }

  function forward() {
    step(history.forward());

    const mark = history.markNow();

    if (mark?.note !== undefined) {
      void dropNote(mark.note);
    }

    if (mark?.order !== undefined) {
      void restoreOrder(mark.order.view, mark.order.after);
    }
  }

  async function restoreNote(note: NonNullable<Mark["note"]>) {
    const view = viewNamed(note.view);

    if (view === null || noteAt(view, note.path) !== null) {
      return;
    }

    await writeView(note.view, setNote(view, note.path, note.text, note.by));
    renderBar();
    render();
  }

  async function dropNote(note: NonNullable<Mark["note"]>) {
    const view = viewNamed(note.view);

    if (view === null || noteAt(view, note.path) === null) {
      return;
    }

    await writeView(note.view, withoutNote(view, note.path));
    renderBar();
    render();
  }

  function selectionNotes(
    selection: NonNullable<Selection>,
  ): { noted: boolean; open: boolean } | null {
    const view = openViewValue();
    const path = notePathOf(selection);

    return path !== null && view !== null && openView !== DRAFT_VIEW
      ? {
          noted: noteAt(view, path) !== null,
          open: noteFocus?.path === path,
        }
      : null;
  }

  function barOf(selection: Selection): BarModel | null {
    if (selection === null || selection.kind === "edge") {
      return null;
    }

    const counts = graph.counts(selection);

    return {
      kind: selection.kind,
      dependencies: counts.uses + counts.usedBy,
      notes: selectionNotes(selection),
      findings: findingsTone(selection, {
        findings: health.findings,
        modules: loaded.modules,
      }),
      files:
        selection.kind === "folder"
          ? { open: graph.openIn(selection.id), held: graph.held(selection.id) }
          : null,
      focused: state.focus() === selection.id,
      folded: state.folded().has(selection.id),
      inspectorTab: inspectorOpen ? inspectorTab : null,
      planned:
        selection.kind === "module" &&
        currentPlan()?.planned.includes(selection.id) === true,
    };
  }

  function memory(): ViewMemory {
    const live = noteFocus ?? notePending?.focus ?? null;
    const focus = live === null ? null : { ...live };
    const typed =
      noteFocus === null || !noteFocus.editing
        ? null
        : canvas.noteDraft(noteFocus.path);
    const pendingDraft = noteFocus === null ? (notePending?.draft ?? "") : "";

    return {
      expanded: [...expanded],
      filter: { ...filter },
      inspector: {
        open: inspectorOpen,
        tab: inspectorTab,
        trail,
        folds: [...folds],
        pickerFilter,
      },
      note: {
        focus,
        draft:
          focus === null
            ? ""
            : (typed ?? noteSeed?.text ?? (pendingDraft || "")),
      },
      findings: {
        openGroups: [...openGroups],
        onlyThisView: findingsOnlyView,
        oriented: orientedFinding,
      },
      resultsMode,
      commits: { tab: commitsTab, hide: hideFilter.on() },
      scroll: readScroll(body),
    };
  }

  function snapshot(): Snapshot {
    const selection = state.selection();

    return {
      view: openView,
      modules: modules.opened().sort((a, b) => a.localeCompare(b)),
      folded: [...state.folded()].sort((a, b) => a.localeCompare(b)),
      focus: state.focus(),
      selection: selection === null ? null : { ...selection },
      draft: draftRange(),
    };
  }

  function publish() {
    const text = `${JSON.stringify(
      windowStateOf(snapshot(), trail, {
        open: inspectorOpen,
        tab: inspectorTab,
      }),
      null,
      2,
    )}\n`;

    if (text === lastPublished) {
      return;
    }

    lastPublished = text;
    publishWindow(text);
  }

  function record(mark?: Mark): boolean {
    if (batch !== null && mark === undefined) {
      batch.touched = true;
      publish();
      renderBar();

      return false;
    }

    const recorded = history.record(snapshot(), mark);

    if (mark === undefined) {
      agentLine.clear();
    }

    publish();
    renderBar();

    return recorded;
  }

  function canvasContent() {
    return {
      modules: modules.opened(),
      folded: [...state.folded()],
      focus: state.focus(),
    };
  }

  function restoreCanvas(folded: string[], focus: string | null) {
    state.restore(
      [...new Set(folded.map(compaction.canonical))],
      focus === null ? null : compaction.canonical(focus),
    );
  }

  function canonicalSelection(selection: Selection): Selection {
    return selection?.kind === "folder"
      ? { kind: "folder", id: compaction.canonical(selection.id) }
      : selection;
  }

  function setCanvas(ids: string[], folded: string[], focus: string | null) {
    for (const id of modules.opened()) {
      modules.close(id);
    }

    for (const id of ids) {
      modules.open(id);
    }

    restoreCanvas(folded, focus);
    state.clearSelection();
    hovered = null;
    resetList();
    rebuild();
    record();
  }

  function step(snap: Snapshot | null) {
    if (snap === null) {
      return;
    }

    agentLine.clear();

    for (const id of modules.opened()) {
      modules.close(id);
    }

    for (const id of snap.modules) {
      modules.open(id);
    }

    restoreCanvas(snap.folded, snap.focus);

    if (openView === DRAFT_VIEW || snap.draft !== null) {
      openToken += 1;
    }

    const restored = snap.draft === null ? null : draftOf(snap.draft);

    if (restored !== null) {
      openView = DRAFT_VIEW;
    } else {
      if (changeInfo?.name === DRAFT_VIEW) {
        changeInfo = null;
      }

      openView =
        snap.view !== null && viewList.some((entry) => entry.name === snap.view)
          ? snap.view
          : null;
    }

    hovered = null;
    resetList();
    rebuild();
    state.select(canonicalSelection(snap.selection));
    state.reconcile(presenceOf(graph));
    reveal(state.selection());
    render();
    renderBar();

    if (
      restored !== null &&
      snap.draft !== null &&
      (changeInfo?.name !== DRAFT_VIEW ||
        changeInfo.range !== ViewRange.text(snap.draft))
    ) {
      void loadChange(DRAFT_VIEW, restored, openToken);
    }
  }

  function trailNeighbours(): DriveFacts["trail"] {
    const selection = trail.panels[trail.active]?.selection ?? null;

    if (selection === null || selection.kind === "edge") {
      return null;
    }

    const neighbours = new Neighbours(scans, loaded.modules);
    const rows = (uses: boolean) =>
      (selection.kind === "module"
        ? uses
          ? neighbours.usesOf(selection.id)
          : neighbours.usedByOf(selection.id)
        : uses
          ? neighbours.folderUses(selection.id)
          : neighbours.folderUsedBy(selection.id)
      ).map((row) => row.id);

    return { selection, uses: rows(true), usedBy: rows(false) };
  }

  function driveFacts(): DriveFacts {
    return {
      modules: knownModules,
      onCanvas: new Set(modules.opened()),
      folded: state.folded(),
      focus: state.focus(),
      selection: state.selection(),
      canonical: compaction.canonical,
      views: viewList.map((view) => view.name),
      trail: trailNeighbours(),
    };
  }

  async function perform(action: DriveAction): Promise<string | null> {
    switch (action.kind) {
      case "open":
        for (const id of action.ids) {
          modules.open(id);
        }

        changed();

        return null;
      case "close":
        for (const id of action.ids) {
          modules.close(id);
        }

        changed();

        return null;
      case "fold":
        for (const folder of action.folders) {
          if (state.folded().has(folder) === action.off) {
            state.toggleFold(folder);
          }
        }

        changed();

        return null;
      case "focus":
        state.toggleFocus(action.folder);
        changed();

        return null;
      case "select":
        select(action.selection);

        return null;
      case "follow":
        followFrom(trail.active, action.relation, action.id);
        inspectorOpen = true;
        inspectorTab = "dependencies";
        render();

        return null;
      case "open-view": {
        viewNotice = null;
        await openSaved(action.name);

        return viewNotice === null && openView === action.name
          ? null
          : (viewNotice ?? `could not open view ${action.name}`);
      }
      case "clear":
        if (action.target === "all") {
          state.clear();
        } else if (action.target === "modules") {
          for (const id of modules.opened()) {
            modules.close(id);
          }
        } else if (action.target === "folds") {
          state.restore([], state.focus());
        } else if (action.target === "focus") {
          state.restore([...state.folded()], null);
        } else {
          state.clearSelection();
        }

        hovered = null;
        changed();

        return null;
    }
  }

  async function drive(request: DriveRequest): Promise<DriveAnswer> {
    const plan = planDrive(request, driveFacts());

    if ("refuse" in plan) {
      return { status: "refused", reason: plan.refuse };
    }

    const mark: Mark = { by: request.by, summary: plan.summary };
    const followed = plan.apply.some((action) => action.kind === "follow");

    batch = { touched: false };

    try {
      for (const action of plan.apply) {
        const problem = await perform(action);

        if (problem !== null) {
          return { status: "refused", reason: problem };
        }
      }
    } finally {
      batch = null;
    }

    const recorded = record(mark);

    if (recorded) {
      agentLine.show(mark, () => step(history.back()));
    }

    const changedNow = recorded || followed;

    return {
      status: "done",
      summary: changedNow ? plan.summary : "nothing changed",
      changed: changedNow,
    };
  }

  function setViewList(list: { name: string; text: string }[]) {
    viewList = list;
    renderBar();
  }

  async function loadViewList() {
    try {
      const listing = await views.list();

      await remember(listing.views.map((entry) => entry.text));

      listNotice =
        listing.refused.length === 0
          ? null
          : `Could not read saved views: ${listing.refused.join("; ")}`;

      if (listNotice !== null) {
        heldViewKeys.add("view-list");
        post({ kind: "error", text: listNotice, key: "view-list" });
      } else if (heldViewKeys.delete("view-list")) {
        listKnown = true;
        postConditions();
      }

      listKnown = true;
      listProblem = null;
      setViewList(listing.views);

      if (notePending !== null) {
        render();
      }

      void loadRecent();

      if (leftPanel === "views") {
        void refreshFacts();
      }
    } catch (error) {
      listNotice = `Could not list saved views: ${String(error)}`;
      heldViewKeys.add("view-list");
      post({ kind: "error", text: listNotice, key: "view-list" });
      listProblem = String(error);
      listKnown = false;
      renderBar();
    }
  }

  function viewNamed(name: string): View | null {
    const text =
      viewTexts.get(name) ??
      viewList.find((entry) => entry.name === name)?.text;

    if (name === DRAFT_VIEW) {
      return draftView?.clone() ?? null;
    }

    const parsed = text === undefined ? null : parsedOf(text);

    return parsed?.ok ? parsed.view : null;
  }

  function openViewValue(): View | null {
    return openView === null ? null : viewNamed(openView);
  }

  async function writeNote(change: (view: View) => Promise<View>) {
    const name = savedView();
    const view = openViewValue();

    if (name === null || view === null) {
      return;
    }

    await writeView(name, await change(view));
    renderBar();
    render();
  }

  function modified(): boolean {
    const text =
      openView === null
        ? undefined
        : viewList.find((entry) => entry.name === openView)?.text;
    const parsed = text === undefined ? null : parsedOf(text);

    return parsed?.ok === true
      ? viewModified(parsed.view, canvasContent(), scans)
      : false;
  }

  let revertMessage: number | null = null;

  function emptyCanvas() {
    orientedFinding = null;
    noteFocus = null;
    state.clear();
  }

  function closeOpenView(name: string) {
    canvas.resetCamera();
    emptyCanvas();
    openView = null;
    changeInfo = null;
    headingDraft = null;
    pendingLanding = null;
    openToken += 1;
    comparisons.drop(name);

    if (name === DRAFT_VIEW) {
      draftView = null;
    }

    if (revertMessage !== null) {
      withdraw(revertMessage);
      revertMessage = null;
    }

    rebuild();
    record();
    renderBar();
    render();
  }

  async function chooseClear(
    name: string,
    choice: "cancel" | "discard" | "save",
  ) {
    promptView = choice === "save" ? promptView : null;

    if (choice === "cancel") {
      unsavedDialog.hide();

      return;
    }

    if (choice === "save") {
      const written = await writeOpen();

      promptView = null;
      unsavedDialog.hide();

      if (!written || openView !== name) {
        return;
      }
    } else {
      unsavedDialog.hide();
    }

    closeOpenView(name);
    post({
      kind: "done",
      text:
        choice === "save"
          ? `Saved ${name} and closed it.`
          : `Closed ${name}. The saved view is unchanged.`,
    });
  }

  function revert() {
    const name = openView;
    const text =
      name === null ? undefined : viewList.find((e) => e.name === name)?.text;
    const parsed = text === undefined ? null : parsedOf(text);

    if (name === null || parsed === null || !parsed.ok) {
      return;
    }

    if (!viewModified(parsed.view, canvasContent(), scans)) {
      canvas.setCamera("fit");
      renderBar();

      return;
    }

    const before = { ...canvasContent(), camera: canvas.camera() };
    const resolved = parsed.view.resolve(scans);

    if (revertMessage !== null) {
      withdraw(revertMessage);
      revertMessage = null;
    }

    setCanvas(resolved.modules, resolved.folded, resolved.focus);
    canvas.setCamera("fit", endLayoutBusy !== null);
    revertMessage = post({
      kind: "done",
      text: `Reverted ${name} to its saved version.`,
      action: {
        label: "Undo",
        run() {
          if (openView !== name) {
            return;
          }

          setCanvas(before.modules, before.folded, before.focus);
          canvas.setCamera(before.camera, endLayoutBusy !== null);
        },
      },
    });
  }

  let promptView: string | null = null;

  function renderBar() {
    if (promptView !== null && (openView !== promptView || !modified())) {
      promptView = null;
      unsavedDialog.hide();
    }

    bar.render({
      open: savedView(),
      unsaved: openView === DRAFT_VIEW,
      views: dropdownNames(
        viewList.map((entry) => entry.name),
        recentNames,
      ).map((name) => {
        const parsed = parsedOf(
          viewList.find((entry) => entry.name === name)?.text ?? "",
        );

        return {
          name,
          description: parsed.ok ? parsed.view.description : null,
          chip: parsed.ok ? rangeOf(parsed.view) : null,
        };
      }),
      names: viewList.map((entry) => entry.name),
      total: viewList.length,
      openChip: openChipOf()?.text ?? null,
      openChipTitle: openChipOf()?.title ?? null,
      openChangeTitle: draftSummary()?.title ?? null,
      saveDefaults: saveDefaultsOf(),
      openPlan: openViewValue()?.plan === true,
      canBack: history.canBack(),
      listed: listKnown,
      listProblem,
      canForward: history.canForward(),
      backLabel: backLabel(history.markNow()),
      forwardLabel: forwardLabel(history.markNext()),
      canCopy: savedView() !== null,
      canvasEmpty: modules.count() === 0,
      modified: modified(),
      canRevert: modified() || !canvas.fitted(),
      revertLabel: modified()
        ? "Revert to saved"
        : "Back to the saved position",
      openTitle: savedView() === null ? null : (openViewValue()?.title ?? null),
      openDescription:
        savedView() === null ? null : (openViewValue()?.description ?? null),
    });
  }

  function openChipOf(): { text: string; title: string } | null {
    const view = openViewValue();

    if (view?.change === undefined) {
      return null;
    }

    const chip = ViewRange.chip(view.change);
    const summary = summaryOf(view);

    return summary === null ? chip : { text: summary.chip, title: chip.title };
  }

  function saveDefaultsOf() {
    const summary = draftSummary();

    return summary === null
      ? null
      : {
          name: viewNameFrom(summary.title),
          title: summary.title,
          description: summary.saveDescription,
        };
  }

  function renamesFor(name: string, commit: string) {
    return comparisons.renames(name, commit, currentCommit(scans), () =>
      views.renamesSince(commit).catch(() => []),
    );
  }

  async function applyView(
    name: string,
    text: string,
    withRenames: boolean,
    landing = false,
  ) {
    await remember([text]);

    const parsed = parsedOf(text);

    if (!parsed.ok) {
      viewNotice = `${name} is not a valid view: ${parsed.reason}`;
      heldViewKeys.add(`view-invalid:${name}`);
      post({
        kind: "error",
        text: viewNotice,
        key: `view-invalid:${name}`,
      });

      return;
    }

    const { view } = parsed;

    for (const warning of parsed.warnings) {
      post({ kind: "warning", text: `${name}: ${warning}` });
    }

    const token = ++openToken;
    const resolved = view.resolve(scans);
    const missingPicks = resolved.unresolved.filter(
      (entry) => entry.kind === "pick",
    );
    const renames =
      withRenames && view.commit !== null && missingPicks.length > 0
        ? await renamesFor(name, view.commit)
        : [];

    if (token !== openToken) {
      return;
    }

    const known = new Set(loaded.modules);
    const renamed = missingPicks.flatMap((entry) => {
      const target = renames.find(
        (rename) => rename.from === entry.path && known.has(rename.to),
      );

      return target === undefined ? [] : [target.to];
    });

    viewNotice = null;
    heldViewKeys.delete(`view-invalid:${name}`);
    viewTexts.set(name, text);
    openView = name;
    pendingLanding = landing && view.noteList().length > 0 ? name : null;
    changeInfo = null;
    setCanvas(
      [...resolved.modules, ...renamed],
      resolved.folded,
      resolved.focus,
    );
    noteOpened(name);
    void loadChange(name, view, token);
    await compare(name, view, renames, token);
  }

  async function recompare(name: string) {
    const text = viewList.find((view) => view.name === name)?.text;
    const parsed = text === undefined ? null : parsedOf(text);

    if (
      text === undefined ||
      parsed === null ||
      !parsed.ok ||
      openView !== name
    ) {
      return;
    }

    const token = ++openToken;
    const missingPicks = parsed.view
      .resolve(scans)
      .unresolved.filter((entry) => entry.kind === "pick");
    const renames =
      parsed.view.commit !== null && missingPicks.length > 0
        ? await renamesFor(name, parsed.view.commit)
        : [];

    if (token !== openToken) {
      return;
    }

    viewTexts.set(name, text);
    void loadChange(name, parsed.view, token);
    await compare(name, parsed.view, renames, token);
  }

  async function compare(
    name: string,
    view: Parameters<typeof staleReport>[0]["view"] & { title?: string },
    renames: { from: string; to: string }[],
    token: number,
  ) {
    const viewCommit = view.commit;
    const scanCommit = currentCommit(scans);

    if (viewCommit !== null && viewCommit === scanCommit) {
      return;
    }

    await comparisons.compare(
      {
        name,
        title: view.title ?? name,
        viewCommit,
        scanCommit,
        run: async () => {
          const outcome =
            viewCommit === null
              ? null
              : await views.scansAt(viewCommit).catch(() => null);

          return staleReport({
            view,
            now: scans,
            before: outcome?.ok ? outcome.value : null,
            renames,
            reason: outcome !== null && !outcome.ok ? outcome.reason : null,
          });
        },
      },
      (message) => {
        post({
          kind: message.kind,
          text: message.text,
          key: message.key,
          ...(message.update
            ? {
                action: {
                  label: "Update" as const,
                  run: () => comparisons.requestUpdate(name),
                },
              }
            : {}),
        });
      },
    );

    if (token === openToken) {
      render();
    }
  }

  async function requestOpen(name: string, afterOpen?: () => Promise<void>) {
    const from = openView;

    if (from === null || name === from || !modified()) {
      await openSaved(name);
      await afterOpen?.();

      return;
    }

    promptView = from;
    unsavedDialog.show(
      from,
      `Opening ${name} closes ${from}. ${LOSS_WARNING}`,
      (choice) => void chooseOpen(from, name, choice, afterOpen),
    );
  }

  async function chooseOpen(
    from: string,
    name: string,
    choice: UnsavedChoice,
    afterOpen?: () => Promise<void>,
  ) {
    if (choice === "save") {
      const written = await writeOpen();

      promptView = null;
      unsavedDialog.hide();

      if (!written || openView !== from) {
        return;
      }

      post({ kind: "done", text: `Saved ${from}` });
    } else {
      promptView = null;
      unsavedDialog.hide();

      if (choice === "cancel") {
        return;
      }
    }

    await openSaved(name);
    await afterOpen?.();
  }

  async function openSaved(name: string) {
    const text = viewList.find((view) => view.name === name)?.text;

    if (text !== undefined) {
      await applyView(name, text, true, true);
    }
  }

  async function writeView(
    name: string,
    view: ViewFields,
  ): Promise<string | null> {
    const fail = (problem: string) => {
      viewNotice = problem;
      heldViewKeys.add(`view-invalid:${name}`);
      post({ kind: "error", text: problem, key: `view-invalid:${name}` });

      return problem;
    };

    try {
      const text = await visualisation.serialise(view);
      await remember([text]);

      const checked = parsedOf(text);

      if (!checked.ok) {
        return fail(`${name} is not a valid view: ${checked.reason}`);
      }

      viewTexts.set(name, text);
      await views.write(name, text);
      setViewList(
        [
          ...viewList.filter((entry) => entry.name !== name),
          { name, text },
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );

      return null;
    } catch (error) {
      return fail(`Could not save ${name}: ${String(error)}`);
    }
  }

  async function writeOpen(): Promise<boolean> {
    const name = savedView();
    const text = name === null ? undefined : viewTexts.get(name);
    const parsed = text === undefined ? null : parsedOf(text);

    if (name === null || parsed === null || !parsed.ok) {
      return false;
    }

    const clean = viewIsClean(name, parsed.view);

    return (
      (await writeView(name, {
        ...parsed.view,
        commit: clean ? currentCommit(scans) : parsed.view.commit,
        steps: stepsFor(parsed.view.steps, canvasContent(), scans),
      })) === null
    );
  }

  async function saveOpen() {
    const name = openView;

    if (await writeOpen()) {
      post({ kind: "done", text: `Saved ${name}` });
    }
  }

  async function saveDetails(
    from: string,
    name: string,
    title: string | null,
    description: string,
  ): Promise<string | null> {
    let current: string = from;

    if (name !== from) {
      const refused = await renameView(from, name);

      if (refused !== null) {
        return refused;
      }

      current = name;
    }

    const view = viewNamed(current);

    if (view === null) {
      return null;
    }

    const { title: _previous, ...rest } = view;
    const problem = await writeView(current, {
      ...rest,
      ...(title === null ? {} : { title }),
      description,
    });

    if (problem !== null) {
      return problem;
    }

    headingDraft = null;
    renderBar();
    render();
    post({ kind: "done", text: `Saved ${current}` });

    return null;
  }

  async function saveNew(name: string, title: string, description: string) {
    const trimmed = title.trim();
    const draft = openView === DRAFT_VIEW ? openViewValue() : null;
    const problem = await writeView(name, {
      schema_version: 4,
      ...(trimmed === "" ? {} : { title: trimmed }),
      description,
      commit: currentCommit(scans),
      steps: stepsFor([], canvasContent(), scans),
      ...(draft?.change === undefined ? {} : { change: draft.change }),
    });

    if (problem === null) {
      comparisons.drop(name);

      if (draft !== null) {
        draftView = null;

        if (changeInfo?.name === DRAFT_VIEW) {
          changeInfo = { ...changeInfo, name };
        }
      }

      openView = name;
      record();
      noteOpened(name);
      renderBar();
      render();
      post({ kind: "done", text: `Saved ${name}` });
    }

    return problem;
  }

  async function renameView(from: string, to: string) {
    try {
      await views.rename(from, to);
    } catch (error) {
      return String(error);
    }

    const text = viewTexts.get(from);

    viewTexts.delete(from);
    comparisons.drop(from);
    postConditions();

    if (text !== undefined) {
      viewTexts.set(to, text);
    }

    if (openView === from) {
      openView = to;
    }

    history.remap((snap) =>
      snap.view === from ? { ...snap, view: to } : snap,
    );
    setViewList(
      viewList
        .map((view) => (view.name === from ? { ...view, name: to } : view))
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
    render();
    post({ kind: "done", text: `Renamed ${from} to ${to}` });

    return null;
  }

  async function copyLink() {
    const name = savedView();

    if (name === null) {
      return;
    }

    const link = await views.link(name);

    await views.copy(link);
    post({ kind: "done", text: `Copied ${link}` });
  }

  async function openLinkedView() {
    const pending = await views.takePendingView();

    if (pending === null) {
      return;
    }

    await loadViewList();

    const resolved = resolveLinkedView(
      viewList.map((view) => view.name),
      pending,
    );

    if ("open" in resolved) {
      await requestOpen(resolved.open);
    } else {
      fail(resolved.refuse);
    }
  }

  function postConditions() {
    const found: string[] = [];
    const condition = (key: string, kind: MessageKind, text: string) => {
      found.push(key);
      post({ kind, text, key, onOpen: true });
    };

    for (const text of loaded.notices) {
      condition(
        `scan-file:${text}`,
        text.startsWith("recognizer scan exited") ? "error" : "warning",
        text,
      );
    }

    for (const text of health.notices) {
      condition(
        "baseline-unreadable",
        "warning",
        `The baseline cannot be read: ${text.replace(/^baseline: /, "")}`,
      );
    }

    for (const problem of health.policyProblems) {
      condition(
        `policy-problem:${problem.kind}:${problem.subject}`,
        "warning",
        `.recognizer/policy.yaml: ${problem.text}`,
      );
    }

    for (const name of [
      ...(loaded.overlaysUnreadable ?? []),
      ...overlayModel.unreadable,
    ]) {
      condition(
        `overlay-unreadable:${name}`,
        "warning",
        `Overlay ${name} could not be read`,
      );
    }

    const freshness = freshnessMessage(scanModel(true).freshness);

    if (freshness !== null) {
      found.push(freshness.key);
      post({
        kind: "warning",
        text: freshness.text,
        key: freshness.key,
        action: {
          label: freshness.label,
          run: bringCanvasUpToDate,
        },
        extra: { label: "Show in Scan", run: showScanPanel },
      });
    }

    found.push(...heldViewKeys, ...comparisons.heldKeys(currentCommit(scans)));
    if (!listKnown) {
      found.push("view-list");
    }

    reconcileMessages(found);
  }

  function viewIsClean(name: string, view: View): boolean {
    const scanCommit = currentCommit(scans);

    if (view.commit !== null && view.commit === scanCommit) {
      return true;
    }

    const report = comparisons.settled(name, view.commit, scanCommit);

    return report !== null && !hasEntries(report);
  }

  async function update(name: string) {
    if (openView !== name) {
      await requestOpen(name, () => applyUpdate(name));

      return;
    }

    await applyUpdate(name);
  }

  async function applyUpdate(name: string) {
    const text = viewList.find((entry) => entry.name === name)?.text;
    const parsed = text === undefined ? null : parsedOf(text);

    if (openView !== name || parsed === null || !parsed.ok) {
      return;
    }

    const { view } = parsed;
    const report = comparisons.settled(name, view.commit, currentCommit(scans));

    if (report === null) {
      return;
    }

    const dropped = new Set(report.missing.map((missing) => missing.step));
    const replaced = new Map(
      report.missing.flatMap((missing) =>
        missing.kind === "pick" &&
        missing.renamedTo !== null &&
        modules.isOpen(missing.renamedTo)
          ? [[missing.step, missing.renamedTo] as const]
          : [],
      ),
    );
    const picked = new Set(
      view.steps.flatMap((item) => (item.kind === "pick" ? [item.module] : [])),
    );
    const steps: typeof view.steps = [];

    view.steps.forEach((item, index) => {
      const target = replaced.get(index + 1);

      if (target !== undefined) {
        if (!picked.has(target)) {
          picked.add(target);
          steps.push({ kind: "pick", module: target });
        }
      } else if (!dropped.has(index + 1)) {
        steps.push(item);
      }
    });

    for (const id of report.newlyRelevant ?? []) {
      if (modules.isOpen(id) && !picked.has(id)) {
        picked.add(id);
        steps.push({ kind: "pick", module: id });
      }
    }

    const next = view.with({ commit: currentCommit(scans), steps });

    if ((await writeView(name, next)) !== null) {
      return;
    }

    comparisons.drop(name);
    postConditions();
    openToken += 1;

    const resolved = next.resolve(scans);

    setCanvas(resolved.modules, resolved.folded, resolved.focus);
  }

  async function onViewsChanged() {
    await loadViewList();

    if (openView === null || openView === DRAFT_VIEW) {
      return;
    }

    const name = openView;
    const entry = viewList.find((view) => view.name === name);

    if (entry === undefined && deleting.has(name)) {
      return;
    }

    if (entry === undefined) {
      openView = null;
      viewTexts.delete(name);
      comparisons.drop(name);
      postConditions();
      openToken += 1;
      viewNotice = `${name} was deleted from .recognizer/views`;
      post({ kind: "warning", text: viewNotice });
      record();
      render();

      return;
    }

    if (entry.text === viewTexts.get(name)) {
      return;
    }

    await applyView(name, entry.text, true);
  }

  function syncNotes(): CanvasNotes {
    const view = openViewValue();

    if (notedKey() !== layoutNoted) {
      queueMicrotask(() => {
        if (notedKey() !== layoutNoted) {
          layoutNoted = notedKey();
          endLayoutBusy ??= layoutGate.begin();
          layout.request(
            toElk(
              graph,
              measure,
              notedBoxes(),
              barRowCounts(),
              sourcedBoxes(),
              changedBoxes(),
            ),
          );
        }
      });
    }
    const positions = notePositions();

    if (notePending !== null) {
      const pending = notePending;

      if (!keepsNoteFocus(state.selection(), pending.focus)) {
        notePending = null;
      } else if (view !== null && positions.has(pending.focus.path)) {
        notePending = null;
        noteFocus = pending.focus;
        noteSeed =
          pending.draft === ""
            ? null
            : { path: pending.focus.path, text: pending.draft };
      }
    }

    if (noteFocus !== null) {
      const held = view === null ? null : noteAt(view, noteFocus.path);

      if (view === null || !positions.has(noteFocus.path)) {
        noteFocus = null;
      } else if (held === null && !noteFocus.editing) {
        noteFocus = null;
      }
    }

    const focus = noteFocus;
    const held =
      view === null || focus === null ? null : noteAt(view, focus.path);
    if (
      noteSeed !== null &&
      (focus === null || !focus.editing || focus.path !== noteSeed.path)
    ) {
      noteSeed = null;
    }

    const bubbles = bubbleSet(view, positions, focus, noteSeed?.text ?? "");
    const marks = view === null ? new Set<string>() : notedPaths(view);
    const keys = {
      notesOpen: leftPanel === "notes",
      noteActive: held !== null,
      findingsOpen: leftPanel === "findings",
      stepping: held !== null && focus?.editing === false,
    };
    const key = JSON.stringify([[...marks].sort(), focus, bubbles, keys]);

    if (key !== canvasNotesKey || canvasNotes === undefined) {
      canvasNotesKey = key;
      canvasNotes = {
        marks,
        active: focus?.path ?? null,
        bubbles,
        keys,
      };
    }

    return canvasNotes;
  }

  function tickedMetrics(): MetricDescriptor[] {
    return metricTicks.flatMap((key) =>
      currentOverlays().metrics.filter((metric) => metric.key === key),
    );
  }

  function canvasMetrics(): CanvasMetrics {
    const ticked = tickedMetrics();
    const now = Date.now();
    const rows = currentFreshness().rows;

    return {
      groups: currentOverlays().groups.map((group) => {
        const note = freshnessNote(
          group,
          rows.find((row) => row.key === group.name),
          now,
          installedSensors,
        );

        return note === null
          ? group
          : { ...group, notes: [note, ...group.notes] };
      }),
      now,
      ticked,
      valueOf: (metric, boxId) =>
        currentFreshness().isChanged(boxId) ? null : moduleValue(metric, boxId),
    };
  }

  let lastHeading: Heading | null = null;
  let headingDraft: { title: string | null; description: string } | null = null;

  function sameFacts(
    left: readonly string[] | undefined,
    right: readonly string[] | undefined,
  ): boolean {
    return (
      left === right ||
      (left !== undefined &&
        right !== undefined &&
        left.length === right.length &&
        left.every((one, index) => one === right[index]))
    );
  }

  function headingNow(): Heading | null {
    const view = openViewValue();

    if (view === null) {
      lastHeading = null;

      return null;
    }

    const summary = headingDraft === null ? draftSummary() : null;
    const title =
      summary !== null
        ? summary.title
        : headingDraft === null
          ? (view.title ?? null)
          : headingDraft.title;
    const description =
      summary !== null
        ? (summary.lead ?? "")
        : headingDraft === null
          ? view.description
          : headingDraft.description;
    const facts = summary?.facts;

    if (
      lastHeading === null ||
      lastHeading.title !== title ||
      lastHeading.description !== description ||
      !sameFacts(lastHeading.facts, facts)
    ) {
      lastHeading =
        facts === undefined
          ? { title, description }
          : { title, description, facts };
    }

    return lastHeading;
  }

  function renderCanvas() {
    const notes = syncNotes();

    onCount(
      `${onCanvasCount().open} of ${onCanvasCount().total} files on the canvas${changeFooter()}`,
    );

    const selection = state.selection();
    const outlined =
      inspectorOpen && trail.panels.length > 1
        ? new Set(trailModules(trail))
        : null;
    const near = neighbourhoodOf(graph, selection);

    if (near !== null && outlined !== null) {
      for (const id of outlined) {
        near.add(id);
      }
    }

    canvas.render({
      scene,
      selection,
      highlight:
        hovered !== null
          ? emphasisedLines(hovered.module, hovered.name, graph.lines)
          : edgesOf(graph, selection),
      neighbourhood: near,
      trail: outlined,
      bar: barOf(selection),
      titles,
      describe: (id) => descriptionOf(responsibilityOf(id)),
      open: onCanvasCount().open,
      viewOpen: savedView() !== null,
      total: onCanvasCount().total,
      showInferred: state.showInferred(),
      notice: layoutNotice,
      busy: layoutBusy,
      loading: loadingText(),
      notes,
      orientation: syncOrientation(),
      metrics: canvasMetrics(),
      changes: changeOverlay(),
      changed: (id) => currentFreshness().isChanged(id),
      plan: currentPlan(),
      heading: headingNow(),
    });
  }

  function findingsInputs() {
    const scoped = findingsOnlyView;
    const shownFindings = scoped
      ? scopedRows(allFindings, scopeOf(modules.opened()))
      : allFindings;
    const groups = groupsOf(shownFindings, catalog);

    const findingsFresh = scanModel(scoped).freshness;
    const everyChanged =
      scoped &&
      modules.count() > 0 &&
      modules.opened().every((id) => findingsFresh.isChanged(id));
    const noneYet = (sensor: string) =>
      findingsFresh.group(sensor) === "none-yet";
    const shownGroups = everyChanged
      ? []
      : withEmptyGroups(groups, noneYet, catalog);
    const hiddenIn = scoped
      ? scopedRows(hiddenRows, scopeOf(modules.opened()))
      : hiddenRows;
    const hiddenModules = new Set(hiddenIn.map((row) => row.module)).size;
    const findingsLine =
      findingsFresh.findings?.kind === "hidden" || hiddenModules === 0
        ? findingsFresh.findings
        : {
            kind: "hidden" as const,
            text: hiddenText(hiddenModules, !scoped),
            link: "Update them",
          };
    const primary = findingsFresh.action.primary;
    const findingsAction = findingsActionOf(primary, findingsLine?.link ?? "");

    return {
      scoped,
      shownFindings,
      shownGroups,
      noneYet,
      everyChanged,
      findingsLine,
      findingsAction,
    };
  }

  function findingsEmpty(inputs: ReturnType<typeof findingsInputs>) {
    return inputs.everyChanged
      ? "Every file on this canvas changed, so there is nothing current to show."
      : allFindings.length === 0
        ? "No findings for this scan."
        : inputs.shownFindings.length === 0
          ? "No findings on this canvas's files."
          : null;
  }

  function renderFindings(inputs = findingsInputs()) {
    const {
      shownFindings,
      shownGroups,
      noneYet,
      findingsLine,
      findingsAction,
    } = inputs;

    findingsView.render({
      scope: {
        caption: scopeCaption(savedView(), modules.count()),
        on: findingsOnlyView,
      },
      header: findingsHeader(shownFindings),
      freshness:
        findingsLine === null
          ? null
          : {
              text: findingsLine.text,
              action: {
                label: findingsAction.label,
                run: findingsAction.openScan
                  ? showScanPanel
                  : bringFindingsUpToDate,
              },
            },
      noPolicy: loaded.policy === null,
      groups: shownGroups.map((group) => ({
        group,
        open: openGroups.has(group.key),
        cards: openGroups.has(group.key)
          ? group.rows.map((row) => cardOf(row, catalog))
          : [],
        none:
          group.rows.length === 0 || noneYet(ownerOf(catalog, group.key) ?? ""),
      })),
      active: orientedFinding,
      absent: (module) => !boxPresent(module),
      empty: findingsEmpty(inputs),
    });
  }

  function headScansOpen(): Repository {
    const info = changeInfo;

    if (info === null || info.state !== "ok" || info.name !== openView) {
      return Repository.empty;
    }

    return loadedMembers(info.members)?.head ?? Repository.empty;
  }

  function drawnModules(): ReadonlySet<string> {
    const info = changeInfo;

    if (info === null || info.state !== "ok" || info.name !== openView) {
      return new Set();
    }

    const loaded = loadedMembers(info.members);

    if (loaded === null) {
      return new Set();
    }

    return headDrawn({
      scans,
      headCommit: info.headCommit,
      marked: info.marked,
      marks: loaded.marks,
      head: loaded.head,
    });
  }

  function headNoteOpen(): string | null {
    const info = changeInfo;
    const change = openViewValue()?.change;

    if (info === null || info.name !== openView || change === undefined) {
      return null;
    }

    if (info.state === "head-missing") {
      const kind = kindOfChange(change);
      const ref = kind.kind === "pr" ? `pull/${kind.number}/head` : change.head;

      return `The head of this change is not in this repository's local objects, so its files cannot be read. Fetch it, then reopen the view: \`git fetch origin ${ref}\``;
    }

    if (info.state === "ok" && info.headUnreadable !== undefined) {
      return `The head of this change could not be read: ${info.headUnreadable}`;
    }

    return null;
  }

  function inspectorScans(drawn: ReadonlySet<string>, drawnHead: Repository) {
    const base = drawnScans(scans, drawn, drawnHead);
    const info = changeInfo;

    return info !== null && info.state === "ok" && info.name === openView
      ? addedFromHead(base, info.marked, info.drawn)
      : base;
  }

  function renderInspector() {
    const drawn = drawnModules();
    const drawnHead = headScansOpen();
    const headNote = headNoteOpen();
    const contentOf = (index: number) => {
      const panel = trail.panels[index];
      const root = index === 0;

      return inspectorContent(panel.selection, {
        catalog,
        scans: inspectorScans(drawn, drawnHead),
        headNote,
        modules: loaded.modules,
        compaction,
        disc: context.disc,
        findings: (id) => (drawn.has(id) ? [] : health.findings(id)),
        findingRows: (id) =>
          drawn.has(id)
            ? []
            : allFindings.filter((one) => one.record.files.includes(id)),
        onCanvas: modules.isOpen,
        expanded: root ? folds : panel.folds,
        showPrivate,
        tab: root ? inspectorTab : panel.tab,
        counts: graph.counts,
        filter: root ? pickerFilter : panel.filter,
        followed: panel.followed,
        responsibility: withoutDrawnResponsibility(
          (id) => ({
            state: responsibilityOf(id),
            failure: describing.failure(id),
          }),
          drawn,
        ),
        metrics: withoutDrawn(currentOverlays(), drawn).metrics,
        metricsOn: tickedMetrics().length > 0,
        limits: scanConfigBroken
          ? DEFAULT_LIMITS
          : functionLimits(
              scanConfig,
              installedSensors,
              installedSensors?.status === "ok"
                ? (installedSensors.limits ?? null)
                : null,
            ),
        proposed: (id) => currentPlan()?.proposed.get(id) ?? null,
        members: currentMembers(),
      });
    };

    lastContents = trail.panels.map((_, index) => contentOf(index));

    const placed = trailLayout(trail);
    const multi = inspectorOpen && trail.panels.length > 1;

    const leftKey = leftPanel === "commits" ? "commits" : "tree";

    if (leftKey !== appliedLeft) {
      appliedLeft = leftKey;
      body.style.setProperty("--tree-w", `${leftWidth()}px`);
    }

    body.style.setProperty("--inspector-w", `${trailFit().width}px`);
    body.style.setProperty(
      "--inspector-shown",
      String(multi ? placed.shown.length : 1),
    );
    body.style.setProperty(
      "--inspector-strips",
      String(multi ? placed.strips.length + placed.later.length : 0),
    );
    inspector.render(lastContents[0], inspectorOpen, {
      contents: lastContents,
      layout: placed,
      active: trail.active,
      crumbs: crumbs(
        trail,
        compaction,
        (id) => described.get(id)?.disc ?? "grey",
      ),
      focused: trail.panels.map((panel) => panel.focusedRow),
      canPut: missingFromCanvas(trail, modules.isOpen).length > 0,
    });
  }

  let previousPanel: LeftPanel | null = carried?.leftPanel ?? null;
  const panelScroll = new Map<string, number>();
  let pendingPanelScroll: LeftPanel | null = null;

  function rememberPanelScroll() {
    if (previousPanel === null || previousPanel === leftPanel) {
      return;
    }

    const offset = readPanelScroll(body, previousPanel);

    if (offset !== null) {
      panelScroll.set(previousPanel, offset);
    }

    pendingPanelScroll = leftPanel;
  }

  function restorePanelScrollOnShow() {
    if (pendingPanelScroll === null || pendingPanelScroll !== leftPanel) {
      pendingPanelScroll = null;

      return;
    }

    const offset = panelScroll.get(pendingPanelScroll) ?? 0;

    if (offset === 0 || restorePanelScroll(body, pendingPanelScroll, offset)) {
      pendingPanelScroll = null;
    }
  }

  function render() {
    rememberPanelScroll();

    if (opensScanPanel(previousPanel, leftPanel)) {
      tickChanges.change({ kind: "open" });
    }

    previousPanel = leftPanel;

    const filtered = filterTree(root, filter, context);
    const selection = state.selection();

    syncTrail(selection);
    body.classList.toggle("tree-hidden", leftPanel === null);
    tree.element.classList.toggle("views-open", leftPanel === "views");
    tree.element.classList.toggle("notes-open", leftPanel === "notes");
    tree.element.classList.toggle("scan-open", leftPanel === "scan");
    tree.element.classList.toggle("findings-open", leftPanel === "findings");
    tree.element.classList.toggle("commits-open", leftPanel === "commits");

    const noteView = openViewValue();
    const noteTotal = noteTotalOf(noteView);

    freshnessCache = null;
    overlaysCache = null;

    const scanModelNow = scanModel();

    freshnessCache = scanModelNow.freshness;
    scanHost.footer?.(scanModelNow.freshness.footer);
    scanView.render(scanModelNow);
    viewsPanel.render(
      leftPanel === "views"
        ? viewsPanelModel(viewList, scans, viewFacts, parsedOf)
        : null,
      savedView(),
    );
    commitsView.render(leftPanel === "commits" ? commitsPanelModel() : null);

    renderFindings();
    rail.render({
      panel: leftPanel,
      notes: noteTotal,
      scanFailed: scanModelNow.mark,
      findings: badge(allFindings),
      setup: { problems: setupProblems },
    });
    renderTree(filtered, selection);
    body.classList.toggle("inspector-open", inspectorOpen);
    renderCanvas();
    notesPanel.render({
      hasView: noteView !== null && openView !== DRAFT_VIEW,
      rows: noteRowsNow(),
    });
    renderInspector();

    if (scrollTarget !== null) {
      tree.scrollTo(scrollTarget);
      scrollTarget = null;
    }

    restorePanelScrollOnShow();
    lastKeys = progressKeys(progressInput(findingsInputs()));
    publish();
  }

  function renderTree(
    filtered: ReturnType<typeof filterTree>,
    selection: ReturnType<typeof state.selection>,
  ) {
    tree.render({
      title,
      moduleCount: loaded.modules.length,
      filtered,
      described,
      description: (id) => descriptionOf(responsibilityOf(id)),
      expanded,
      selected:
        selection === null || selection.kind === "edge" ? null : selection.id,
      isOpen: modules.isOpen,
      filter,
    });
  }

  function progressInput(findings: ReturnType<typeof findingsInputs>) {
    return {
      findings: {
        line:
          findings.findingsLine === null
            ? null
            : {
                text: findings.findingsLine.text,
                link: findings.findingsLine.link ?? "",
              },
        action: {
          label: findings.findingsAction.label,
          openScan: findings.findingsAction.openScan,
        },
        none: findings.shownGroups.map(
          (group) =>
            group.rows.length === 0 ||
            findings.noneYet(ownerOf(catalog, group.key) ?? ""),
        ),
        everyChanged: findings.everyChanged,
        empty: findingsEmpty(findings),
      },
      overlays: {
        changed: [...changedBoxes()],
        groups: canvasMetrics().groups.map((group) => ({
          name: group.name,
          enabled: group.enabled,
          notes: group.notes,
        })),
      },
    };
  }

  function noteTotalOf(view: ReturnType<typeof openViewValue>) {
    return view === null ? 0 : view.noteList().length;
  }

  function renderProgress() {
    if (lastKeys === null || scrollTarget !== null) {
      render();

      return;
    }

    freshnessCache = null;
    overlaysCache = null;

    const scanModelNow = scanModel();

    freshnessCache = scanModelNow.freshness;
    scanHost.footer?.(scanModelNow.freshness.footer);
    scanView.render(scanModelNow);

    const findings = findingsInputs();
    const keys = progressKeys(progressInput(findings));
    const changed = changedKeys(lastKeys, keys);

    if (changed.findings) {
      renderFindings(findings);
    }

    rail.render({
      panel: leftPanel,
      notes: noteTotalOf(openViewValue()),
      scanFailed: scanModelNow.mark,
      findings: badge(allFindings),
      setup: { problems: setupProblems },
    });

    if (changed.overlays) {
      renderCanvas();
      renderInspector();
    }

    lastKeys = keys;
  }

  function refreshScanAges() {
    freshnessCache = null;
    overlaysCache = null;

    const scanModelNow = scanModel();

    freshnessCache = scanModelNow.freshness;
    scanHost.footer?.(scanModelNow.freshness.footer);
    scanView.refreshAges(scanModelNow);
  }

  function renderDescribed() {
    if (lastKeys === null || scrollTarget !== null) {
      render();

      return;
    }

    freshnessCache = null;
    overlaysCache = null;

    const scanModelNow = scanModel();

    freshnessCache = scanModelNow.freshness;
    scanHost.footer?.(scanModelNow.freshness.footer);
    scanView.render(scanModelNow);

    const findings = findingsInputs();
    const keys = progressKeys(progressInput(findings));

    if (changedKeys(lastKeys, keys).findings) {
      renderFindings(findings);
    }

    rail.render({
      panel: leftPanel,
      notes: noteTotalOf(openViewValue()),
      scanFailed: scanModelNow.mark,
      findings: badge(allFindings),
      setup: { problems: setupProblems },
    });
    renderTree(filterTree(root, filter, context), state.selection());
    renderCanvas();
    renderInspector();

    lastKeys = keys;
  }

  function applyMemory() {
    if (remembered === undefined) {
      return;
    }

    const selection = state.selection();
    const counts =
      selection === null || selection.kind === "edge"
        ? null
        : graph.counts(selection);
    const pruned = pruneMemory(remembered, {
      modules: loaded.modules,
      selection,
      dependenciesShown: counts !== null && counts.uses + counts.usedBy > 0,
      findingIds: new Set(allFindings.map((row) => row.id)),
      findingKept: (id) => {
        const row = allFindings.find((one) => one.id === id);

        return (
          row !== undefined &&
          (selection === null || keepsFocus(selection, row.record, boxFor))
        );
      },
      noteKept: (focus) => keepsNoteFocus(selection, focus),
      groupKeys: new Set(groupsOf(allFindings, catalog).map((g) => g.key)),
      capacity: trailCapacity(),
    });

    expanded.clear();

    for (const path of pruned.expanded) {
      expanded.add(path);
    }

    trail = pruned.inspector.trail;
    inspectorTab = pruned.inspector.tab;
    notePending =
      pruned.note.focus === null
        ? null
        : { focus: pruned.note.focus, draft: pruned.note.draft };
    orientedFinding = pruned.findings.oriented;
    openGroups.clear();

    for (const key of pruned.findings.openGroups) {
      openGroups.add(key);
    }
  }

  function resume(snap: Snapshot) {
    const known = new Set(loaded.modules);
    const isFolder = (id: string) =>
      loaded.modules.some((module) => module.startsWith(`${id}/`));
    const selection = snap.selection;
    const gone = snap.modules.filter((id) => !known.has(id)).length;

    for (const id of snap.modules) {
      modules.open(id);
    }

    restoreCanvas(
      snap.folded.filter(isFolder),
      snap.focus !== null && isFolder(snap.focus) ? snap.focus : null,
    );
    openView = snap.draft === null ? snap.view : DRAFT_VIEW;

    const seeded = snap.draft === null ? null : draftOf(snap.draft);

    rebuild();

    if (
      selection !== null &&
      (selection.kind === "edge" ||
        (selection.kind === "module"
          ? known.has(selection.id)
          : isFolder(selection.id)))
    ) {
      state.select(canonicalSelection(selection));
    }

    state.reconcile(presenceOf(graph));
    applyMemory();
    reveal(state.selection());
    render();
    restoreScroll(body, remembered?.scroll ?? {});
    record();

    if (seeded !== null) {
      void loadChange(DRAFT_VIEW, seeded, ++openToken);
    }

    if (gone > 0) {
      post({
        kind: "info",
        text: `Rescanned: ${gone} ${gone === 1 ? "file" : "files"} on the canvas ${gone === 1 ? "is" : "are"} gone`,
      });
    }
  }

  postConditions();

  if (carried === null) {
    changed();
  } else {
    resume(carried.snapshot);
  }

  const resizeObserver =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          if (inspectorOpen && trailCapacity() !== trail.cap) {
            render();
          }
        });

  resizeObserver?.observe(body);

  const stopUpdating = comparisons.onUpdate((name) => void update(name));
  const ageTick = setInterval(() => {
    canvas.refreshMetricAges(canvasMetrics());
    refreshScanAges();
    scanHost.refreshTrayAges?.();
  }, AGE_TICK_MS);
  const stopDriving = windowPort.onDrive(drive);
  const stopWatching = views.onChanged(() => void onViewsChanged());
  const stopWatchingResponsibilities = responsibilities.onChanged(
    () => void readResponsibilities(),
  );

  void readResponsibilities();
  void loadScanConfig();

  void loadViewList().then(() => {
    if (carried?.snapshot.view != null) {
      void recompare(carried.snapshot.view);
    }
  });

  function openSelectedInEditor() {
    void openInEditor(state.selection(), editor, fail);
  }

  const onUndoKey = (event: KeyboardEvent) => {
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === "z" &&
      !isEditable(event.target) &&
      history.canBack()
    ) {
      event.preventDefault();
      back();
    }
  };

  document.addEventListener("keydown", onUndoKey);

  return {
    toggleTree,
    openSelectedInEditor,
    openLinkedView: () => void openLinkedView(),
    refreshResponsibilities: () => void readResponsibilities(),
    refreshPanel: () => renderProgress(),
    reloadSensors: () => loadScanConfig(),
    setSetupProblems(problems) {
      setupProblems = problems;
      renderProgress();
    },
    show: showTarget,
    carry: () => ({
      history,
      snapshot: snapshot(),
      leftPanel,
      metricTicks,
      camera: canvas.camera(),
      view: memory(),
    }),
    update(next) {
      loaded = next;
      freshnessCache = null;
      overlaysCache = null;
      refreshHealth();
      overlayModel = buildOverlayModel(loaded.overlays ?? [], {
        sensors: loaded.sensors,
        installed: installedSensors,
        unreadable: loaded.overlaysUnreadable ?? [],
      });
      metricTicks = pruneTicks(metricTicks, overlayModel.metrics);
      postConditions();
      render();

      if (askedModules !== null && askedModules !== loaded.modules.join("\n")) {
        void readResponsibilities();
      }
    },
    dispose() {
      document.removeEventListener("keydown", onUndoKey);
      resizeObserver?.disconnect();
      stopWatching();
      stopUpdating();
      clearInterval(ageTick);
      stopDriving();
      agentLine.clear();

      for (const id of deletionUndos) {
        withdraw(id);
      }

      deletionUndos.clear();
      stopWatchingResponsibilities();
      bar.dispose();
    },
  };
}
