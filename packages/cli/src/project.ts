import { readdirSync } from "node:fs";
import path from "node:path";
import { applyPlan, unifiedDiff, Workspace } from "@midasjs/compiler";
import { CommandError, type CommandSpec } from "./command.js";
import { TEMPLATES, templateFiles, type TemplateName } from "./templates.js";

function isEmptyOrMissing(directory: string): boolean {
  try {
    return readdirSync(directory).length === 0;
  } catch {
    return true;
  }
}

export const projectCreate: CommandSpec = {
  id: "project.create",
  summary: "Create a new Midas project from a template, including AGENTS.md so coding agents know to use mds.",
  arguments: [{ name: "name", description: "Package name, lowercase with hyphens, e.g. 'my-app'. Also the directory name unless --dir is given." }],
  options: [
    { name: "template", type: "string", description: `Template: ${Object.entries(TEMPLATES).map(([name, summary]) => `'${name}' (${summary})`).join("; ")} Default 'app'.` },
    { name: "dir", type: "string", description: "Directory to create, relative to the current directory. Defaults to the name." },
    { name: "minimal", type: "boolean", description: "Start bare: a root Component, a home page, and a not-found page; no example Service, test, or About page." },
    { name: "dry-run", type: "boolean", description: "List the files that would be created without writing anything." },
  ],
  output: "{ name, template, minimal, directory, dryRun, files: string[], next: string[] }",
  sideEffects: "Creates a new directory with the project's files. Never writes into a non-empty directory. Does not install dependencies.",
  related: ["guide", "capabilities"],
  run(context, args, options) {
    const name = args[0]!;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
      throw new CommandError("INVALID_NAME", `'${name}' must be lowercase letters, digits, and hyphens, e.g. 'my-app'.`, { name });
    }
    const template = (typeof options["template"] === "string" ? options["template"] : "app") as TemplateName;
    if (!(template in TEMPLATES)) {
      throw new CommandError("UNKNOWN_TEMPLATE", `No template named '${template}'.`, { template, templates: Object.keys(TEMPLATES) }, [
        `mds project create ${name} --template app`,
      ]);
    }
    const relativeDirectory = (typeof options["dir"] === "string" ? options["dir"] : name).replace(/\\/g, "/").replace(/\/+$/, "");
    const directory = path.resolve(context.root, relativeDirectory);
    if (!isEmptyOrMissing(directory)) {
      throw new CommandError("TARGET_NOT_EMPTY", `'${relativeDirectory}' already exists and is not empty.`, { directory: relativeDirectory }, [
        `mds project create ${name} --dir ${relativeDirectory}-2`,
      ]);
    }

    const workspace = new Workspace(context.root);
    const minimal = options["minimal"] === true;
    const files = templateFiles(name, template, { minimal });
    for (const [file, content] of Object.entries(files)) {
      workspace.create(path.posix.join(relativeDirectory, file), content, `${template} template`);
    }
    const plan = workspace.plan(`Create ${minimal ? "minimal " : ""}${template} project '${name}' in ${relativeDirectory}/`);
    const next = [`cd ${relativeDirectory}`, "npm install", "npm run dev", "npx mds guide"];
    const listing = plan.changes.map((change) => `  create  ${change.file}`);
    if (options["dry-run"] === true) {
      return {
        result: { name, template, minimal, directory: relativeDirectory, dryRun: true, files: plan.changes.map((change) => change.file), next },
        text: [`Plan: ${plan.summary}`, ...listing, "", plan.changes.map(unifiedDiff).join("\n")].join("\n"),
      };
    }
    applyPlan(context.root, plan);
    return {
      result: { name, template, minimal, directory: relativeDirectory, dryRun: false, files: plan.changes.map((change) => change.file), next },
      text: [`Created: ${plan.summary}`, ...listing, "", "Then:", ...next.map((command) => `  ${command}`)].join("\n"),
    };
  },
};
