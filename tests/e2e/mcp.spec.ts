import { test, expect } from "@playwright/test";
import { createHash, randomBytes } from "node:crypto";

const origin = "http://localhost:3001";
const resource = origin + "/mcp";
const callback = "https://client.example.test/callback";

test("owner grants, upgrades and revokes workspace tool permissions", async ({
  context,
  page,
  request,
}) => {
  await request.post("http://127.0.0.1:4319/reset-passkeys");
  const discovery = await request.get(
    origin + "/.well-known/oauth-authorization-server",
  );
  expect(discovery.status()).toBe(200);
  expect((await discovery.json()).registration_endpoint).toBe(
    origin + "/oauth/register",
  );
  expect((await request.get("http://127.0.0.1:3000/mcp")).status()).toBe(404);
  expect(
    (
      await request.post(resource, {
        data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
      })
    ).status(),
  ).toBe(401);
  const resourceMetadata = await request.get(
    origin + "/.well-known/oauth-protected-resource/mcp",
  );
  expect((await resourceMetadata.json()).scopes_supported).toEqual([
    "lists:read",
  ]);
  const register = () =>
    request.post(origin + "/oauth/register", {
      data: {
        client_name: "ChatGPT fixture",
        redirect_uris: [callback],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
    });
  const client = await register();
  expect(client.status()).toBe(201);
  const { client_id: clientId } = await client.json();
  const authorize = (id: string, scope = "lists:read lists:append") => {
    const verifier = randomBytes(32).toString("base64url");
    const params = new URLSearchParams({
      client_id: id,
      response_type: "code",
      redirect_uri: callback,
      resource,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope,
      state: "fixture",
    });
    return { url: origin + "/oauth/authorize?" + params, verifier };
  };
  const flow = authorize(clientId);
  await page.goto(flow.url);
  await expect(
    page.getByRole("heading", { name: "Sign in to connect Controlfreak" }),
  ).toBeVisible();
  expect(
    (
      await page.request.post(flow.url, {
        form: { list: "mcp-allowed" },
        headers: { Origin: origin },
      })
    ).status(),
  ).toBe(401);
  await page.getByRole("link", { name: "Continue with your passkey" }).click();
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page
    .getByLabel("Setup or recovery code")
    .fill("synthetic-passkey-bootstrap-code");
  await page
    .getByRole("button", { name: "Create owner passkey", exact: true })
    .click();
  await page.getByLabel("I saved my recovery code").check();
  await page
    .getByRole("button", { name: "Open Controlfreak", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Allow Controlfreak access" }),
  ).toBeVisible();
  await expect(
    page.getByText(/Callback host: client\.example\.test/),
  ).toBeVisible();
  expect(
    (
      await page.request.post(origin + "/api/v1/batches", {
        headers: { Origin: origin, "Idempotency-Key": "mcp-e2e-seed" },
        data: {
          version: 1,
          operations: [
            {
              op: "lists.create",
              id: "mcp-allowed",
              data: { title: "MCP approved list", kind: "todo" },
            },
            {
              op: "lists.create",
              id: "mcp-private",
              data: { title: "MCP private list", kind: "todo" },
            },
          ],
        },
      })
    ).status(),
  ).toBe(200);
  await page.reload();
  expect(
    (
      await page.request.post(flow.url, {
        form: { list: "mcp-allowed" },
        headers: { Origin: "https://other.example.test" },
      })
    ).status(),
  ).toBe(403);
  await page.route(callback + "?*", (route) => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ body: "Callback reached" });
  });
  await page.getByLabel(/MCP approved list/).check();
  await page.getByLabel("Also allow adding items to these lists").check();
  await page.getByRole("button", { name: "Allow access" }).click();
  await expect(page.getByText("Callback reached")).toBeVisible();
  const code = new URL(page.url()).searchParams.get("code");
  expect(code).toBeTruthy();
  const token = await request.post(origin + "/oauth/token", {
    form: {
      client_id: clientId,
      grant_type: "authorization_code",
      redirect_uri: callback,
      code: code!,
      code_verifier: flow.verifier,
      resource,
    },
  });
  expect(token.status(), await token.text()).toBe(200);
  const { access_token: accessToken, refresh_token: refreshToken } =
    await token.json();
  expect(refreshToken).toBeTruthy();
  const mcp = (method: string, params?: object) =>
    request.post(resource, {
      headers: {
        Authorization: "Bearer " + accessToken,
        Accept: "application/json, text/event-stream",
      },
      data: { jsonrpc: "2.0", id: 1, method, params },
    });
  const tools = await mcp("tools/list");
  expect(tools.status()).toBe(200);
  expect(
    (await tools.json()).result.tools.map(
      (entry: { name: string }) => entry.name,
    ),
  ).toEqual(["list_targets", "list_items", "append_items"]);
  const call = async (name: string, args: object) =>
    (await (await mcp("tools/call", { name, arguments: args })).json()).result;
  expect(
    (await call("list_targets", {})).structuredContent.lists.map(
      (entry: { id: string }) => entry.id,
    ),
  ).toEqual(["mcp-allowed"]);
  expect((await call("list_items", { listId: "mcp-private" })).isError).toBe(
    true,
  );
  const append = {
    listId: "mcp-allowed",
    requestId: "fixture-retry",
    items: [{ title: "Synthetic chat task" }],
  };
  const receipt = (await call("append_items", append)).structuredContent;
  expect(receipt.appliedCount).toBe(1);
  expect((await call("append_items", append)).structuredContent).toEqual(
    receipt,
  );
  expect(
    (await call("list_items", { listId: "mcp-allowed" })).structuredContent
      .items,
  ).toHaveLength(1);
  expect(
    (
      await request.get(origin + "/api/v1/workspace", {
        headers: { Authorization: "Bearer " + accessToken },
      })
    ).status(),
  ).toBe(401);
  await page.goto(origin + "/oauth/connections");
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText("No active connections.")).toBeVisible();
  expect((await mcp("tools/list")).status()).toBe(403);
  const refresh = await request.post(origin + "/oauth/token", {
    form: {
      client_id: clientId,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    },
  });
  expect(refresh.status()).toBe(400);
  expect((await refresh.json()).error).toBe("invalid_grant");

  const readonlyClient = await register();
  expect(readonlyClient.status()).toBe(201);
  const { client_id: readonlyClientId } = await readonlyClient.json();
  const readonlyFlow = authorize(readonlyClientId);
  await page.goto(readonlyFlow.url);
  await page.getByLabel(/MCP approved list/).check();
  await expect(
    page.getByLabel("Also allow adding items to these lists"),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Allow access" }).click();
  await expect(page.getByText("Callback reached")).toBeVisible();
  const readonlyToken = await request.post(origin + "/oauth/token", {
    form: {
      client_id: readonlyClientId,
      grant_type: "authorization_code",
      redirect_uri: callback,
      code: new URL(page.url()).searchParams.get("code")!,
      code_verifier: readonlyFlow.verifier,
      resource,
    },
  });
  expect(readonlyToken.status(), await readonlyToken.text()).toBe(200);
  const readGrant = await readonlyToken.json();
  expect(readGrant.scope).toBe("lists:read");
  const readonlyTools = await request.post(resource, {
    headers: {
      Authorization: "Bearer " + readGrant.access_token,
      Accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(
    (await readonlyTools.json()).result.tools.map(
      (tool: { name: string }) => tool.name,
    ),
  ).toEqual(["list_targets", "list_items"]);
  const workspaceClient = await register();
  expect(workspaceClient.status()).toBe(201);
  const { client_id: workspaceClientId } = await workspaceClient.json();
  const workspaceFlow = authorize(workspaceClientId, "lists:read");
  await page.goto(workspaceFlow.url);
  await expect(
    page.getByRole("button", { name: "Allow full workspace access" }),
  ).toBeVisible({ timeout: 1500 });
  await page
    .getByRole("button", { name: "Allow full workspace access" })
    .click();
  await expect(page.getByText("Callback reached")).toBeVisible();
  const workspaceToken = await request.post(origin + "/oauth/token", {
    form: {
      client_id: workspaceClientId,
      grant_type: "authorization_code",
      redirect_uri: callback,
      code: new URL(page.url()).searchParams.get("code")!,
      code_verifier: workspaceFlow.verifier,
      resource,
    },
  });
  expect(workspaceToken.status(), await workspaceToken.text()).toBe(200);
  const tokenData = await workspaceToken.json();
  expect(tokenData.scope.split(" ")).toEqual([
    "lists:read",
    "lists:append",
    "workspace:manage",
  ]);
  const invoke = async (
    name: string,
    args: object,
    token = tokenData.access_token,
  ) =>
    (
      await (
        await request.post(resource, {
          headers: {
            Authorization: "Bearer " + token,
            Accept: "application/json, text/event-stream",
          },
          data: {
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name, arguments: args },
          },
        })
      ).json()
    ).result;

  const workspaceTools = await request.post(resource, {
    headers: {
      Authorization: "Bearer " + tokenData.access_token,
      Accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list" },
  });
  expect(workspaceTools.status()).toBe(200);
  expect((await workspaceTools.json()).result.tools).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: "workspace_read",
        annotations: expect.objectContaining({ readOnlyHint: true }),
      }),
      expect.objectContaining({
        name: "workspace_apply",
        annotations: expect.objectContaining({ readOnlyHint: false }),
      }),
    ]),
  );

  const project = {
    title: "Connector project",
    code: "demo",
    color: null,
    goal: "Goal",
    stack: "Cloudflare",
    repo: "https://github.com/example/demo",
    deployment: "https://demo.example.test",
    handoff: "https://handbook.example.test",
    activity: true,
    position: 3,
  };
  const create = {
    requestId: "project-fixture",
    batch: {
      version: 1,
      operations: [
        { op: "projects.create", id: "project-fixture", data: project },
        {
          op: "lists.create",
          id: "project-tasks",
          data: { title: "Tasks", kind: "todo", projectId: "project-fixture" },
        },
        {
          op: "lists.create",
          id: "project-sublist",
          data: {
            title: "Sublist",
            kind: "todo",
            projectId: "project-fixture",
            parentId: "project-tasks",
          },
        },
        {
          op: "items.create",
          id: "project-task",
          data: { title: "Task", listId: "project-sublist", urgent: true },
        },
        {
          op: "items.create",
          id: "project-subtask",
          data: {
            title: "Subtask",
            listId: "project-sublist",
            parentId: "project-task",
          },
        },
        {
          op: "chats.create",
          id: "project-chat",
          data: {
            title: "Chat",
            url: "https://chatgpt.com/c/fixture",
            projectId: "project-fixture",
            confirmed: true,
          },
        },
        {
          op: "lists.create",
          id: "spaghetti",
          data: { title: "Spaghetti", kind: "shopping" },
        },
        {
          op: "items.create",
          id: "pasta",
          data: { title: "Pasta", listId: "spaghetti", quantity: "500 g" },
        },
      ],
    },
  };
  expect(
    (await invoke("workspace_apply", create, readGrant.access_token)).isError,
  ).toBe(true);
  const saved = (await invoke("workspace_apply", create)).structuredContent;
  expect(saved.appliedCount).toBe(8);
  expect((await invoke("workspace_apply", create)).structuredContent).toEqual(
    saved,
  );
  const update = {
    requestId: "project-update",
    batch: {
      version: 1,
      operations: [
        {
          op: "projects.update",
          id: "project-fixture",
          expectedRevision: 1,
          data: { goal: "Updated" },
        },
        { op: "items.archive", id: "pasta", expectedRevision: 1 },
      ],
    },
  };
  expect(
    (await invoke("workspace_apply", update)).structuredContent.appliedCount,
  ).toBe(2);
  expect(
    (await invoke("workspace_apply", { ...update, requestId: "stale" }))
      .isError,
  ).toBe(true);
  expect(
    (
      await invoke("workspace_read", {
        entity: "projects",
        id: "project-fixture",
      })
    ).structuredContent.records,
  ).toEqual([
    {
      ...project,
      id: "project-fixture",
      goal: "Updated",
      revision: 2,
      archivedAt: null,
    },
  ]);
  expect(
    (
      await invoke("workspace_read", {
        entity: "lists",
        projectId: "project-fixture",
      })
    ).structuredContent.records,
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: "project-sublist",
        parentId: "project-tasks",
      }),
    ]),
  );
  expect(
    (
      await invoke("workspace_read", {
        entity: "items",
        listId: "project-sublist",
      })
    ).structuredContent.records,
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: "project-subtask",
        parentId: "project-task",
      }),
    ]),
  );
  expect(
    (
      await invoke("workspace_read", {
        entity: "chats",
        projectId: "project-fixture",
      })
    ).structuredContent.records,
  ).toEqual([expect.objectContaining({ id: "project-chat", confirmed: true })]);
  expect(
    (await invoke("workspace_read", { entity: "items", listId: "spaghetti" }))
      .structuredContent.records,
  ).toEqual([
    expect.objectContaining({
      id: "pasta",
      quantity: "500 g",
      archivedAt: expect.any(String),
    }),
  ]);
});
