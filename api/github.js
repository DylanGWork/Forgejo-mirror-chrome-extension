export class GitHubClient {
  constructor(token = '') {
    this.token = token;
    this.baseUrl = 'https://api.github.com';
  }

  _headers() {
    const headers = { 'Accept': 'application/vnd.github+json' };
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    return headers;
  }

  async _fetchPage(url) {
    const response = await fetch(url, { headers: this._headers() });

    if (response.status === 403 || response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      const resetEpoch = response.headers.get('X-RateLimit-Reset');
      const waitMs = retryAfter
        ? parseInt(retryAfter, 10) * 1000
        : resetEpoch
          ? (parseInt(resetEpoch, 10) * 1000) - Date.now() + 2000
          : 60000;
      await sleep(Math.max(waitMs, 0));
      return this._fetchPage(url);
    }

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`GitHub API error ${response.status}: ${text}`);
    }

    return response.json();
  }

  // Fetches ALL repos for an org or user account via pagination.
  // Tries /orgs/{name}/repos first; if 404, falls back to /users/{name}/repos.
  // progressCallback(fetchedSoFar) is called after each page.
  async fetchAllRepos(name, progressCallback = null) {
    // Detect whether this is an org or a user account
    const isOrg = await this._isOrg(name);
    const repoType = isOrg ? 'all' : 'owner';
    const baseEndpoint = isOrg
      ? `${this.baseUrl}/orgs/${name}/repos`
      : `${this.baseUrl}/users/${name}/repos`;

    const repos = [];
    let page = 1;
    const perPage = 100;

    while (true) {
      const url = `${baseEndpoint}?per_page=${perPage}&page=${page}&type=${repoType}`;
      const batch = await this._fetchPage(url);

      if (!Array.isArray(batch) || batch.length === 0) break;

      repos.push(...batch.map(r => ({
        name: r.name,
        fullName: r.full_name,
        private: r.private,
        sizeKB: r.size ?? 0, // GitHub reports size in KB
      })));

      if (progressCallback) progressCallback(repos.length);

      if (batch.length < perPage) break;

      page++;
    }

    return repos;
  }

  // Returns true if the name is a GitHub org, false if it's a user account.
  async _isOrg(name) {
    const response = await fetch(
      `${this.baseUrl}/users/${name}`,
      { headers: this._headers() }
    );
    if (!response.ok) return false; // assume user on any error
    const data = await response.json();
    return data.type === 'Organization';
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
