export type ColRef = { readonly col: string };

export type Scalar = string | number | boolean | null | Date;

export type Expr = Scalar | ColRef | Query | OpCall;

export type OpCall = readonly [string, ...unknown[]];

export type TableColDef = readonly [string, string];

export type TableRef =
  | string
  | readonly [string | Query | OpCall, string]
  | readonly [string | Query | OpCall, string, readonly TableColDef[]];

export type SelectItem =
  | string
  | readonly [string | OpCall | Query, string]
  | OpCall;

export type OrderOpts = {
  readonly nulls?: 'first' | 'last';
  readonly collate?: string;
};

export type OrderItem =
  | string
  | readonly [string | OpCall | ColRef, 'asc' | 'desc']
  | readonly [string | OpCall | ColRef, 'asc' | 'desc', OrderOpts];

export type InsertValue = Scalar | ColRef | OpCall;

export type WithItem = readonly [string, Query];

export type OnConflict = {
  readonly target: readonly string[];
  readonly doNothing?: true;
  readonly set?: Readonly<Record<string, Expr>>;
};

export interface Query {
  readonly with?: readonly WithItem[];

  readonly select?: readonly SelectItem[];
  readonly distinct?: boolean;
  readonly from?: TableRef | readonly TableRef[];
  readonly join?: JoinSpec | readonly JoinSpec[];
  readonly leftJoin?: JoinSpec | readonly JoinSpec[];
  readonly rightJoin?: JoinSpec | readonly JoinSpec[];
  readonly where?: Expr;
  readonly groupBy?: readonly string[];
  readonly having?: Expr;
  readonly orderBy?: readonly OrderItem[];
  readonly limit?: number;
  readonly offset?: number;
  readonly forUpdate?: boolean;
  readonly skipLocked?: boolean;

  readonly insertInto?: string;
  readonly columns?: readonly string[];
  readonly values?:
    | Readonly<Record<string, InsertValue>>
    | readonly Readonly<Record<string, InsertValue>>[];
  readonly returning?: readonly string[];
  readonly onConflict?: OnConflict;

  readonly update?: string;
  readonly set?: Readonly<Record<string, Scalar | ColRef | OpCall>>;

  readonly deleteFrom?: string | readonly [string, string];

  readonly union?: readonly Query[];
  readonly unionAll?: readonly Query[];
}

export type JoinSpec = readonly [TableRef, Expr];
