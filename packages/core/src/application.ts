import { Injector } from "./di/injector.js";
import { componentMetadata } from "./metadata.js";
import { ModuleGraph } from "./module-graph.js";
import { Navigation, type RoutingOptions } from "./routing/navigation.js";
import { Runtime } from "./runtime.js";
import { staticRenderState } from "./static-render.js";
import type { Type } from "./types.js";
import { ComponentHost, type ComponentRef } from "./view/component-host.js";

export interface ApplicationOptions {
  /** Receives errors thrown by event handlers, lifecycle hooks, navigations, and scheduled checks. */
  readonly onError?: (error: unknown) => void;
  /** URL handling for applications whose root module declares a router. */
  readonly routing?: RoutingOptions;
}

const runtimes = new WeakMap<Application, Runtime>();
const mounters = new WeakMap<Application, Mounter>();

type Mounter = <T extends object>(component: Type<T>, container: Element, prepare: (host: ComponentHost<T>) => void) => ComponentRef<T>;

/**
 * @internal Mounts like `Application.mount`, calling `prepare` with the host
 * before the first check (the testing API sets initial inputs this way).
 */
export function mountPrepared<T extends object>(application: Application, component: Type<T>, container: Element, prepare: (host: ComponentHost<T>) => void): ComponentRef<T> {
  return mounters.get(application)!(component, container, prepare);
}

/** @internal The runtime behind an application (framework and build tooling only). */
export function runtimeOf(application: Application): Runtime {
  return runtimes.get(application)!;
}

/**
 * A running Midas application: the root module's graph, the application-scope
 * injector, navigation, and the components mounted into the page.
 */
export class Application {
  private readonly runtime: Runtime;
  private readonly hosts = new Set<ComponentHost>();

  constructor(rootModule: Type, options: ApplicationOptions = {}) {
    const graph = new ModuleGraph(rootModule);
    const injector = new Injector(graph.services, new Map([[Application, this]]), null, "application");
    for (const record of graph.modules.values()) {
      record.injector = injector;
    }
    // While rendering static pages at build time, errors are collected by the build.
    const staticRender = staticRenderState();
    const onError = staticRender ? (error: unknown) => staticRender.errors.push(error) : (options.onError ?? ((error: unknown) => console.error(error)));
    this.runtime = new Runtime(graph, injector, onError);
    runtimes.set(this, this.runtime);
    staticRender?.applications.push(this);
    this.runtime.navigation = new Navigation(this.runtime, graph, options.routing);
    injector.provideValue(Navigation, this.runtime.navigation);
    mounters.set(this, (component, container, prepare) => this.mountHost(component, container, prepare));
  }

  /** The root module this application was created with. */
  get rootModule(): Type {
    return this.runtime.graph.root.type;
  }

  /** The application-scope injector. */
  get injector(): Injector {
    return this.runtime.injector;
  }

  /** Application navigation (routing). */
  get navigation(): Navigation {
    return this.runtime.navigation;
  }

  /**
   * Creates `component` inside `container` and renders it synchronously. When
   * the root module declares a router, the first mount starts routing and
   * performs the initial navigation (await `whenStable()` for it to finish).
   */
  mount<T extends object>(component: Type<T>, container: Element): ComponentRef<T> {
    return this.mountHost(component, container, () => {});
  }

  private mountHost<T extends object>(component: Type<T>, container: Element, prepare: (host: ComponentHost<T>) => void): ComponentRef<T> {
    const { selector } = componentMetadata(component);
    this.runtime.navigation.useDocument(container.ownerDocument);
    const hostElement = container.ownerDocument.createElement(selector);
    container.appendChild(hostElement);
    const host = new ComponentHost(this.runtime, component, hostElement, null);
    prepare(host);
    this.hosts.add(host);
    this.runtime.roots.add(host);
    this.runtime.detectChanges();
    const window = container.ownerDocument.defaultView;
    if (window) {
      this.runtime.navigation.start(window);
    }
    return {
      instance: host.instance,
      hostElement,
      destroy: () => {
        this.hosts.delete(host);
        this.runtime.roots.delete(host);
        host.destroy();
        hostElement.remove();
      },
    };
  }

  /** Checks all mounted components synchronously. */
  detectChanges(): void {
    this.runtime.detectChanges();
  }

  /** Resolves once no change-detection pass is scheduled and no tracked async work (including navigation) is pending. */
  whenStable(): Promise<void> {
    return this.runtime.whenStable();
  }

  /** Destroys every mounted component and stops routing. */
  destroy(): void {
    this.runtime.navigation.stop();
    for (const host of this.hosts) {
      host.destroy();
      host.hostElement.remove();
    }
    this.hosts.clear();
    this.runtime.roots.clear();
    this.runtime.destroyed = true;
  }
}
