import type { DatabaseSync } from 'node:sqlite';
import { recordProviderCall } from './hub.js';

export interface GitHubExportResult {
  authorized: boolean;
  repoUrl: string | null;
  committedFiles: number;
  message: string;
}

export interface VercelDeployResult {
  authorized: boolean;
  deploymentUrl: string | null;
  status: string;
  message: string;
}

function parseRepoInput(raw: string): { isExistingSlug: boolean; fullName: string; shortName: string } {
  const cleaned = raw.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
  const ghUrlMatch = cleaned.match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/i);
  if (ghUrlMatch) {
    return {
      isExistingSlug: true,
      fullName: `${ghUrlMatch[1]}/${ghUrlMatch[2]}`,
      shortName: ghUrlMatch[2],
    };
  }
  const slugMatch = cleaned.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return {
      isExistingSlug: true,
      fullName: `${slugMatch[1]}/${slugMatch[2]}`,
      shortName: slugMatch[2],
    };
  }
  return {
    isExistingSlug: false,
    fullName: '',
    shortName: cleaned.replace(/[^A-Za-z0-9_.-]/g, '-') || 'clariscope-app',
  };
}

export async function createGitHubRepoWithFiles(
  db: DatabaseSync,
  params: {
    userId: string;
    projectId: string;
    repoName: string;
    description: string;
    files: Array<{ path: string; content: string }>;
    userApproved: boolean;
    oauthToken?: string;
  },
): Promise<GitHubExportResult> {
  if (!params.userApproved) {
    return {
      authorized: false,
      repoUrl: null,
      committedFiles: 0,
      message: 'Explicit user authorization is required before creating or pushing to a GitHub repository.',
    };
  }

  const token = params.oauthToken || process.env.GITHUB_TOKEN;
  if (!token) {
    return {
      authorized: false,
      repoUrl: null,
      committedFiles: 0,
      message: 'GitHub OAuth token / GITHUB_TOKEN is required to push directly from browser. Paste a GitHub token above OR download the GitHub-Ready ZIP folder with push-to-github.bat.',
    };
  }

  const parsedRepo = parseRepoInput(params.repoName);
  const started = Date.now();
  try {
    let targetFullName = parsedRepo.fullName;
    let targetHtmlUrl = parsedRepo.isExistingSlug ? `https://github.com/${parsedRepo.fullName}` : '';

    if (parsedRepo.isExistingSlug) {
      // Check if existing repository is accessible
      const checkResp = await fetch(`https://api.github.com/repos/${targetFullName}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
      if (!checkResp.ok) {
        // Fallback: try creating under authenticated user using shortName
        const createFallback = await fetch('https://api.github.com/user/repos', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
          body: JSON.stringify({
            name: parsedRepo.shortName,
            description: params.description,
            private: true,
            auto_init: true,
          }),
        });
        if (!createFallback.ok) {
          const errText = await createFallback.text();
          return {
            authorized: true,
            repoUrl: null,
            committedFiles: 0,
            message: `GitHub repo "${targetFullName}" not writable and create failed (${createFallback.status}): ${errText}`,
          };
        }
        const created = (await createFallback.json()) as { full_name: string; html_url: string };
        targetFullName = created.full_name;
        targetHtmlUrl = created.html_url;
      } else {
        const existingJson = (await checkResp.json()) as { full_name: string; html_url: string };
        targetFullName = existingJson.full_name;
        targetHtmlUrl = existingJson.html_url;
      }
    } else {
      const createResp = await fetch('https://api.github.com/user/repos', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
          name: parsedRepo.shortName,
          description: params.description,
          private: true,
          auto_init: true,
        }),
      });

      if (!createResp.ok) {
        const errText = await createResp.text();
        recordProviderCall(db, {
          providerId: 'github-api',
          userId: params.userId,
          projectId: params.projectId,
          operation: 'create_repo',
          statusCode: createResp.status,
          latencyMs: Date.now() - started,
          success: false,
          errorMessage: errText,
        });
        return {
          authorized: true,
          repoUrl: null,
          committedFiles: 0,
          message: `GitHub API returned ${createResp.status}: ${errText}`,
        };
      }
      const repoData = (await createResp.json()) as { full_name: string; html_url: string };
      targetFullName = repoData.full_name;
      targetHtmlUrl = repoData.html_url;
    }

    let committed = 0;
    for (const file of params.files) {
      let existingSha: string | undefined;
      try {
        const getFile = await fetch(`https://api.github.com/repos/${targetFullName}/contents/${file.path}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
          },
        });
        if (getFile.ok) {
          const existing = (await getFile.json()) as { sha?: string };
          existingSha = existing.sha;
        }
      } catch {
        // File does not exist yet
      }

      const putResp = await fetch(
        `https://api.github.com/repos/${targetFullName}/contents/${file.path}`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: `Add ${file.path} via ClariScope AI Application Builder`,
            content: Buffer.from(file.content, 'utf8').toString('base64'),
            ...(existingSha ? { sha: existingSha } : {}),
          }),
        },
      );
      if (putResp.ok) committed += 1;
    }

    recordProviderCall(db, {
      providerId: 'github-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: 'push_repo_files',
      statusCode: 201,
      latencyMs: Date.now() - started,
      success: true,
    });

    return {
      authorized: true,
      repoUrl: targetHtmlUrl,
      committedFiles: committed,
      message: `Pushed ${committed} file(s) to ${targetFullName}.`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordProviderCall(db, {
      providerId: 'github-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: 'create_repo',
      statusCode: 502,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: msg,
    });
    return { authorized: true, repoUrl: null, committedFiles: 0, message: msg };
  }
}

