// Contract between `@midasjs/compiler` output and the runtime.
// Application code should not import from `@midasjs/core/internal`.
import "./metadata.js";

export {
  compiledDefinition,
  defineCompiled,
  resolveTemplate,
  type CompiledDefinition,
  type CompiledPartial,
  type TemplateFunction,
} from "./compiled.js";
export { View, type ForLocals } from "./view/view.js";
// Decorator metadata readers, for the framework and build tooling.
export {
  behaviorMetadata,
  componentMetadata,
  kindOf,
  moduleMetadata,
  partialName,
  pipeMetadata,
  routerMetadata,
  type ComponentMetadata,
  type EntityKind,
  type PipeMetadata,
} from "./metadata.js";
export { BUILT_IN_PIPES } from "./pipes/built-in.js";
export { pageSelector, pipeName } from "./naming.js";
export { bootIslands, type IslandEntry } from "./islands.js";
export { NOT_FOUND_URL, planStaticRoutes, type StaticPage, type StaticRoutePlan } from "./routing/static.js";
export { beginStaticRender, endStaticRender, staticRenderState, type StaticRenderState } from "./static-render.js";
export {
  ERROR_CODES,
  type CommandErrorCode,
  type DiagnosticCode,
  type ErrorCode,
  type ErrorCodeArea,
  type ErrorCodeGroup,
  type ErrorCodeInfo,
  type RuntimeErrorCode,
} from "./error-codes.js";
