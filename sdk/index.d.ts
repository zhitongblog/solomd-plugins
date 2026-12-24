/**
 * @solomd/plugin-sdk — TypeScript definitions for SoloMD Plugin System v2.
 */

export type PluginCapability =
  | 'doc:read'
  | 'doc:write'
  | 'frontmatter:read'
  | 'frontmatter:write'
  | 'assets:read'
  | 'http:request'
  | 'secrets:inject'
  | 'unzoo:invoke'
  | 'ui:progress'
  | 'ui:toast';

export interface PublishAsset {
  originalRef: string;
  encodedOriginalRef?: string;
  localPath: string;
  fileName: string;
  mimeType: string;
  alt: string;
  uploadedUrl?: string;
}

export interface PublishPayload {
  title: string;
  summary: string;
  tags: string[];
  markdown: string;
  html: string;
  plainText: string;
  assets: PublishAsset[];
  coverImagePath?: string;
  publishMode: 'draft' | 'publish';
  existingPostId?: string;
  unzooProfilePath?: string;
}

export interface PluginHttpRequest {
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: string;
  bodyFilePath?: string;
  multipartFields?: Record<string, string>;
  multipartFiles?: Array<{
    field: string;
    localPath: string;
    fileName?: string;
    mimeType?: string;
  }>;
  timeoutMs?: number;
}

export interface PluginHttpResponse {
  status: number;
  ok: boolean;
  headers: Record<string, string>;
  body: string;
}

export interface SoloMdPluginApi {
  readonly config: Readonly<Record<string, unknown>>;
  readonly payload: PublishPayload;
  readonly http: {
    request(opts: PluginHttpRequest): Promise<PluginHttpResponse>;
  };
  readonly assets: {
    readBase64(localPath: string): Promise<string>;
  };
  progress(percent: number, message: string): void;
  toast(message: string): void;
}

export interface PublishPluginOutcome {
  success: boolean;
  status?: 'draft_ready' | 'published' | 'failed';
  message: string;
  postId?: string;
  url?: string;
}

declare const solomd: SoloMdPluginApi;
