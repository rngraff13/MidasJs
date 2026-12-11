import { Component, Input, Module, Router } from "@midasjs/core";

@Component({ selector: "report-page", view: "./report.html" })
export class ReportComponent {
  @Input() year = "";
}

@Router({ routes: [{ path: ":year", component: ReportComponent }] })
export class ReportsRouter {}

@Module({ components: [ReportComponent], router: ReportsRouter })
export class ReportsModule {}
