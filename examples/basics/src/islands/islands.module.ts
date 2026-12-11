import { Module } from "@midasjs/core";
import { SignupFormComponent } from "./signup-form.component.js";

/**
 * Components used as islands on static pages. An island's bundle contains its
 * declaring module, so keeping this module small keeps island bundles small.
 */
@Module({ components: [SignupFormComponent], exports: [SignupFormComponent] })
export class IslandsModule {}
