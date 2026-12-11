/** 1-based position within a template file. */
export interface Position {
  readonly line: number;
  readonly column: number;
}

export interface TemplateAttribute {
  readonly name: string;
  /** `null` for a bare attribute such as `disabled`. Entities are decoded. */
  readonly value: string | null;
  readonly position: Position;
  /** Position of the first character of the value, if any. */
  readonly valuePosition: Position | null;
}

export interface TemplateElement {
  readonly type: "element";
  readonly name: string;
  readonly attributes: readonly TemplateAttribute[];
  readonly children: readonly TemplateNode[];
  readonly position: Position;
  readonly svg: boolean;
}

export type TextPart =
  | { readonly kind: "static"; readonly text: string }
  | { readonly kind: "expression"; readonly source: string; readonly position: Position };

export interface TemplateText {
  readonly type: "text";
  readonly parts: readonly TextPart[];
  readonly position: Position;
}

export type TemplateNode = TemplateElement | TemplateText;
