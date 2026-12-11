import { Application } from "@midasjs/core";
import { AppComponent } from "./app.component.js";
import { AppModule } from "./app.module.js";

const app = new Application(AppModule);
app.mount(AppComponent, document.getElementById("app")!);