export async function triggerVercelDeployment(
  db: DatabaseSync,
  params: {
    userId: string;
    projectId: string;
    projectName: string;
    files: Array<{ file: string; data: string }>;
    target: 'preview' | 'production';
    userApproved: boolean;
  },
): Promise<VercelDeployResult> {
  if (!params.userApproved) {
    return {
      authorized: false,
      deploymentUrl: null,
      status: 'approval_required',
      message: 'Explicit user/organization approval is required before triggering a Vercel deployment.',
    };
  }

  const token = process.env.VERCEL_TOKEN;
  if (!token) {
    return {
      authorized: false,
      deploymentUrl: null,
      status: 'not_configured',
      message: 'VERCEL_TOKEN is not configured on the backend. Export the Deploy-Ready bundle or authorize Vercel.',
    };
  }

  const started = Date.now();
  const teamQuery = process.env.VERCEL_TEAM_ID
    ? `?teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}`
    : '';

  try {
    const resp = await fetch(`https://api.vercel.com/v13/deployments${teamQuery}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: params.projectName.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 48),
        target: params.target === 'production' ? 'production' : undefined,
        files: params.files,
        projectSettings: { framework: 'vite' },
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      recordProviderCall(db, {
        providerId: 'vercel-api',
        userId: params.userId,
        projectId: params.projectId,
        operation: `deploy_${params.target}`,
        statusCode: resp.status,
        latencyMs: Date.now() - started,
        success: false,
        errorMessage: errText,
      });
      return {
        authorized: true,
        deploymentUrl: null,
        status: 'failed',
        message: `Vercel API returned ${resp.status}: ${errText}`,
      };
    }

    const data = (await resp.json()) as { url?: string; readyState?: string };
    recordProviderCall(db, {
      providerId: 'vercel-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: `deploy_${params.target}`,
      statusCode: resp.status,
      latencyMs: Date.now() - started,
      success: true,
    });

    return {
      authorized: true,
      deploymentUrl: data.url ? `https://${data.url}` : null,
      status: data.readyState || 'QUEUED',
      message: 'Vercel deployment initiated via official Vercel API.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordProviderCall(db, {
      providerId: 'vercel-api',
      userId: params.userId,
      projectId: params.projectId,
      operation: `deploy_${params.target}`,
      statusCode: 502,
      latencyMs: Date.now() - started,
      success: false,
      errorMessage: msg,
    });
    return { authorized: true, deploymentUrl: null, status: 'error', message: msg };
  }
}
