export class ForgejoClient {
  constructor(baseUrl, token) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.token = token;
  }

  _headers() {
    return {
      'Authorization': `token ${this.token}`,
      'Content-Type': 'application/json',
    };
  }

  // Returns the org object including .id (numeric UID needed for migrate).
  // If the org doesn't exist, creates it automatically then returns it.
  async getOrCreateOrg(orgName) {
    const getResp = await fetch(
      `${this.baseUrl}/api/v1/orgs/${orgName}`,
      { headers: this._headers() }
    );

    if (getResp.ok) {
      return getResp.json();
    }

    if (getResp.status !== 404) {
      throw new Error(`Failed to look up Forgejo org "${orgName}" (${getResp.status}).`);
    }

    // Org doesn't exist — create it.
    const createResp = await fetch(
      `${this.baseUrl}/api/v1/orgs`,
      {
        method: 'POST',
        headers: this._headers(),
        body: JSON.stringify({
          username: orgName,
          visibility: 'public',
          repo_admin_change_team_access: true,
        }),
      }
    );

    if (!createResp.ok) {
      const text = await createResp.text();
      throw new Error(`Failed to create Forgejo org "${orgName}" (${createResp.status}): ${text}`);
    }

    return createResp.json(); // newly created org object, includes .id
  }

  // Returns true if repo already exists (200), false if not (404).
  // Throws on unexpected status codes.
  async repoExists(orgName, repoName) {
    const response = await fetch(
      `${this.baseUrl}/api/v1/repos/${orgName}/${repoName}`,
      { headers: this._headers() }
    );
    if (response.status === 200) return true;
    if (response.status === 404) return false;
    throw new Error(`Unexpected status ${response.status} checking ${orgName}/${repoName}`);
  }

  // Creates a mirror of a GitHub repo in the Forgejo org.
  // Returns {alreadyExists: true} on 409, or the created repo object.
  async createMirror(orgId, githubOwner, repoName, config) {
    const body = {
      clone_addr: `https://github.com/${githubOwner}/${repoName}.git`,
      repo_name: repoName,
      mirror: true,
      mirror_interval: config.mirrorInterval,
      lfs: config.mirrorLFS,
      private: config.mirrorPrivate,
      uid: orgId,
    };

    if (config.githubToken) {
      body.auth_token = config.githubToken;
    }

    const response = await fetch(
      `${this.baseUrl}/api/v1/repos/migrate`,
      {
        method: 'POST',
        headers: this._headers(),
        body: JSON.stringify(body),
      }
    );

    if (response.status === 409) {
      return { alreadyExists: true };
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After') || '30';
      await sleep(parseInt(retryAfter, 10) * 1000);
      return this.createMirror(orgId, githubOwner, repoName, config);
    }

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Forgejo migrate failed (${response.status}): ${text}`);
    }

    return response.json();
  }

  // Validates connectivity and auth. Returns the authenticated user object.
  async testConnection() {
    const response = await fetch(
      `${this.baseUrl}/api/v1/user`,
      { headers: this._headers() }
    );
    if (!response.ok) {
      throw new Error(`Auth failed (${response.status}). Check your token.`);
    }
    return response.json();
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
