#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { OnePasswordSession } from "./client.js";
import { classifyError, parseConfig } from "./config.js";

function formatToolError(err: unknown, accountName?: string) {
  const classified = classifyError(err, accountName);
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            error: classified.code,
            message: classified.message,
          },
          null,
          2,
        ),
      },
    ],
  };
}

async function runCheck(config: ReturnType<typeof parseConfig>): Promise<never> {
  if (!config.accountName) {
    console.log(
      JSON.stringify({
        ok: false,
        code: "missing_account_name",
        message:
          "OP_ACCOUNT_NAME is required. Enter the exact account name shown at the top-left of the 1Password desktop app.",
      }),
    );
    process.exit(1);
  }

  const session = new OnePasswordSession(config);
  try {
    const vaults = await session.listVaults();
    console.log(
      JSON.stringify({
        ok: true,
        accountName: config.accountName,
        vaultCount: vaults.length,
        vaults: vaults.map((v) => ({ id: v.id, title: v.title })),
      }),
    );
    process.exit(0);
  } catch (err) {
    const classified = classifyError(err, config.accountName);
    console.log(
      JSON.stringify({
        ok: false,
        code: classified.code,
        message: classified.message,
      }),
    );
    process.exit(1);
  }
}

async function main() {
  const config = parseConfig(process.argv.slice(2), process.env);

  if (config.checkMode) {
    await runCheck(config);
  }

  const session = new OnePasswordSession(config);
  const server = new McpServer({
    name: "@lumzel/1password-mcp",
    version: config.integrationVersion,
  });

  server.tool(
    "list_vaults",
    "List all 1Password vaults accessible through the local 1Password desktop app.",
    {},
    async () => {
      try {
        const vaults = await session.listVaults();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  vaults: vaults.map((v) => ({ id: v.id, title: v.title })),
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        return formatToolError(err, config.accountName);
      }
    },
  );

  server.tool(
    "list_items",
    "List or search 1Password item overviews (titles, websites, tags, categories; no secrets). Omit vault_id to search across all accessible vaults.",
    {
      vault_id: z.string().optional().describe("Optional vault ID to scope the listing."),
      query: z
        .string()
        .optional()
        .describe("Optional case-insensitive filter matching item title, website URL, or tag."),
      category: z
        .string()
        .optional()
        .describe("Optional item category filter (e.g. Login, Password, SecureNote, ApiCredentials)."),
      limit: z
        .number()
        .int()
        .min(1)
        .max(200)
        .optional()
        .describe("Maximum number of items to return (default 50)."),
    },
    async ({ vault_id, query, category, limit }) => {
      try {
        const result = await session.listItems({
          vaultId: vault_id,
          query,
          category,
          limit,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  items: result.items.map((item) => ({
                    id: item.id,
                    vaultId: item.vaultId,
                    vaultTitle: item.vaultTitle,
                    title: item.title,
                    category: item.category,
                    websites: (item.websites ?? []).map((w) => w.url),
                    tags: item.tags ?? [],
                  })),
                  ...(result.skippedVaults.length > 0
                    ? { skippedVaults: result.skippedVaults }
                    : {}),
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        return formatToolError(err, config.accountName);
      }
    },
  );

  server.tool(
    "get_item",
    "Fetch a full 1Password item (including fields such as username, password, OTP, and websites) by vault_id and item_id.",
    {
      vault_id: z.string().min(1).describe("The vault ID containing the item."),
      item_id: z.string().min(1).describe("The item ID to fetch."),
    },
    async ({ vault_id, item_id }) => {
      try {
        const item = await session.getItem(vault_id, item_id);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  id: item.id,
                  vaultId: item.vaultId,
                  title: item.title,
                  category: item.category,
                  websites: (item.websites ?? []).map((w) => ({
                    label: w.label,
                    url: w.url,
                  })),
                  tags: item.tags ?? [],
                  notes: item.notes ?? "",
                  fields: (item.fields ?? []).map((f) => ({
                    id: f.id,
                    title: f.title,
                    fieldType: f.fieldType,
                    value: f.value,
                  })),
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        return formatToolError(err, config.accountName);
      }
    },
  );

  server.tool(
    "create_item",
    "Create a new item (Login, Password, SecureNote, or ApiCredentials) in a 1Password vault.",
    {
      vault_id: z.string().min(1).describe("Target vault ID."),
      title: z.string().min(1).describe("Item title."),
      category: z
        .enum(["Login", "Password", "SecureNote", "ApiCredentials"])
        .optional()
        .describe("Item category (default Login)."),
      username: z.string().optional().describe("Username field value."),
      password: z.string().optional().describe("Password/secret field value."),
      url: z.string().optional().describe("Website URL associated with this item."),
      notes: z.string().optional().describe("Optional notes."),
      tags: z.array(z.string()).optional().describe("Optional tags."),
    },
    async ({ vault_id, title, category, username, password, url, notes, tags }) => {
      try {
        const created = await session.createItem({
          vaultId: vault_id,
          title,
          category,
          username,
          password,
          url,
          notes,
          tags,
        });
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  id: created.id,
                  vaultId: created.vaultId,
                  title: created.title,
                  category: created.category,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (err) {
        return formatToolError(err, config.accountName);
      }
    },
  );

  server.tool(
    "resolve_secret",
    "Resolve a 1Password secret reference URI (e.g. op://Vault/Item/field).",
    {
      reference: z
        .string()
        .min(1)
        .describe("1Password secret reference starting with op://"),
    },
    async ({ reference }) => {
      try {
        const value = await session.resolveSecret(reference);
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({ reference, value }, null, 2),
            },
          ],
        };
      } catch (err) {
        return formatToolError(err, config.accountName);
      }
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[lumzel-1password-mcp] fatal:", err);
  process.exit(1);
});
