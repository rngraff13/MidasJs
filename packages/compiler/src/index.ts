export { BUILT_IN_PIPE_CLASSES } from "@midasjs/core/routing";
export {
  exportFromModule,
  findEntity,
  findRoute,
  importModule,
  includeInModule,
  kebabCase,
  planCreate,
  planExport,
  planInclude,
  planIncludePartial,
  planModuleImport,
  planRouteAdd,
  planRouteGuard,
  type CreatableKind,
  type CreateOptions,
  type ModuleList,
} from "./actions/generators.js";
export {
  findReferences,
  planRemove,
  planRename,
  planRouteRemove,
  type EntityReference,
  type RefactorKind,
  type ReferenceKind,
  type ReferenceReport,
  type RenameOptions,
} from "./actions/refactor.js";
export { planTestCreate, type TestRunner } from "./actions/test-scaffold.js";
export { findRepairs, nearestModule, planRepairs, type Repair } from "./actions/repairs.js";
export { applyAndVerify, type AppliedAction } from "./actions/verify.js";
export { ActionError, applyPlan, unifiedDiff, Workspace, type ActionPlan, type FileChange } from "./actions/workspace.js";
export { discoverTestFiles, relevantTests, testCoverage, type CoverageStatus, type EntityCoverage, type RelevantTest } from "./model/tests.js";
export { CompileError, formatDiagnostic, type Diagnostic, type Severity, type SourceLocation } from "./diagnostics.js";
export { analyzeProject, ProjectConfigError, readProjectConfig, type AnalyzeOptions } from "./model/analyzer.js";
export {
  INDEX_PATH,
  indexStatus,
  loadModel,
  readIndex,
  writeIndex,
  type IndexState,
  type IndexStatus,
  type LoadedModel,
} from "./model/index-store.js";
export {
  flattenRoutes,
  resolveRoute,
  rootRouter,
  type ResolvedStep,
  type RouteResolution,
  type RouteRow,
} from "./model/route-queries.js";
export type * from "./model/schema.js";
export { bindTemplate, type BoundTemplate } from "./template/binder.js";
export { generateTemplateFunction } from "./template/codegen.js";
export { parseTemplate } from "./template/parser.js";
export { transformModule, type TransformHost, type TransformResult } from "./transform/transform.js";
export {
  CONFIG_FILE,
  checkArchitecture,
  readArchitectureConfig,
  type ArchitectureConfig,
  type ArchitectureRule,
  type ColocateRule,
  type ImportRule,
  type InjectRule,
  type RuleSeverity,
} from "./model/rules.js";
export {
  analyzeForEditor,
  type EditorAnalysis,
  type ProbeFile,
  type SourceFileCache,
  type TemplateOwner,
  type TemplateScope,
  type TemplateScopeEntry,
} from "./model/analyzer.js";
export { cursorContext, trailingChain, type CursorContext, type TrailingChain } from "./editor/context.js";
export {
  offsetAt,
  positionAt,
  TemplateEditor,
  type CompletionKind,
  type EditorLocation,
  type TemplateCompletion,
  type TemplateHover,
} from "./editor/service.js";
