import { AbstractComponent, Behavior, Component, Input, Module, Service, type OnInit } from "@midasjs/core";

@Service()
export class LogService {
  readonly entries: string[] = [];
  write(entry: string): void {
    this.entries.push(entry);
  }
}

@AbstractComponent({ view: "./editor-base.html" })
export abstract class EditorBase implements OnInit {
  @Input() title = "";
  status = "new";

  constructor(protected readonly log: LogService) {}

  abstract describe(): string;

  onInit(): void {
    this.status = "ready";
    this.log.write(`init ${this.describe()}`);
  }
}

@Component({ selector: "user-editor" })
export class UserEditorComponent extends EditorBase {
  describe(): string {
    return "user";
  }
}

@Component({ selector: "custom-editor", view: "./custom-editor.html" })
export class CustomEditorComponent extends EditorBase {
  describe(): string {
    return "custom";
  }

  override onInit(): void {
    super.onInit();
    this.status = "customized";
  }
}

/** Records disposals so tests can observe them (Behaviors cannot inject services). */
export const toolbarDisposals: string[] = [];

@Behavior({ view: "./toolbar.behavior.html" })
export class ToolbarBehavior {
  clicks = 0;

  click(): void {
    this.clicks++;
  }

  dispose(): void {
    toolbarDisposals.push(`dispose toolbar ${this.clicks}`);
  }
}

@Component({ selector: "toolbar-host", view: "./toolbar-host.html" })
export class ToolbarHostComponent {
  showSecond = false;

  constructor(
    readonly toolbar: ToolbarBehavior,
    readonly second: ToolbarBehavior,
  ) {}
}

@Component({ selector: "card-host", view: "./partial-host.html" })
export class PartialHostComponent {
  name = "Ada";
  names = ["x", "y"];
}

@Service()
export class GreedyService {
  constructor(readonly toolbar: ToolbarBehavior) {}
}

@Component({ selector: "greedy-host" })
export class GreedyHostComponent {
  constructor(readonly greedy: GreedyService) {}
}

@Module({
  components: [UserEditorComponent, CustomEditorComponent, ToolbarHostComponent, PartialHostComponent, GreedyHostComponent],
  behaviors: [ToolbarBehavior],
  partials: ["./card.partial.html"],
  services: [LogService, GreedyService],
})
export class CompositionModule {}
