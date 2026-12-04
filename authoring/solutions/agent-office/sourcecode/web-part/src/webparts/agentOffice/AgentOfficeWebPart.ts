import { Version } from '@microsoft/sp-core-library';
import { type IPropertyPaneConfiguration, PropertyPaneLabel } from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import { SPHttpClient, type SPHttpClientResponse } from '@microsoft/sp-http';

import * as strings from 'AgentOfficeWebPartStrings';
import { mountOffice, type IOfficeHost, type IStatusItem } from './office/office';

export interface IAgentOfficeWebPartProps {}

const CONFIG_FILE = 'agent-office-config.json';

interface IStatusRow {
  Id: number;
  AgentId?: string;
  State?: string;
  Task?: string;
  Trigger?: string;
  RunId?: string;
  ActionUrl?: string;
  Created: string;
}

export default class AgentOfficeWebPart extends BaseClientSideWebPart<IAgentOfficeWebPartProps> {
  private _dispose: (() => void) | undefined;
  private _assetsFolder: string | undefined;

  public render(): void {
    if (this._dispose) return;
    this._dispose = mountOffice(this.domElement, this._host(), this.context.pageContext.cultureInfo.currentUICultureName);
  }

  protected onDispose(): void {
    if (this._dispose) this._dispose();
    this._dispose = undefined;
  }

  private get _web(): string {
    return this.context.pageContext.web.absoluteUrl;
  }

  private async _json<T>(res: SPHttpClientResponse): Promise<T> {
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status} ${text.slice(0, 160)}`);
    }
    return res.json() as Promise<T>;
  }

  // Reading must work for visitors too, so it goes straight to the library and never tries to create it.
  private get _siteAssetsUrl(): string {
    return `${this.context.pageContext.web.serverRelativeUrl.replace(/\/$/, '')}/SiteAssets`;
  }

  private async _ensureSiteAssets(): Promise<string> {
    if (this._assetsFolder) return this._assetsFolder;
    const lib = await this._json<{ Id: string }>(await this.context.spHttpClient.post(
      `${this._web}/_api/web/lists/EnsureSiteAssetsLibrary`, SPHttpClient.configurations.v1,
      { headers: { Accept: 'application/json;odata=nometadata' } }));
    const folder = await this._json<{ ServerRelativeUrl: string }>(await this.context.spHttpClient.get(
      `${this._web}/_api/web/lists(guid'${lib.Id}')/RootFolder?$select=ServerRelativeUrl`, SPHttpClient.configurations.v1,
      { headers: { Accept: 'application/json;odata=nometadata' } }));
    this._assetsFolder = folder.ServerRelativeUrl;
    return this._assetsFolder;
  }

  private _host(): IOfficeHost {
    const http = this.context.spHttpClient;
    const nometa = { headers: { Accept: 'application/json;odata=nometadata' } };
    return {
      fetchStatusItems: async (listName: string, top: number): Promise<IStatusItem[]> => {
        const list = encodeURIComponent(listName.replace(/'/g, "''"));
        const url = `${this._web}/_api/web/lists/getbytitle('${list}')/items`
          + `?$select=Id,AgentId,State,Task,Trigger,RunId,ActionUrl,Created&$orderby=Id desc&$top=${top}`;
        const data = await this._json<{ value: IStatusRow[] }>(await http.get(url, SPHttpClient.configurations.v1, nometa));
        return data.value.map(r => ({
          id: r.Id,
          agentId: (r.AgentId || '').trim(),
          state: (r.State || '').trim(),
          task: r.Task || '',
          trigger: r.Trigger || '',
          runId: r.RunId || '',
          actionUrl: r.ActionUrl || '',
          created: new Date(r.Created).getTime()
        }));
      },
      loadConfig: async (): Promise<unknown> => {
        const folder = this._siteAssetsUrl;
        const res = await http.get(
          `${this._web}/_api/web/GetFileByServerRelativePath(decodedurl='${encodeURIComponent(folder + '/' + CONFIG_FILE)}')/$value`,
          SPHttpClient.configurations.v1);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return JSON.parse(await res.text());
      },
      saveConfig: async (cfg: unknown): Promise<void> => {
        const folder = await this._ensureSiteAssets();
        const res = await http.post(
          `${this._web}/_api/web/GetFolderByServerRelativePath(decodedurl='${encodeURIComponent(folder)}')/Files/AddUsingPath(decodedurl='${CONFIG_FILE}',overwrite=true)`,
          SPHttpClient.configurations.v1,
          { headers: { Accept: 'application/json;odata=nometadata', 'Content-Type': 'application/json' }, body: JSON.stringify(cfg, null, 2) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
    };
  }

  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [{
        header: { description: strings.PropertyPaneDescription },
        groups: [{
          groupName: strings.BasicGroupName,
          groupFields: [PropertyPaneLabel('info', { text: strings.ConfigHint })]
        }]
      }]
    };
  }
}
