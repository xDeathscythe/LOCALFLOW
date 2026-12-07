// Account metadata for LocalFlow computers, adapted from Niwa Code src/account/account-flow.js.
// Each signed-in computer publishes itself under unsafeMetadata.localFlow.environments in the shared Clerk account.

export type AccountEnvironment = { id: string; name: string; endpoint: string; secret: string; syncHere: boolean; updatedAt?: string };

type MetadataUser = {
  unsafeMetadata?: Record<string, unknown>;
  reload: () => Promise<MetadataUser>;
  update: (value: { unsafeMetadata: Record<string, unknown> }) => Promise<MetadataUser>;
};
type LocalFlowMetadata = { environments?: Record<string, AccountEnvironment> };

const metadataOf = (user: MetadataUser | null | undefined) => (user?.unsafeMetadata?.localFlow || {}) as LocalFlowMetadata;

export function accountEnvironments(user: MetadataUser | null | undefined): AccountEnvironment[] {
  return Object.values(metadataOf(user).environments || {})
    .filter(environment => environment?.id && environment?.endpoint && environment?.secret)
    .sort((left, right) => String(left.name).localeCompare(String(right.name)));
}

const sameEnvironment = (left: AccountEnvironment | undefined, right: AccountEnvironment) =>
  Boolean(left) && left!.endpoint === right.endpoint && left!.name === right.name && left!.secret === right.secret && Boolean(left!.syncHere) === right.syncHere;

// Read-modify-write on a freshly reloaded user, so two computers saving at once rarely overwrite each other;
// every computer also re-checks its own entry on each refresh and saves it again if it went missing.
export async function saveAccountEnvironment(user: MetadataUser, environment: AccountEnvironment) {
  if (!environment?.id || !environment.endpoint || !environment.secret) throw new Error('The computer link is incomplete.');
  const fresh = await user.reload();
  const unsafeMetadata = fresh.unsafeMetadata || {};
  const localFlow = metadataOf(fresh);
  const environments = { ...(localFlow.environments || {}) };
  const next: AccountEnvironment = { id: environment.id, name: environment.name || 'Computer', endpoint: environment.endpoint, secret: environment.secret, syncHere: Boolean(environment.syncHere), updatedAt: new Date().toISOString() };
  if (sameEnvironment(environments[environment.id], next)) return fresh;
  environments[environment.id] = next;
  return fresh.update({ unsafeMetadata: { ...unsafeMetadata, localFlow: { ...localFlow, environments } } });
}

export async function removeAccountEnvironment(user: MetadataUser, environmentId: string) {
  if (!environmentId) return user;
  const fresh = await user.reload();
  const unsafeMetadata = fresh.unsafeMetadata || {};
  const localFlow = metadataOf(fresh);
  if (!localFlow.environments?.[environmentId]) return fresh;
  const environments = { ...localFlow.environments };
  delete environments[environmentId];
  return fresh.update({ unsafeMetadata: { ...unsafeMetadata, localFlow: { ...localFlow, environments } } });
}
