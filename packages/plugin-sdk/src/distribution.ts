/** Version of the plugin-host installation and metadata contract. */
export const PLUGIN_API_VERSION = 1;

export type PluginPermissions = {
  network?: boolean;
  environment?: string[];
  read?: string[];
  subprocess?: boolean;
};

/** Set package.json.metro on every installable package. */
export type PluginPackageManifest = {
  apiVersion: typeof PLUGIN_API_VERSION;
  id: string;
  permissions?: PluginPermissions;
};

export const pluginIdPattern = /^[a-z][a-z0-9-]{0,39}$/;
export const packageSpecPattern = /^((?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*)@(\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?)$/;
