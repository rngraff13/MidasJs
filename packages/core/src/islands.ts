import { Application, runtimeOf } from "./application.js";
import { MidasError } from "./errors.js";
import { componentMetadata } from "./metadata.js";
import type { Type } from "./types.js";
import { ComponentHost } from "./view/component-host.js";

/** An island Component together with the module that declares it. */
export type IslandEntry = readonly [component: Type, module: Type];

/**
 * Mounts the islands of a statically rendered page. Each `[data-midas-island]`
 * element whose tag matches a registered Component becomes a small,
 * independent application rooted at the Component's declaring module. The
 * build-time HTML is replaced (no hydration); inputs come from
 * `data-midas-inputs`.
 *
 * Called by the island bundles that `@midasjs/compiler` generates.
 */
export function bootIslands(entries: readonly IslandEntry[], root: ParentNode = document): Application[] {
  const registry = new Map<string, IslandEntry>();
  for (const entry of entries) {
    registry.set(componentMetadata(entry[0]).selector, entry);
  }
  const applications: Application[] = [];
  for (const element of Array.from(root.querySelectorAll("[data-midas-island]"))) {
    const entry = registry.get(element.localName);
    if (!entry || !element.isConnected) {
      continue; // unknown, or removed by an enclosing island
    }
    const [component, module] = entry;
    let inputs: Record<string, unknown> = {};
    try {
      inputs = JSON.parse(element.getAttribute("data-midas-inputs") ?? "{}") as Record<string, unknown>;
    } catch {
      throw new MidasError("ISLAND_INPUTS_INVALID", `Island <${element.localName}> has malformed data-midas-inputs.`, {
        selector: element.localName,
      });
    }
    element.removeAttribute("data-midas-island");
    element.removeAttribute("data-midas-inputs");
    element.replaceChildren();
    const application = new Application(module);
    application.navigation.useDocument(element.ownerDocument);
    const runtime = runtimeOf(application);
    const host = new ComponentHost(runtime, component, element, null, { island: true });
    for (const [name, value] of Object.entries(inputs)) {
      if (host.hasInput(name)) {
        host.setInput(name, value);
      }
    }
    runtime.roots.add(host);
    runtime.detectChanges();
    applications.push(application);
  }
  return applications;
}
