// spec/hosting/index.md, "Story: Take it back"; spec/hosting/index.md, "Story: Run a long-lived backend"

export interface RailwayConfig {
  readonly apiUrl: string;
  readonly token: string;
  readonly workspaceId?: string;
  readonly namespace?: string;
}

export interface ProvisionedPostgres {
  readonly projectId: string;
  readonly environmentId: string;
  readonly serviceId: string;
  readonly volumeId: string;
  readonly host: string;
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
  readonly publicUrl: string;
}

export interface ProvisionedService {
  readonly projectId: string;
  readonly environmentId: string;
  readonly serviceId: string;
}

export interface MonthlyFeeQuote {
  readonly resource: "PostgresFee" | "ServiceFee" | "DomainFee";
  readonly providerMonthlyCents: number;
  readonly markupPercent: number;
  readonly quotedMonthlyCents: number;
}

interface GraphQLPayload<T> {
  readonly data?: T;
  readonly errors?: readonly { readonly message?: string }[];
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

/** @throws {never} */
export function quoteMonthlyFee(
  resource: "PostgresFee" | "ServiceFee" | "DomainFee",
  providerMonthlyCents: number,
): MonthlyFeeQuote {
  const markupPercent = 80;
  const quotedMonthlyCents = Math.floor(providerMonthlyCents * (100 + markupPercent) / 100);
  return { resource, providerMonthlyCents, markupPercent, quotedMonthlyCents };
}

async function railwayGraphQL<T>(
  config: RailwayConfig,
  query: string,
  variables: Readonly<Record<string, unknown>> = {},
): Promise<T> {
  const url = `${trimSlash(config.apiUrl)}/graphql/v2`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.token}`,
      "content-type": "application/json",
      ...(config.namespace !== undefined && config.namespace !== "" ? { "x-vibestack-namespace": config.namespace } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const payload = (await response.json()) as GraphQLPayload<T>;
  if (!response.ok || (payload.errors !== undefined && payload.errors.length > 0) || payload.data === undefined) {
    const msg = payload.errors?.map((e) => e.message ?? "graphql error").join("; ") ?? response.statusText;
    throw new Error(`railway graphql failed (${response.status}): ${msg}`);
  }
  return payload.data;
}

export async function createRailwayProject(
  config: RailwayConfig,
  name: string,
): Promise<{ readonly projectId: string; readonly environmentId: string }> {
  const data = await railwayGraphQL<{
    readonly projectCreate: {
      readonly id: string;
      readonly environments?: { readonly edges?: readonly { readonly node: { readonly id: string; readonly name: string } }[] };
    };
  }>(
    config,
    `mutation ProjectCreate($input: ProjectCreateInput!) {
      projectCreate(input: $input) {
        id
        environments { edges { node { id name } } }
      }
    }`,
    { input: { name, ...(config.workspaceId !== undefined ? { workspaceId: config.workspaceId } : {}) } },
  );
  const envId = data.projectCreate.environments?.edges?.[0]?.node.id;
  if (envId === undefined) throw new Error("railway projectCreate returned no default environment");
  return { projectId: data.projectCreate.id, environmentId: envId };
}

export async function provisionRailwayPostgres(
  config: RailwayConfig,
  projectName: string,
): Promise<ProvisionedPostgres> {
  const { projectId, environmentId } = await createRailwayProject(config, projectName);
  const deployed = await railwayGraphQL<{
    readonly templateDeployV2: {
      readonly serviceId: string;
      readonly volumeInstanceId?: string;
      readonly volumeId?: string;
      readonly host?: string;
      readonly port?: number;
      readonly username?: string;
      readonly password?: string;
      readonly database?: string;
      readonly connectionUrl?: string;
      readonly variables?: Readonly<Record<string, string>>;
    };
  }>(
    config,
    `mutation DeployPg($input: TemplateDeployV2Input!) {
      templateDeployV2(input: $input) {
        serviceId
        volumeId
        volumeInstanceId
        host
        port
        username
        password
        database
        connectionUrl
        variables
      }
    }`,
    {
      input: {
        projectId,
        environmentId,
        templateId: "postgres",
        name: "postgres",
      },
    },
  );
  const payload = deployed.templateDeployV2;
  const serviceId = payload.serviceId;
  await railwayGraphQL<unknown>(
    config,
    `mutation SetLimits($input: ServiceInstanceLimitsUpdateInput!) {
      serviceInstanceLimitsUpdate(input: $input)
    }`,
    { input: { serviceId, environmentId, vCPUs: 0.25, memoryGB: 0.5 } },
  );
  const vars = payload.variables ?? {};
  const host = payload.host ?? vars.PGHOST ?? "postgres.proxy.rlwy.net";
  const port = Number(payload.port ?? vars.PGPORT ?? 5432);
  const database = payload.database ?? vars.PGDATABASE ?? "railway";
  const user = payload.username ?? vars.PGUSER ?? "postgres";
  const password = payload.password ?? vars.PGPASSWORD ?? "";
  const publicUrl = payload.connectionUrl ?? vars.DATABASE_PUBLIC_URL ?? `postgresql://${user}:${password}@${host}:${port}/${database}`;
  return {
    projectId,
    environmentId,
    serviceId,
    volumeId: payload.volumeInstanceId ?? payload.volumeId ?? "",
    host,
    port,
    database,
    user,
    password,
    publicUrl,
  };
}

