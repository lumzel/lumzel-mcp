import {
  AutofillBehavior,
  createClient,
  DesktopAuth,
  ItemCategory,
  ItemFieldType,
  type Client,
  type Item,
  type ItemField,
  type ItemOverview,
  type VaultOverview,
} from "@1password/sdk";
import { isSessionExpiredError, type ServerConfig } from "./config.js";

export interface ListItemsOptions {
  vaultId?: string;
  query?: string;
  category?: string;
  limit?: number;
}

export interface CreateItemOptions {
  vaultId: string;
  title: string;
  category?: "Login" | "Password" | "SecureNote" | "ApiCredentials";
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  tags?: string[];
}

export class OnePasswordSession {
  private client: Client | null = null;
  private connecting: Promise<Client> | null = null;

  constructor(private readonly config: ServerConfig) {}

  private async getClient(forceReconnect = false): Promise<Client> {
    if (!this.config.accountName) {
      throw new Error(
        "OP_ACCOUNT_NAME is required. Set it to the exact account name shown at the top-left of the 1Password desktop app.",
      );
    }

    if (forceReconnect) {
      this.client = null;
      this.connecting = null;
    }

    if (this.client) {
      return this.client;
    }

    if (!this.connecting) {
      this.connecting = createClient({
        auth: new DesktopAuth(this.config.accountName),
        integrationName: this.config.integrationName,
        integrationVersion: this.config.integrationVersion,
      })
        .then((client) => {
          this.client = client;
          this.connecting = null;
          return client;
        })
        .catch((err) => {
          this.connecting = null;
          throw err;
        });
    }

    return this.connecting;
  }

  private async withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
    const client = await this.getClient(false);
    try {
      return await fn(client);
    } catch (err) {
      if (isSessionExpiredError(err)) {
        const refreshed = await this.getClient(true);
        return await fn(refreshed);
      }
      throw err;
    }
  }

  async listVaults(): Promise<VaultOverview[]> {
    return this.withClient((client) => client.vaults.list());
  }

  async listItems(options: ListItemsOptions = {}): Promise<{
    items: Array<ItemOverview & { vaultTitle?: string }>;
    skippedVaults: Array<{ id: string; title: string; reason: string }>;
  }> {
    const query = options.query?.trim().toLowerCase() ?? "";
    const categoryFilter = options.category?.trim().toLowerCase() ?? "";
    const limit = Math.max(1, Math.min(options.limit ?? 50, 200));

    return this.withClient(async (client) => {
      const skippedVaults: Array<{ id: string; title: string; reason: string }> = [];
      let vaults: Array<{ id: string; title: string }>;

      if (options.vaultId?.trim()) {
        vaults = [{ id: options.vaultId.trim(), title: "" }];
      } else {
        vaults = await client.vaults.list();
      }

      const matched: Array<ItemOverview & { vaultTitle?: string }> = [];

      for (const vault of vaults) {
        let items: ItemOverview[];
        try {
          items = await client.items.list(vault.id);
        } catch (err) {
          if (options.vaultId?.trim()) {
            throw err;
          }
          skippedVaults.push({
            id: vault.id,
            title: vault.title,
            reason: err instanceof Error ? err.message : String(err),
          });
          continue;
        }

        for (const item of items) {
          if (categoryFilter && String(item.category).toLowerCase() !== categoryFilter) {
            continue;
          }
          if (query) {
            const titleMatch = item.title.toLowerCase().includes(query);
            const urlMatch = (item.websites ?? []).some((w) =>
              (w.url ?? "").toLowerCase().includes(query),
            );
            const tagMatch = (item.tags ?? []).some((t) => t.toLowerCase().includes(query));
            if (!titleMatch && !urlMatch && !tagMatch) {
              continue;
            }
          }
          matched.push({
            ...item,
            ...(vault.title ? { vaultTitle: vault.title } : {}),
          });
          if (matched.length >= limit) {
            return { items: matched, skippedVaults };
          }
        }
      }

      return { items: matched, skippedVaults };
    });
  }

  async getItem(vaultId: string, itemId: string): Promise<Item> {
    return this.withClient((client) => client.items.get(vaultId, itemId));
  }

  async createItem(options: CreateItemOptions): Promise<Item> {
    const categoryMap: Record<string, ItemCategory> = {
      Login: ItemCategory.Login,
      Password: ItemCategory.Password,
      SecureNote: ItemCategory.SecureNote,
      ApiCredentials: ItemCategory.ApiCredentials,
    };
    const category = categoryMap[options.category ?? "Login"] ?? ItemCategory.Login;

    const fields: ItemField[] = [];
    if (options.username !== undefined) {
      fields.push({
        id: "username",
        title: "username",
        fieldType: ItemFieldType.Text,
        value: options.username,
      });
    }
    if (options.password !== undefined) {
      fields.push({
        id: "password",
        title: "password",
        fieldType: ItemFieldType.Concealed,
        value: options.password,
      });
    }

    const websites = options.url
      ? [
          {
            url: options.url,
            label: "website",
            autofillBehavior: AutofillBehavior.AnywhereOnWebsite,
          },
        ]
      : undefined;

    return this.withClient((client) =>
      client.items.create({
        vaultId: options.vaultId,
        category,
        title: options.title,
        fields,
        notes: options.notes,
        tags: options.tags,
        websites,
      }),
    );
  }

  async resolveSecret(reference: string): Promise<string> {
    return this.withClient((client) => client.secrets.resolve(reference));
  }
}
