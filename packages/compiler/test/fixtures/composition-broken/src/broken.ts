import { AbstractComponent, Behavior, Component, Module, Service } from "@midasjs/core";

@Behavior()
export class HookedBehavior {
  onInit(): void {}
}

@Behavior()
export class StrayBehavior {}

@Service()
export class GreedyService {
  constructor(readonly hooked: HookedBehavior) {}
}

@AbstractComponent()
export class NotAbstract {}

@Component({ selector: "base-page" })
export class BasePage {}

@Component({ selector: "derived-page" })
export class DerivedPage extends BasePage {}

@AbstractComponent({ view: "./labelled.html" })
export abstract class Labelled {
  abstract label: unknown;
}

@Component({ selector: "numbered-label" })
export class NumberedLabel extends Labelled {
  label = 5;
}

@Component({ selector: "card-page", view: "./card-page.html" })
export class CardPage {
  title = "x";
  constructor(readonly greedy: GreedyService) {}
}

@Module({
  components: [BasePage, DerivedPage, NumberedLabel, CardPage],
  behaviors: [HookedBehavior, WidgetBehavior],
  partials: ["./card.partial.html"],
  services: [GreedyService],
})
export class BrokenModule {}

/** Reaches into application state and composes Components: what a Behavior may not do. */
@Behavior({ view: "./widget.behavior.html" })
export class WidgetBehavior {
  constructor(readonly greedy: GreedyService) {}
}
