import { useCallback, useEffect, useMemo, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const STATUSES = ['PENDING', 'PASSED', 'FAILED'];

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error || `Request failed (${response.status})`);
  }
  return body;
}

function currentReleaseId() {
  const match = window.location.hash.match(/^#\/releases\/([^/]+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

function formatDate(value) {
  if (!value) return 'No target date';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(value));
}

function ErrorMessage({ children }) {
  return children ? <p className="message error" role="alert">{children}</p> : null;
}

function ReleaseList({ releases, onSelect, loading, error }) {
  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <p className="eyebrow">OVERVIEW</p>
          <h2>Releases</h2>
        </div>
        <span className="count">{releases.length} total</span>
      </div>
      {loading && <p className="message muted">Loading releases…</p>}
      <ErrorMessage>{error}</ErrorMessage>
      {!loading && !error && releases.length === 0 && (
        <div className="empty-state">
          <span className="empty-icon">○</span>
          <h3>No releases yet</h3>
          <p>Create your first release to start tracking readiness.</p>
        </div>
      )}
      {!loading && releases.length > 0 && (
        <div className="release-list">
          {releases.map((release) => {
            const blockers = (release.checks || []).filter(
              (check) => check.required && check.status !== 'PASSED',
            ).length;
            return (
              <button
                className="release-row"
                key={release.id || release._id}
                onClick={() => onSelect(release.id || release._id)}
              >
                <span className="release-main">
                  <strong>{release.name}</strong>
                  <small>{formatDate(release.targetDate)}</small>
                </span>
                <span className="release-meta">
                  {release.status !== 'READY' && blockers > 0 && (
                    <small className="blocker-count">{blockers} blocker{blockers === 1 ? '' : 's'}</small>
                  )}
                  <span className={`badge ${release.status === 'READY' ? 'ready' : 'draft'}`}>
                    {release.status}
                  </span>
                  <span className="chevron" aria-hidden="true">›</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CreateRelease({ onCreated }) {
  const [name, setName] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const release = await apiRequest('/releases', {
        method: 'POST',
        body: JSON.stringify({ name, targetDate }),
      });
      setName('');
      setTargetDate('');
      onCreated(release);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel create-panel">
      <p className="eyebrow">GET STARTED</p>
      <h2>Create a release</h2>
      <p className="panel-copy">Set a version and target date. You can add readiness checks next.</p>
      <form className="create-form" onSubmit={submit}>
        <label>
          Release name
          <input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. v2.4.0"
          />
        </label>
        <label>
          Target date
          <input
            required
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
          />
        </label>
        <ErrorMessage>{error}</ErrorMessage>
        <button className="button primary full" disabled={saving}>
          {saving ? 'Creating…' : 'Create release'}
        </button>
      </form>
    </section>
  );
}

function ReleaseDetail({ releaseId, onBack, onChanged }) {
  const [release, setRelease] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState('');
  const [owner, setOwner] = useState('');
  const [required, setRequired] = useState(true);

  const loadRelease = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest(`/releases/${encodeURIComponent(releaseId)}`);
      setRelease(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [releaseId]);

  useEffect(() => {
    loadRelease();
  }, [loadRelease]);

  const checks = release?.checks || [];
  const blockers = useMemo(
    () => checks.filter((check) => check.required && check.status !== 'PASSED'),
    [checks],
  );
  const isReady = release?.status === 'READY';

  async function mutate(path, method, payload) {
    setSaving(true);
    setActionError('');
    try {
      await apiRequest(path, {
        method,
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      await loadRelease();
      onChanged();
      return true;
    } catch (requestError) {
      setActionError(requestError.message);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function addCheck(event) {
    event.preventDefault();
    const added = await mutate(`/releases/${releaseId}/checks`, 'POST', {
      title,
      ...(owner.trim() ? { owner: owner.trim() } : {}),
      required,
    });
    if (added) {
      setTitle('');
      setOwner('');
      setRequired(true);
    }
  }

  function updateCheck(check, status) {
    return mutate(`/releases/${releaseId}/checks/${check.id || check._id}`, 'PATCH', { status });
  }

  function markReady() {
    return mutate(`/releases/${releaseId}/ready`, 'POST');
  }

  if (loading) {
    return <section className="panel"><p className="message muted">Loading release…</p></section>;
  }
  if (error || !release) {
    return (
      <section className="panel">
        <button className="text-button" onClick={onBack}>← All releases</button>
        <ErrorMessage>{error || 'Release could not be loaded.'}</ErrorMessage>
      </section>
    );
  }

  return (
    <div className="detail-view">
      <button className="text-button back-link" onClick={onBack}>← All releases</button>
      <section className="panel detail-header">
        <div>
          <p className="eyebrow">RELEASE</p>
          <h2>{release.name}</h2>
          <p className="panel-copy">Target date · {formatDate(release.targetDate)}</p>
        </div>
        <span className={`badge large ${isReady ? 'ready' : 'draft'}`}>{release.status}</span>
      </section>

      <section className="panel checks-panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">READINESS</p>
            <h2>Checks <span className="subtle-count">{checks.length}</span></h2>
          </div>
        </div>

        {isReady ? (
          <p className="message success">This release is READY. Checks are read-only.</p>
        ) : blockers.length > 0 ? (
          <div className="blocker-box">
            <strong>{blockers.length} required {blockers.length === 1 ? 'check is' : 'checks are'} blocking readiness</strong>
            <ul>
              {blockers.map((check) => (
                <li key={check.id || check._id}>{check.title} · {check.status}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="message success">No required checks are currently blocking readiness.</p>
        )}

        {checks.length === 0 ? (
          <p className="message muted checks-empty">No checks have been added to this release.</p>
        ) : (
          <div className="check-list">
            {checks.map((check) => (
              <article className="check-row" key={check.id || check._id}>
                <span className={`check-mark ${check.status.toLowerCase()}`}>
                  {check.status === 'PASSED' ? '✓' : check.status === 'FAILED' ? '!' : '·'}
                </span>
                <span className="check-content">
                  <strong>{check.title}</strong>
                  <small>
                    {check.required ? 'Required' : 'Optional'}
                    {check.owner ? ` · ${check.owner}` : ''}
                  </small>
                </span>
                <select
                  aria-label={`Status for ${check.title}`}
                  disabled={isReady || saving}
                  value={check.status}
                  onChange={(event) => updateCheck(check, event.target.value)}
                >
                  {STATUSES.map((status) => <option key={status}>{status}</option>)}
                </select>
              </article>
            ))}
          </div>
        )}

        {!isReady && (
          <form className="check-form" onSubmit={addCheck}>
            <h3>Add a check</h3>
            <div className="check-form-grid">
              <label>
                Check title
                <input required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Smoke tests pass" />
              </label>
              <label>
                Owner <span className="optional-label">optional</span>
                <input value={owner} onChange={(event) => setOwner(event.target.value)} placeholder="Team or person" />
              </label>
            </div>
            <label className="checkbox-label">
              <input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />
              Required for readiness
            </label>
            <button className="button secondary" disabled={saving || !title.trim()}>
              {saving ? 'Saving…' : 'Add check'}
            </button>
          </form>
        )}

        <div className="ready-actions">
          <ErrorMessage>{actionError}</ErrorMessage>
          {!isReady && (
            <button className="button primary" disabled={saving} onClick={markReady}>
              {saving ? 'Checking…' : 'Mark release ready'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export default function App() {
  const [releaseId, setReleaseId] = useState(currentReleaseId);
  const [releases, setReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReleases = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReleases(await apiRequest('/releases'));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReleases();
  }, [loadReleases]);

  useEffect(() => {
    const handleHashChange = () => setReleaseId(currentReleaseId());
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  function openRelease(id) {
    window.location.hash = `/releases/${encodeURIComponent(id)}`;
  }

  function showList() {
    window.location.hash = '/';
    setReleaseId(null);
  }

  function handleCreated(release) {
    loadReleases();
    openRelease(release.id || release._id);
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#/" onClick={() => setReleaseId(null)}>
          <span className="brand-mark">R</span>
          <span>Release<span className="brand-light">Ready</span></span>
        </a>
        <span className="topbar-note">SHIP WITH CONFIDENCE</span>
      </header>

      <section className="hero">
        <p className="eyebrow">RELEASE MANAGEMENT</p>
        <h1>{releaseId ? 'Release workspace' : 'Plan your next release.'}</h1>
        <p>{releaseId ? 'Track checks and make readiness visible.' : 'Keep every release on track, from draft to ready.'}</p>
      </section>

      {releaseId ? (
        <ReleaseDetail releaseId={releaseId} onBack={showList} onChanged={loadReleases} />
      ) : (
        <div className="dashboard-grid">
          <ReleaseList
            releases={releases}
            onSelect={openRelease}
            loading={loading}
            error={error}
          />
          <CreateRelease onCreated={handleCreated} />
        </div>
      )}
      <footer>ReleaseReady <span>·</span> Keep shipping thoughtfully.</footer>
    </main>
  );
}
