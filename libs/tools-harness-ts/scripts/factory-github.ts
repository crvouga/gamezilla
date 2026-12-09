export type FactoryIssue = {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
  readonly author: string;
  readonly createdAt: string;
  readonly open: boolean;
};

export type FactoryComment = {
  readonly id: number;
  readonly body: string;
  readonly author: string;
  readonly association: string;
  readonly createdAt: string;
};

export type CheckState = 'pass' | 'fail' | 'pending';

export type FactoryCheck = {
  readonly name: string;
  readonly state: CheckState;
  readonly url: string;
};

export type FactoryPull = {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly headRef: string;
  readonly headSha: string;
  readonly labels: readonly string[];
  readonly author: string;
  readonly isDraft: boolean;
  readonly open: boolean;
  readonly mergeState: string;
  readonly autoMerge: boolean;
  readonly checks: readonly FactoryCheck[];
};

export type FactoryBranch = {
  readonly branch: string;
  readonly sha: string;
};

export type BranchHead = {
  readonly sha: string;
  readonly tree: string;
  readonly date: string;
};

export type NewIssue = {
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
};

export type NewPull = {
  readonly title: string;
  readonly body: string;
  readonly head: string;
  readonly base: string;
  readonly draft?: boolean;
};

export type NewCommit = {
  readonly message: string;
  readonly tree: string;
  readonly parents: readonly string[];
};

export type LabelSpec = {
  readonly name: string;
  readonly color: string;
  readonly description: string;
};

export type FactoryReview = {
  readonly state: string;
  readonly commitId: string;
  readonly author: string;
  readonly body: string;
};

export type NewReview = {
  readonly commitId: string;
  readonly event: 'APPROVE' | 'REQUEST_CHANGES';
  readonly body: string;
};

export type FactoryGitHub = {
  readonly viewer: () => Promise<string>;
  readonly canPush: () => Promise<boolean>;
  readonly openIssues: () => Promise<readonly FactoryIssue[]>;
  readonly issuesSince: (iso: string) => Promise<readonly FactoryIssue[]>;
  readonly issue: (number: number) => Promise<FactoryIssue>;
  readonly openPulls: () => Promise<readonly FactoryPull[]>;
  readonly pull: (number: number) => Promise<FactoryPull>;
  readonly comments: (number: number) => Promise<readonly FactoryComment[]>;
  readonly comment: (id: number) => Promise<FactoryComment | undefined>;
  readonly createComment: (number: number, body: string) => Promise<number>;
  readonly updateComment: (id: number, body: string) => Promise<void>;
  readonly addLabels: (
    number: number,
    labels: readonly string[]
  ) => Promise<void>;
  readonly removeLabel: (number: number, label: string) => Promise<void>;
  readonly labels: () => Promise<readonly string[]>;
  readonly createLabel: (label: LabelSpec) => Promise<void>;
  readonly branchHead: (branch: string) => Promise<BranchHead | undefined>;
  readonly createCommit: (commit: NewCommit) => Promise<string>;
  readonly createBranch: (
    branch: string,
    sha: string
  ) => Promise<'created' | 'exists'>;
  readonly deleteBranch: (branch: string) => Promise<void>;
  readonly branches: (prefix: string) => Promise<readonly FactoryBranch[]>;
  readonly createPull: (pull: NewPull) => Promise<number>;
  readonly enableAutoMerge: (
    number: number,
    deleteBranch: boolean
  ) => Promise<void>;
  readonly disableAutoMerge: (number: number) => Promise<void>;
  readonly mergeQueueEnabled: (branch: string) => Promise<boolean>;
  readonly updateBranch: (number: number) => Promise<void>;
  readonly failedLog: (url: string) => Promise<string>;
  readonly createIssue: (issue: NewIssue) => Promise<number>;
  readonly closeIssue: (number: number) => Promise<void>;
  readonly closePull: (number: number) => Promise<void>;
  readonly pullFiles: (number: number) => Promise<readonly string[]>;
  readonly pullDiff: (number: number) => Promise<string>;
  readonly pullReviews: (number: number) => Promise<readonly FactoryReview[]>;
  readonly submitReview: (number: number, review: NewReview) => Promise<void>;
};
