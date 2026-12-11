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
export { runtimeOf } from "./application.js";
export { bootIslands, type IslandEntry } from "./islands.js";
export { NOT_FOUND_URL, planStaticRoutes, type StaticPage, type StaticRoutePlan } from "./routing/static.js";
export { beginStaticRender, endStaticRender, staticRenderState, type StaticRenderState } from "./static-render.js";
