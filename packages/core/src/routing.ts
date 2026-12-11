// Pure route-matching semantics, shared by the runtime and `@midasjs/compiler`.
export {
  joinPaths,
  matchRoutes,
  normalizePath,
  routeParams,
  splitPath,
  type ChildrenOf,
  type MatchedRoute,
  type MatchResult,
  type RouteLike,
} from "./routing/match.js";
export { BUILT_IN_PIPE_CLASSES, PIPE_NAME_PATTERN, pageSelector, pipeName } from "./naming.js";