export async function provisionRailwayService(
  config: RailwayConfig,
  projectName: string,
  serviceName: string,
): Promise<ProvisionedService> {
  const { projectId, environmentId } = await createRailwayProject(config, projectName);
  const created = await railwayGraphQL<{ readonly serviceCreate: { readonly id: string } }>(
    config,
    `mutation CreateSvc($input: ServiceCreateInput!) {
      serviceCreate(input: $input) { id }
    }`,
    { input: { projectId, environmentId, name: serviceName } },
  );
  return { projectId, environmentId, serviceId: created.serviceCreate.id };
}

export async function setRailwayServiceSleep(
  config: RailwayConfig,
  serviceId: string,
  environmentId: string,
  sleepApplication: boolean,
): Promise<void> {
  await railwayGraphQL<unknown>(
    config,
    `mutation UpdateSvc($serviceId: String!, $environmentId: String!, $input: ServiceInstanceUpdateInput!) {
      serviceInstanceUpdate(serviceId: $serviceId, environmentId: $environmentId, input: $input)
    }`,
    { serviceId, environmentId, input: { sleepApplication } },
  );
}

export async function createRailwayBackup(
  config: RailwayConfig,
  volumeId: string,
  name: string,
): Promise<{ readonly backupId: string }> {
  const data = await railwayGraphQL<{ readonly volumeInstanceBackupCreate: { readonly id: string } }>(
    config,
    `mutation CreateBackup($volumeInstanceId: String!, $name: String) {
      volumeInstanceBackupCreate(volumeInstanceId: $volumeInstanceId, name: $name) { id }
    }`,
    { volumeInstanceId: volumeId, name },
  );
  return { backupId: data.volumeInstanceBackupCreate.id };
}

export async function restoreRailwayPitr(
  config: RailwayConfig,
  volumeId: string,
  pointInTime: string,
): Promise<{ readonly restoredId: string }> {
  const data = await railwayGraphQL<{ readonly volumeInstancePITRRestore: { readonly id: string } }>(
    config,
    `mutation RestorePitr($volumeInstanceId: String!, $pointInTime: String!) {
      volumeInstancePITRRestore(volumeInstanceId: $volumeInstanceId, pointInTime: $pointInTime) { id }
    }`,
    { volumeInstanceId: volumeId, pointInTime },
  );
  return { restoredId: data.volumeInstancePITRRestore.id };
}
