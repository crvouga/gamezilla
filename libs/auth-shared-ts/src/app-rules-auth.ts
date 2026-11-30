export type AppRulesAuth = {
  readonly userId: string;
  readonly accountId: string | null;
  readonly deviceId: string;
  readonly isAnon: boolean;
};
