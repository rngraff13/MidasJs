import "./metadata.js";

export { Application, type ApplicationOptions } from "./application.js";
export { ChangeDetector } from "./change-detector.js";
export { AbstractComponent, Behavior, Component, Guard, Input, Model, Module, Output, Page, Pipe, Router, Service } from "./decorators.js";
export { Injector } from "./di/injector.js";
export type { RuntimeErrorCode } from "./error-codes.js";
export { MidasError } from "./errors.js";
export { Field, Form, Validators, type FieldValue, type FormFields, type FormValue, type Validator } from "./forms.js";
export type { HasHead, HeadDefinition } from "./head.js";
export { EventEmitter, type EmittedValue, type Listener } from "./event-emitter.js";
export type { InputChange, InputChanges, OnChanges, OnDestroy, OnInit } from "./lifecycle.js";
export type { AbstractComponentOptions, BehaviorOptions, ComponentOptions, ModuleOptions, PageOptions, PipeOptions } from "./metadata.js";
export {
  CurrencyPipe,
  DatePipe,
  JsonPipe,
  LowerPipe,
  NumberPipe,
  PercentPipe,
  UpperPipe,
  type DateFormat,
  type PipeTransform,
} from "./pipes/built-in.js";
export { Navigation, type RoutingOptions } from "./routing/navigation.js";
export type { CanActivate, GuardResult, NavigationContext, Route, RouteParams, RouterOptions, StaticPaths } from "./routing/types.js";
export type { Token, Type } from "./types.js";
export type { ComponentRef } from "./view/component-host.js";
