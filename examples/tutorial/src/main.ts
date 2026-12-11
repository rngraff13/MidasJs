import { Application } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { AppModule } from "./app.module.js";

new Application(AppModule).mount(AppComponent, document.getElementById("app")!);
